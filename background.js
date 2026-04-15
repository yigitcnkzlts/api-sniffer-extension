let capturedRequests = [];
let favoriteHosts = new Set();
let seenHosts = new Set();
let requestIndexBySignature = new Map();
let requestIndexByRequestId = new Map();

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => {
    console.warn("Failed to set side panel behavior:", error);
  });
}

chrome.storage.local.get(["favoriteHosts", "seenHosts"], (data) => {
  if (Array.isArray(data.favoriteHosts)) {
    favoriteHosts = new Set(data.favoriteHosts);
  }
  if (Array.isArray(data.seenHosts)) {
    seenHosts = new Set(data.seenHosts);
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
chrome.webRequest.onBeforeRequest.addListener(
  function (details) {
    if (details.type === "xmlhttprequest" || details.type === "fetch" || details.type === "other") {
      if (shouldExcludeUrl(details.url)) {
        // console.log("Excluded URL based on filter:", details.url);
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
      // console.log("Request captured (onBeforeRequest):", request.method, request.url);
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
      // console.log("Headers captured for request (onBeforeSendHeaders):", details.requestId, headersObj);
    } else {
      // console.warn("Received headers for an uncaptured request:", details.requestId, details.url);
    }
  },
  { urls: ["<all_urls>"] },
  ["requestHeaders"]
);

// Postman'a aktarmak için verileri döndüren fonksiyon
function getCapturedRequests() {
  return capturedRequests;
}

// Popup'tan gelen mesajları dinleme (TEK BİR ADET OLMALI VE TÜM LOGİĞİ İÇERMELİ)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  try {
    if (message.action === "getHostData") {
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
});


