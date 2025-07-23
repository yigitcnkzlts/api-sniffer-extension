document.addEventListener('DOMContentLoaded', () => {
  const exportButton = document.getElementById('exportButton');
  const clearButton = document.getElementById('clearButton');
  const requestsList = document.getElementById('requestsList');

  // İstekleri background script'ten al ve listele
  function displayRequests() {
    chrome.runtime.sendMessage({ action: "getRequests" }, (response) => {
      requestsList.innerHTML = ''; // Listeyi temizle
      if (response && response.requests && response.requests.length > 0) {
        response.requests.forEach((req, index) => { // index'i de alıyoruz
          const requestItem = document.createElement('div');
          requestItem.className = 'request-item';
          requestItem.dataset.index = index; // Silme işlemi için index'i kaydediyoruz
          
          const methodUrl = document.createElement('p');
          methodUrl.className = 'method-url';
          methodUrl.textContent = `${req.method} ${req.url}`;
          requestItem.appendChild(methodUrl);

          // Delete Button
          const deleteButton = document.createElement('button');
          deleteButton.className = 'delete-button';
          deleteButton.textContent = 'x';
          deleteButton.title = 'Remove this request';
          deleteButton.addEventListener('click', () => {
            // Arka plana silme mesajı gönder
            chrome.runtime.sendMessage({ action: "deleteRequest", index: parseInt(requestItem.dataset.index) }, (res) => {
              if (res.success) {
                displayRequests(); // Liste güncelledikten sonra tekrar çiz
              } else {
                alert('Failed to delete request.');
              }
            });
          });
          requestItem.appendChild(deleteButton);


          // Query Params
          if (Object.keys(req.queryParams).length > 0) {
            const queryParamsToggle = document.createElement('p');
            queryParamsToggle.className = 'request-header-toggle';
            queryParamsToggle.textContent = 'Show Query Params';
            requestItem.appendChild(queryParamsToggle);

            const queryParamsContent = document.createElement('div');
            queryParamsContent.className = 'request-headers';
            for (const key in req.queryParams) {
                const p = document.createElement('p');
                p.textContent = `${key}: ${req.queryParams[key]}`;
                queryParamsContent.appendChild(p);
            }
            requestItem.appendChild(queryParamsContent);

            queryParamsToggle.addEventListener('click', () => {
                queryParamsContent.style.display = queryParamsContent.style.display === 'none' ? 'block' : 'none';
                queryParamsToggle.textContent = queryParamsContent.style.display === 'none' ? 'Show Query Params' : 'Hide Query Params';
            });
          }

          // Headers
          if (Object.keys(req.headers).length > 0) {
            const headersToggle = document.createElement('p');
            headersToggle.className = 'request-header-toggle';
            headersToggle.textContent = 'Show Headers';
            requestItem.appendChild(headersToggle);

            const headersContent = document.createElement('div');
            headersContent.className = 'request-headers';
            for (const key in req.headers) {
              const p = document.createElement('p');
              p.textContent = `${key}: ${req.headers[key]}`;
              headersContent.appendChild(p);
            }
            requestItem.appendChild(headersContent);

            headersToggle.addEventListener('click', () => {
              headersContent.style.display = headersContent.style.display === 'none' ? 'block' : 'none';
              headersToggle.textContent = headersContent.style.display === 'none' ? 'Show Headers' : 'Hide Headers';
            });
          }

          // Payload (Request Body)
          if (req.postData) {
            const payloadToggle = document.createElement('p');
            payloadToggle.className = 'payload-toggle';
            payloadToggle.textContent = 'Show Payload';
            requestItem.appendChild(payloadToggle);

            const payloadContent = document.createElement('div');
            payloadContent.className = 'payload-content';
            
            let payloadText = '';
            if (typeof req.postData === 'object') {
                payloadText = JSON.stringify(req.postData, null, 2);
            } else {
                payloadText = req.postData;
            }
            payloadContent.textContent = payloadText;
            requestItem.appendChild(payloadContent);

            payloadToggle.addEventListener('click', () => {
                payloadContent.style.display = payloadContent.style.display === 'none' ? 'block' : 'none';
                payloadToggle.textContent = payloadContent.style.display === 'none' ? 'Show Payload' : 'Hide Payload';
            });
          }

          requestsList.appendChild(requestItem);
        });
      } else {
        requestsList.innerHTML = '<p>No requests captured yet.</p>';
      }
    });
  }

  // Postman koleksiyonunu oluşturma fonksiyonu
  function createPostmanCollection(requests) {
    const collection = {
      info: {
        _postman_id: generateGuid(),
        name: "Captured Network Requests",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
      },
      item: requests.map(req => {
        const urlObj = new URL(req.url);

        let postmanBody = {}; // Postman'in 'body' objesi için nihai yapı
        let bodyMode = "";

        if (req.postData) {
          if (typeof req.postData === 'object' && !Array.isArray(req.postData) && Object.keys(req.postData).every(key => Array.isArray(req.postData[key]))) {
            // FormData ise
            bodyMode = "formdata";
            postmanBody.formdata = Object.keys(req.postData).map(key => ({
              key: key,
              value: req.postData[key][0],
              type: "text"
            }));
            // Postman'in FormData'da raw veya options'a ihtiyacı yoktur, sadece formdata dizisi yeterlidir.
          } else if (typeof req.postData === 'string') {
            // Raw (JSON, XML, Text) ise
            bodyMode = "raw";
            postmanBody.raw = req.postData;

            const contentTypeHeader = Object.keys(req.headers).find(h => h.toLowerCase() === 'content-type');
            if (contentTypeHeader) {
              if (req.headers[contentTypeHeader].includes('application/json')) {
                postmanBody.options = { raw: { language: 'json' } };
              } else if (req.headers[contentTypeHeader].includes('application/xml')) {
                postmanBody.options = { raw: { language: 'xml' } };
              } else if (req.headers[contentTypeHeader].includes('text/plain')) {
                postmanBody.options = { raw: { language: 'text' } };
              }
            } else {
              // Content-Type header yoksa varsayılan olarak text al
              postmanBody.options = { raw: { language: 'text' } };
            }
          } else {
            // Diğer bilinmeyen türler için varsayılan raw text
            bodyMode = "raw";
            postmanBody.raw = String(req.postData);
            postmanBody.options = { raw: { language: 'text' } };
          }
        }

        const headersArray = Object.keys(req.headers).map(key => ({
          key: key,
          value: req.headers[key]
        }));

        const queryParamsArray = Object.keys(req.queryParams).map(key => ({
          key: key,
          value: req.queryParams[key]
        }));

        // İstek gövdesi varsa 'body' özelliğini ekle
        const requestBodyProperty = bodyMode ? { body: { mode: bodyMode, ...postmanBody } } : {};

        return {
          name: `${req.method} ${urlObj.pathname}`,
          request: {
            method: req.method,
            header: headersArray,
            url: {
              raw: req.url,
              protocol: urlObj.protocol.replace(':', ''),
              host: urlObj.hostname.split('.'),
              port: urlObj.port || undefined,
              path: urlObj.pathname.split('/').filter(p => p !== ''),
              query: queryParamsArray
            },
            ...requestBodyProperty // body objesini buraya spread ediyoruz
          },
          response: []
        };
      })
    };
    return collection;
  }

// generateGuid fonksiyonu değişmediği için buraya eklemiyorum, aynı kalacak.

  // GUID oluşturma (Postman için)
  function generateGuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  // Export düğmesine tıklama olayı
  exportButton.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: "getRequests" }, (response) => {
      if (response && response.requests && response.requests.length > 0) {
        const postmanCollection = createPostmanCollection(response.requests);
        const jsonString = JSON.stringify(postmanCollection, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        chrome.downloads.download({
          url: url,
          filename: 'network_traffic_postman_collection.json',
          saveAs: true
        });
      } else {
        alert('No requests to export!');
      }
    });
  });

  // Clear düğmesine tıklama olayı
  clearButton.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all captured requests?')) {
        chrome.runtime.sendMessage({ action: "clearRequests" }, (response) => {
            if (response.success) {
                displayRequests();
                alert('All captured requests cleared!');
            }
        });
    }
  });

  // Sayfa yüklendiğinde istekleri listele
  displayRequests();
});