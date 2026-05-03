let capturedRequests = [];
let favoriteHosts = new Set();
let seenHosts = new Set();
let requestIndexBySignature = new Map();
let requestIndexByRequestId = new Map();
let activeKafkaHosts = new Set();

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => {
    console.warn("Failed to set side panel behavior:", error);
  });
}

chrome.storage.local.get(["favoriteHosts", "seenHosts", "activeKafkaHosts"], (data) => {
  if (Array.isArray(data.favoriteHosts)) {
    favoriteHosts = new Set(data.favoriteHosts);
  }
  if (Array.isArray(data.seenHosts)) {
    seenHosts = new Set(data.seenHosts);
  }
  if (Array.isArray(data.activeKafkaHosts)) {
    activeKafkaHosts = new Set(data.activeKafkaHosts);
    console.log('Loaded active Kafka hosts from storage in background:', Array.from(activeKafkaHosts));
  }
});

function notifyRequestsUpdated() {
  try {
    const maybePromise = chrome.runtime.sendMessage({ action: "requestsUpdated" });
    if (maybePromise && typeof maybePromise.catch === "function") {
      maybePromise.catch(() => {});
    }
  } catch (error) {
    // Ignore when no receiver is available (e.g., side panel closed).
  }
}

function saveHostState() {
  chrome.storage.local.set({
    favoriteHosts: Array.from(favoriteHosts),
    seenHosts: Array.from(seenHosts)
  });
}

function getHostFromUrl(url) {
  try {
    return new URL(url).host;
  } catch (error) {
    return null;
  }
}

function stableStringify(value) {
  if (!value || typeof value !== 'object') {
    return JSON.stringify(value ?? '');
  }
  if (Array.isArray(value)) {
    return JSON.stringify(value.map((item) => JSON.parse(stableStringify(item))));
  }
  const sortedKeys = Object.keys(value).sort();
  const sortedObj = {};
  sortedKeys.forEach((key) => {
    sortedObj[key] = JSON.parse(stableStringify(value[key]));
  });
  return JSON.stringify(sortedObj);
}

function buildRequestSignature(request) {
  const body = request.postData
    ? (typeof request.postData === 'string' ? request.postData : stableStringify(request.postData))
    : '';
  const headers = request.headers ? stableStringify(request.headers) : '';
  const queryParams = request.queryParams ? stableStringify(request.queryParams) : '';
  return `${request.method}|${request.url}|${queryParams}|${headers}|${body}`;
}

function rebuildRequestIndexes() {
  requestIndexBySignature = new Map();
  requestIndexByRequestId = new Map();
  capturedRequests.forEach((req, index) => {
    if (req.signature) {
      requestIndexBySignature.set(req.signature, index);
    }
    if (req.requestId) {
      requestIndexByRequestId.set(req.requestId, index);
    }
  });
}

// Filtreleme için regex deseni ve dosya uzantıları listesi
const EXCLUDED_EXTENSIONS = ['.css', '.js', '.json', '.svg', '.ico'];
const EXCLUDED_PATH_SEGMENTS = ['/assets/', '/images/']; // URL içinde aranacak klasörler
const EXCLUDED_HOSTS = ['analytics.google.com', 'www.google-analytics.com'];

// Yardımcı fonksiyon: Bir URL'nin dışlanması gerekip gerekmediğini kontrol eder
function shouldExcludeUrl(url) {
  const urlLower = url.toLowerCase();
  
  // Yeni eklenen: Google Analytics host kontrolü
  try {
    const urlObj = new URL(urlLower);
    if (EXCLUDED_HOSTS.includes(urlObj.hostname)) {
      return true;
    }
  } catch (e) {
    // Geçersiz bir URL olması durumunda hata vermemesi için
    console.error("Invalid URL:", url, e);
    return true; // Geçersiz URL'leri de dışla
  }

  for (const ext of EXCLUDED_EXTENSIONS) {
    if (urlLower.endsWith(ext)) {
      return true;
    }
  }

  for (const segment of EXCLUDED_PATH_SEGMENTS) {
    if (urlLower.includes(segment)) {
      return true;
    }
  }

  return false;
}

// Yardımcı fonksiyon: Bir URL'nin zaten yakalanıp yakalanmadığını kontrol eder

// Prepare Kafka message (does not send, only prepares the message format)
function prepareKafkaMessage(request) {
  chrome.storage.local.get(['settings'], (result) => {
    if (!result.settings || !result.settings.kafka) {
      console.log('[Kafka] Settings not configured, skipping message preparation');
      return;
    }

    const kafkaSettings = result.settings.kafka;
    const { backendUrl, clientId, brokers, topic, collectionId } = kafkaSettings;

    // Validation: Check required fields
    const missingFields = [];
    if (!backendUrl) missingFields.push('backendUrl');
    if (!clientId) missingFields.push('clientId');
    if (!brokers || brokers.length === 0) missingFields.push('brokers');
    if (!topic) missingFields.push('topic');

    if (missingFields.length > 0) {
      console.warn('[Kafka] Settings incomplete. Missing fields:', missingFields.join(', '));
      return;
    }

    // Prepare message for Kafka (complete format with all captured fields)
    const kafkaMessage = {
      key: request.requestId,
      value: {
        // Metadata
        collectionId: collectionId || '',
        topic: topic,
        requestId: request.requestId,
        timestamp: Date.now(),
        
        // Request data
        url: request.url,
        method: request.method,
        headers: request.headers || {},
        queryParams: request.queryParams || {},
        postData: request.postData || null,
        
        // Response data
        responseStatus: request.responseStatus || null,
        responseHeaders: request.responseHeaders || {},
        statusLine: request.statusLine || '',
        
        // Additional info
        error: request.error || null,
        completedAt: request.completedAt || null,
        fromCache: request.fromCache || false,
        ip: request.ip || ''
      }
    };

    // Store prepared message in request object for debugging
    request.kafkaMessagePrepared = kafkaMessage;

    // Log the prepared message (for debugging)
    console.log('[Kafka] Message prepared for:', request.url);
    console.log('[Kafka] Message format:', {
      key: kafkaMessage.key,
      valueFields: Object.keys(kafkaMessage.value),
      backendUrl: backendUrl,
      clientId: clientId,
      brokers: brokers,
      topic: topic
    });
    console.log('[Kafka] Full message value:', kafkaMessage.value);

    // TODO: In the future, uncomment below to actually send to backend
    /*
    fetch(backendUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clientId: clientId,
        brokers: brokers,
        topic: topic,
        message: kafkaMessage
      })
    })
      .then(response => response.json())
      .then(data => {
        if (data.success) {
          console.log('[Kafka] Message sent successfully:', request.url);
        } else {
          console.error('[Kafka] Send failed:', data.error);
        }
      })
      .catch(err => {
        console.error('[Kafka] Backend connection failed:', err.message);
      });
    */
  });
}

chrome.webRequest.onBeforeRequest.addListener(
  function (details) {
    if (details.type === "xmlhttprequest" || details.type === "fetch" || details.type === "other") {
      if (shouldExcludeUrl(details.url)) {
        return;
      }

      const requestHost = getHostFromUrl(details.url);
      if (requestHost) {
        if (!seenHosts.has(requestHost)) {
          seenHosts.add(requestHost);
          saveHostState();
          notifyRequestsUpdated();
        }
        if (!favoriteHosts.has(requestHost)) {
          return;
        }
      } else {
        return;
      }

      const request = {
        requestId: details.requestId,
        url: details.url,
        method: details.method,
        requestBody: details.requestBody ? details.requestBody : null,
        protocol: details.initiator || details.url.split(':')[0],
        headers: {},
        queryParams: {},
        postData: null,
        count: 1,
        signature: ''
      };

      const urlObj = new URL(details.url);
      urlObj.searchParams.forEach((value, name) => {
        request.queryParams[name] = value;
      });

      // *** BURADAKİ requestBody İŞLEME BLOKUNU DÜZELTTİK ***
      if (details.requestBody) {
        if (details.requestBody.formData) {
          request.postData = details.requestBody.formData;
          // console.log("Captured Form Data:", request.postData);
        } else if (details.requestBody.raw) {
          try {
            const decoder = new TextDecoder("utf-8");
            if (details.requestBody.raw[0] && details.requestBody.raw[0].bytes) {
              request.postData = decoder.decode(details.requestBody.raw[0].bytes);
              // console.log("Captured Raw Body:", request.postData);
            } else {
              // console.warn("Raw body present, but no bytes data for requestId:", details.requestId);
              request.postData = "Raw body data unreadable.";
            }
          } catch (e) {
            console.error("Failed to decode raw request body (try-catch error):", e);
            request.postData = "Could not decode raw body due to internal error.";
          }
        } else { // <--- BU ELSE ARTIK 'if (details.requestBody)' bloğuna ait
          // details.requestBody var ama ne formData, ne raw değilse (örn. .error)
          console.warn("Unhandled requestBody structure (not raw, not form-data) for requestId:", details.requestId, details.requestBody);
          request.postData = "Unhandled request body format or error.";
        }
      }
      // *** END OF requestBody İŞLEME BLOKU ***

      request.signature = buildRequestSignature(request);
      capturedRequests.push(request);
      const newIndex = capturedRequests.length - 1;
      requestIndexBySignature.set(request.signature, newIndex);
      requestIndexByRequestId.set(details.requestId, newIndex);
      notifyRequestsUpdated();
    }
  }, // <--- 'function(details) { ... }' bloğunun kapanışı ve argüman ayracı
  { urls: ["<all_urls>"] },
  ["requestBody"]
);

chrome.webRequest.onBeforeSendHeaders.addListener(
  function (details) {
    const requestIndex = requestIndexByRequestId.get(details.requestId);
    if (requestIndex !== undefined) {
      const headersObj = {};
      details.requestHeaders.forEach(header => {
        headersObj[header.name] = header.value;
      });

      const request = capturedRequests[requestIndex];
      const previousSignature = request.signature;
      request.headers = headersObj;
      request.signature = buildRequestSignature(request);

      const existingIndex = requestIndexBySignature.get(request.signature);
      if (existingIndex !== undefined && existingIndex !== requestIndex) {
        const existingRequest = capturedRequests[existingIndex];
        existingRequest.count = (existingRequest.count || 1) + (request.count || 1);
        capturedRequests.splice(requestIndex, 1);
        rebuildRequestIndexes();
        notifyRequestsUpdated();
        return;
      }

      if (previousSignature !== request.signature) {
        if (requestIndexBySignature.get(previousSignature) === requestIndex) {
          requestIndexBySignature.delete(previousSignature);
        }
        requestIndexBySignature.set(request.signature, requestIndex);
      }
    }
  },
  { urls: ["<all_urls>"] },
  ["requestHeaders"]
);

// Response headers listener
chrome.webRequest.onHeadersReceived.addListener(
  function (details) {
    const requestIndex = requestIndexByRequestId.get(details.requestId);
    if (requestIndex !== undefined) {
      const request = capturedRequests[requestIndex];
      
      // Capture response headers
      const responseHeadersObj = {};
      if (details.responseHeaders) {
        details.responseHeaders.forEach(header => {
          responseHeadersObj[header.name] = header.value;
        });
      }
      request.responseHeaders = responseHeadersObj;
      
      // Capture response status
      request.responseStatus = details.statusCode;
      request.statusLine = details.statusLine || `${details.statusCode}`;
      
      // Capture fromCache and IP
      request.fromCache = details.fromCache || false;
      request.ip = details.ip || '';
    }
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders"]
);

// Request completed listener
chrome.webRequest.onCompleted.addListener(
  function (details) {
    const requestIndex = requestIndexByRequestId.get(details.requestId);
    if (requestIndex !== undefined) {
      const request = capturedRequests[requestIndex];
      
      // Set completion timestamp
      request.completedAt = Date.now();
      
      // Check if this host is active for Kafka
      const requestHost = getHostFromUrl(request.url);
      if (requestHost && activeKafkaHosts.has(requestHost)) {
        // Prepare Kafka message (does not send yet)
        prepareKafkaMessage(request);
      }
    }
  },
  { urls: ["<all_urls>"] }
);

// Request error listener
chrome.webRequest.onErrorOccurred.addListener(
  function (details) {
    const requestIndex = requestIndexByRequestId.get(details.requestId);
    if (requestIndex !== undefined) {
      const request = capturedRequests[requestIndex];
      
      // Capture error information
      request.error = details.error || 'Unknown error';
      request.completedAt = Date.now();
      
      // Check if this host is active for Kafka
      const requestHost = getHostFromUrl(request.url);
      if (requestHost && activeKafkaHosts.has(requestHost)) {
        // Prepare Kafka message even for errors (does not send yet)
        prepareKafkaMessage(request);
      }
    }
  },
  { urls: ["<all_urls>"] }
);

// Postman'a aktarmak için verileri döndüren fonksiyon
function getCapturedRequests() {
  return capturedRequests;
}

// Popup'tan gelen mesajları dinleme (TEK BİR ADET OLMALI VE TÜM LOGİĞİ İÇERMELİ)
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  try {
    if (message.action === "updateActiveKafkaHosts") {
      activeKafkaHosts = new Set(message.hosts);
      console.log('Active Kafka hosts updated:', Array.from(activeKafkaHosts));
      sendResponse({ success: true, hosts: Array.from(activeKafkaHosts) });
    } else if (message.action === "getHostData") {
      const hostUnion = new Set([...seenHosts, ...favoriteHosts]);
      sendResponse({
        requests: getCapturedRequests(),
        hosts: Array.from(hostUnion),
        favorites: Array.from(favoriteHosts)
      });
    } else if (message.action === "getRequests") {
      sendResponse({ requests: getCapturedRequests() });
    } else if (message.action === "clearRequests") {
      capturedRequests = [];
      favoriteHosts = new Set();
      seenHosts = new Set();
      rebuildRequestIndexes();
      saveHostState();
      sendResponse({ success: true });
      notifyRequestsUpdated();
    } else if (message.action === "deleteRequest") {
      const indexToDelete = message.index;
      if (indexToDelete >= 0 && indexToDelete < capturedRequests.length) {
        capturedRequests.splice(indexToDelete, 1);
        rebuildRequestIndexes();
        sendResponse({ success: true });
        // console.log("Request deleted at index:", indexToDelete);
        notifyRequestsUpdated();
      } else {
        sendResponse({ success: false, error: "Invalid index" });
        // console.error("Attempted to delete request with invalid index:", indexToDelete);
      }
    } else if (message.action === "toggleFavorite") {
      const host = message.host;
      if (!host) {
        sendResponse({ success: false, error: "Missing host" });
        return;
      }
      if (favoriteHosts.has(host)) {
        favoriteHosts.delete(host);
        capturedRequests = capturedRequests.filter((req) => getHostFromUrl(req.url) !== host);
        rebuildRequestIndexes();
      } else {
        favoriteHosts.add(host);
      }
      seenHosts.add(host);
      saveHostState();
      sendResponse({ success: true, favorites: Array.from(favoriteHosts) });
      notifyRequestsUpdated();
    } else if (message.action === "deleteHost") {
      const hostToDelete = message.host;
      if (!hostToDelete) {
        sendResponse({ success: false, error: "Missing host" });
        return;
      }
      capturedRequests = capturedRequests.filter((req) => {
        try {
          return new URL(req.url).host !== hostToDelete;
        } catch (e) {
          return true;
        }
      });
      rebuildRequestIndexes();
      favoriteHosts.delete(hostToDelete);
      seenHosts.delete(hostToDelete);
      saveHostState();
      sendResponse({ success: true });
      notifyRequestsUpdated();
    } else {
      sendResponse({ success: false, error: "Unknown action" });
    }
  } catch (error) {
    console.error("Message handling failed:", error);
    sendResponse({ success: false, error: "Handler error" });
  }
  return true; // Keep the message channel open for async responses
});
