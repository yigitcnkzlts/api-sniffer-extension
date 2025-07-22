let capturedRequests = [];

// Filtreleme için regex deseni ve dosya uzantıları listesi
const EXCLUDED_EXTENSIONS = ['.css', '.js', '.json', '.svg', '.ico'];
const EXCLUDED_PATH_SEGMENTS = ['/assets/', '/images/']; // URL içinde aranacak klasörler

// Yardımcı fonksiyon: Bir URL'nin dışlanması gerekip gerekmediğini kontrol eder
function shouldExcludeUrl(url) {
  // Dosya uzantısına göre kontrol
  const urlLower = url.toLowerCase();
  for (const ext of EXCLUDED_EXTENSIONS) {
    if (urlLower.endsWith(ext)) {
      return true;
    }
  }

  // Klasör segmentlerine göre kontrol
  for (const segment of EXCLUDED_PATH_SEGMENTS) {
    if (urlLower.includes(segment)) {
      return true;
    }
  }

  return false;
}

// Yardımcı fonksiyon: Bir URL'nin zaten yakalanıp yakalanmadığını kontrol eder
function isUrlAlreadyCaptured(url) {
  return capturedRequests.some(request => request.url === url);
}

chrome.webRequest.onBeforeRequest.addListener(
  function(details) {
    // Sadece fetch, XHR ve diğer (genel) istek tiplerini dinle
    if (details.type === "xmlhttprequest" || details.type === "fetch" || details.type === "other") {

      // Yeni eklenen filtreleme kontrolü
      if (shouldExcludeUrl(details.url)) {
        console.log("Excluded URL based on filter:", details.url);
        return; // Filtrelenen URL'leri atla
      }

      // Tekrarlı URL kontrolü
      if (isUrlAlreadyCaptured(details.url)) {
        console.log("Duplicate URL skipped:", details.url);
        return; // Eğer URL zaten yakalandıysa, işlemi durdur
      }

      const request = {
        requestId: details.requestId,
        url: details.url,
        method: details.method,
        requestBody: details.requestBody ? details.requestBody : null,
        protocol: details.initiator || details.url.split(':')[0],
        headers: {}, // onBeforeSendHeaders tarafından doldurulacak
        queryParams: {},
        postData: null
      };

      const urlObj = new URL(details.url);
      urlObj.searchParams.forEach((value, name) => {
        request.queryParams[name] = value;
      });

      if (details.requestBody) {
        if (details.requestBody.formData) {
          // Form verisi (key-value çiftleri)
          request.postData = details.requestBody.formData;
          console.log("Captured Form Data:", request.postData);
        } else if (details.requestBody.raw) {
          // Raw veri (JSON, XML, text)
          try {
            // Raw verinin bir Uint8Array olduğunu varsayıyoruz
            const decoder = new TextDecoder("utf-8");
            // birden fazla 'raw' öğesi olabilir, genellikle ilki body'dir
            if (details.requestBody.raw[0] && details.requestBody.raw[0].bytes) {
              request.postData = decoder.decode(details.requestBody.raw[0].bytes);
              console.log("Captured Raw Body:", request.postData);
            } else if (details.requestBody.raw[0] && details.requestBody.raw[0].file) {
              // Dosya yüklemeleri (genellikle dosya yolunu içerir, body'yi değil)
              request.postData = "File upload detected (body not captured directly).";
              console.log("Captured File Upload:", request.postData);
            }
          } catch (e) {
            console.error("Failed to decode raw request body:", e);
            request.postData = "Could not decode raw body.";
          }
        } else if (details.requestBody.error) {
            console.error("Error capturing request body:", details.requestBody.error);
            request.postData = "Error capturing request body: " + details.requestBody.error;
        }
      }

      capturedRequests.push(request);
      console.log("Request captured (onBeforeRequest):", request.method, request.url);
    }
  },
  { urls: ["<all_urls>"] },
  ["requestBody"]
);

chrome.webRequest.onBeforeSendHeaders.addListener(
  function(details) {
    const requestIndex = capturedRequests.findIndex(req => req.requestId === details.requestId);
    if (requestIndex !== -1) {
      const headersObj = {};
      details.requestHeaders.forEach(header => {
        headersObj[header.name] = header.value;
      });
      capturedRequests[requestIndex].headers = headersObj;
      console.log("Headers captured for request (onBeforeSendHeaders):", details.requestId, headersObj);
    }
  },
  { urls: ["<all_urls>"] },
  ["requestHeaders"]
);

// Postman'a aktarmak için verileri döndüren fonksiyon
function getCapturedRequests() {
  return capturedRequests;
}

// Popup'tan gelen mesajları dinleme
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "getRequests") {
    sendResponse({ requests: getCapturedRequests() });
  } else if (message.action === "clearRequests") {
    capturedRequests = [];
    sendResponse({ success: true });
  }
});

// Mevcut 'background.js' dosyanıza bu kısmı ekleyin veya güncelleyin:

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "getRequests") {
    sendResponse({ requests: getCapturedRequests() });
  } else if (message.action === "clearRequests") {
    capturedRequests = [];
    sendResponse({ success: true });
  } else if (message.action === "deleteRequest") { // Yeni eklenen kısım
    const indexToDelete = message.index;
    if (indexToDelete >= 0 && indexToDelete < capturedRequests.length) {
      capturedRequests.splice(indexToDelete, 1); // İlgili item'ı sil
      sendResponse({ success: true });
      console.log("Request deleted at index:", indexToDelete);
    } else {
      sendResponse({ success: false, error: "Invalid index" });
      console.error("Attempted to delete request with invalid index:", indexToDelete);
    }
  }
});

// Diğer tüm fonksiyonlar (capturedRequests, isUrlAlreadyCaptured, shouldExcludeUrl, onBeforeRequest, onBeforeSendHeaders, getCapturedRequests) aynı kalacak.