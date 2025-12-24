document.addEventListener('DOMContentLoaded', () => {
  const exportButton = document.getElementById('exportButton');
  const exportSwaggerButton = document.getElementById('exportSwaggerButton');
  const clearButton = document.getElementById('clearButton');
  const requestsList = document.getElementById('requestsList');
  const requestCount = document.getElementById('requestCount');
  const hostCount = document.getElementById('hostCount');
  const endpointCount = document.getElementById('endpointCount');
  const requestCountChip = document.getElementById('requestCountChip');
  const versionPill = document.getElementById('versionPill');

  function updateStats(requests) {
    const hostSet = new Set();
    const endpointSet = new Set();

    requests.forEach((req) => {
      try {
        const urlObj = new URL(req.url);
        hostSet.add(urlObj.host);
        endpointSet.add(urlObj.pathname || '/');
      } catch (error) {
        endpointSet.add(req.url);
      }
    });

    requestCount.textContent = requests.length;
    hostCount.textContent = hostSet.size;
    endpointCount.textContent = endpointSet.size;
    requestCountChip.textContent = `JSON (${requests.length})`;
  }

  function loadVersion() {
    if (!versionPill) {
      return;
    }

    fetch(chrome.runtime.getURL('package.json'))
      .then((response) => response.json())
      .then((data) => {
        if (data && data.version) {
          versionPill.textContent = 'v' + data.version;
        }
      })
      .catch((error) => {
        console.warn('Failed to load version from package.json:', error);
      });
  }

  function toggleSection(button, section, label) {
    const isOpen = section.classList.toggle('is-open');
    button.textContent = isOpen ? `Hide ${label}` : label;
  }

  function displayRequests() {
    chrome.runtime.sendMessage({ action: "getRequests" }, (response) => {
      const requests = response && response.requests ? response.requests : [];
      requestsList.innerHTML = '';

      if (requests.length > 0) {
        updateStats(requests);

        requests.forEach((req, index) => {
          const requestItem = document.createElement('div');
          requestItem.className = 'request-item';
          requestItem.dataset.index = index;

          let urlObj;
          try {
            urlObj = new URL(req.url);
          } catch (error) {
            urlObj = { pathname: req.url, host: '' };
          }

          const mainRow = document.createElement('div');
          mainRow.className = 'request-main';

          const methodPill = document.createElement('span');
          const methodClass = `method-${req.method.toLowerCase()}`;
          methodPill.className = `method-pill ${methodClass}`;
          methodPill.textContent = req.method;

          const urlBlock = document.createElement('div');
          urlBlock.className = 'url-block';

          const pathText = document.createElement('div');
          pathText.className = 'url-path';
          pathText.textContent = urlObj.pathname || '/';

          const hostText = document.createElement('div');
          hostText.className = 'url-host';
          hostText.textContent = urlObj.host;

          urlBlock.appendChild(pathText);
          urlBlock.appendChild(hostText);
          mainRow.appendChild(methodPill);
          mainRow.appendChild(urlBlock);
          requestItem.appendChild(mainRow);

          const deleteButton = document.createElement('button');
          deleteButton.className = 'delete-button';
          deleteButton.innerHTML = '<i class="fa-solid fa-xmark"></i>';
          deleteButton.title = 'Remove this request';
          deleteButton.setAttribute('aria-label', 'Remove this request');
          deleteButton.addEventListener('click', () => {
            chrome.runtime.sendMessage({ action: "deleteRequest", index: parseInt(requestItem.dataset.index, 10) }, (res) => {
              if (res.success) {
                displayRequests();
              } else {
                alert('Failed to delete request.');
              }
            });
          });
          requestItem.appendChild(deleteButton);

          const toggles = document.createElement('div');
          toggles.className = 'request-toggles';

          if (Object.keys(req.queryParams).length > 0) {
            const queryParamsToggle = document.createElement('button');
            queryParamsToggle.type = 'button';
            queryParamsToggle.className = 'toggle-button';
            queryParamsToggle.textContent = 'Query Params';

            const queryParamsContent = document.createElement('div');
            queryParamsContent.className = 'request-headers';
            for (const key in req.queryParams) {
              const p = document.createElement('p');
              p.textContent = `${key}: ${req.queryParams[key]}`;
              queryParamsContent.appendChild(p);
            }

            queryParamsToggle.addEventListener('click', () => {
              toggleSection(queryParamsToggle, queryParamsContent, 'Query Params');
            });

            toggles.appendChild(queryParamsToggle);
            requestItem.appendChild(queryParamsContent);
          }

          if (Object.keys(req.headers).length > 0) {
            const headersToggle = document.createElement('button');
            headersToggle.type = 'button';
            headersToggle.className = 'toggle-button';
            headersToggle.textContent = 'Headers';

            const headersContent = document.createElement('div');
            headersContent.className = 'request-headers';
            for (const key in req.headers) {
              const p = document.createElement('p');
              p.textContent = `${key}: ${req.headers[key]}`;
              headersContent.appendChild(p);
            }

            headersToggle.addEventListener('click', () => {
              toggleSection(headersToggle, headersContent, 'Headers');
            });

            toggles.appendChild(headersToggle);
            requestItem.appendChild(headersContent);
          }

          if (req.postData) {
            const payloadToggle = document.createElement('button');
            payloadToggle.type = 'button';
            payloadToggle.className = 'toggle-button';
            payloadToggle.textContent = 'Payload';

            const payloadContent = document.createElement('div');
            payloadContent.className = 'payload-content';

            let payloadText = '';
            if (typeof req.postData === 'object') {
              payloadText = JSON.stringify(req.postData, null, 2);
            } else {
              payloadText = req.postData;
            }
            payloadContent.textContent = payloadText;

            payloadToggle.addEventListener('click', () => {
              toggleSection(payloadToggle, payloadContent, 'Payload');
            });

            toggles.appendChild(payloadToggle);
            requestItem.appendChild(payloadContent);
          }

          if (toggles.children.length > 0) {
            requestItem.appendChild(toggles);
          }

          requestsList.appendChild(requestItem);
        });
      } else {
        updateStats([]);
        requestsList.innerHTML = '<div class="empty-state">No requests captured yet.</div>';
      }
    });
  }

  function createSwaggerJson(requests) {
    const paths = {};

    requests.forEach(req => {
      const urlObj = new URL(req.url);
      const path = urlObj.pathname;
      const method = req.method.toLowerCase();

      if (!paths[path]) {
        paths[path] = {};
      }

      paths[path][method] = {
        tags: [path.split('/')[1]],
        parameters: [],
        requestBody: {},
        responses: {}
      };

      const currentPath = paths[path][method];

      if (Object.keys(req.headers).length > 0) {
        Object.keys(req.headers).forEach(headerKey => {
          currentPath.parameters.push({
            name: headerKey,
            in: "header",
            schema: {
              type: "string",
              default: req.headers[headerKey]
            }
          });
        });
      }

      if (Object.keys(req.queryParams).length > 0) {
        Object.keys(req.queryParams).forEach(paramKey => {
          currentPath.parameters.push({
            name: paramKey,
            in: "query",
            required: false,
            schema: {
              type: "string",
              default: req.queryParams[paramKey]
            }
          });
        });
      }

      if (req.postData) {
        let exampleData = {};
        let schemaType = "object";

        try {
          exampleData = JSON.parse(req.postData);
        } catch (e) {
          exampleData = req.postData;
          schemaType = "string";
        }

        currentPath.requestBody = {
          content: {
            "application/json": {
              example: exampleData,
              schema: {
                type: schemaType,
                default: ""
              }
            }
          }
        };
      }

      currentPath.responses = {
        "200": {
          description: "Successful operation",
          content: {
            "application/json": {
              example: "No response body captured by extension",
              schema: {
                type: "object",
                default: ""
              }
            }
          }
        }
      };
    });

    const swaggerJson = {
      openapi: "3.0.1",
      info: {
        title: "Captured API Documentation",
        version: "1.0.0"
      },
      servers: [{ url: "/", description: "Base URL" }],
      paths: paths,
      components: {
        securitySchemes: {
          Authorization: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT"
          }
        }
      }
    };

    return swaggerJson;
  }

  function createPostmanCollection(requests) {
    const collection = {
      info: {
        _postman_id: generateGuid(),
        name: "Captured Network Requests",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
      },
      item: requests.map(req => {
        const urlObj = new URL(req.url);

        let postmanBody = {};
        let bodyMode = "";

        if (req.postData) {
          if (typeof req.postData === 'object' && !Array.isArray(req.postData) && Object.keys(req.postData).every(key => Array.isArray(req.postData[key]))) {
            bodyMode = "formdata";
            postmanBody.formdata = Object.keys(req.postData).map(key => ({
              key: key,
              value: req.postData[key][0],
              type: "text"
            }));
          } else if (typeof req.postData === 'string') {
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
              postmanBody.options = { raw: { language: 'text' } };
            }
          } else {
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
            ...requestBodyProperty
          },
          response: []
        };
      })
    };
    return collection;
  }

  function generateGuid() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0, v = c == 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  exportSwaggerButton.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: "getRequests" }, (response) => {
      if (response && response.requests && response.requests.length > 0) {
        const swaggerCollection = createSwaggerJson(response.requests);
        const jsonString = JSON.stringify(swaggerCollection, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        chrome.downloads.download({
          url: url,
          filename: 'apifort_network_traffic_swagger_collection.json',
          saveAs: true
        });
      } else {
        alert('No requests to export!');
      }
    });
  });

  exportButton.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: "getRequests" }, (response) => {
      if (response && response.requests && response.requests.length > 0) {
        const postmanCollection = createPostmanCollection(response.requests);
        const jsonString = JSON.stringify(postmanCollection, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        chrome.downloads.download({
          url: url,
          filename: 'apifort_network_traffic_postman_collection.json',
          saveAs: true
        });
      } else {
        alert('No requests to export!');
      }
    });
  });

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

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.action === 'requestsUpdated') {
      displayRequests();
    }
  });

  loadVersion();
  displayRequests();
});
