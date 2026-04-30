document.addEventListener('DOMContentLoaded', () => {
  const exportButton = document.getElementById('exportButton');
  const exportSwaggerButton = document.getElementById('exportSwaggerButton');
  const clearButton = document.getElementById('clearButton');
  const hostList = document.getElementById('hostList');
  const apiList = document.getElementById('apiList');
  const hostHeader = document.getElementById('hostHeader');
  const apiHeader = document.getElementById('apiHeader');
  const apiHeaderTitle = document.getElementById('apiHeaderTitle');
  const backToHosts = document.getElementById('backToHosts');
  const requestCount = document.getElementById('requestCount');
  const hostCount = document.getElementById('hostCount');
  const endpointCount = document.getElementById('endpointCount');
  const requestCountChip = document.getElementById('requestCountChip');
  const versionPill = document.getElementById('versionPill');
  const favoriteFilter = document.getElementById('favoriteFilter');
  const hostSearch = document.getElementById('hostSearch');
  const endpointSearch = document.getElementById('endpointSearch');
  let selectedHost = null;
  let showFavoritesOnly = false;
  let hostSearchTerm = '';
  let endpointSearchTerm = '';
  
  // Kafka active hosts state
  let activeKafkaHosts = new Set();

  // Load activeKafkaHosts from storage on popup open
  function loadActiveKafkaHosts() {
    chrome.storage.local.get(['activeKafkaHosts'], (data) => {
      if (Array.isArray(data.activeKafkaHosts)) {
        activeKafkaHosts = new Set(data.activeKafkaHosts);
        console.log('Loaded active Kafka hosts from storage:', Array.from(activeKafkaHosts));
        
        // Send to background.js to sync
        chrome.runtime.sendMessage({
          action: 'updateActiveKafkaHosts',
          hosts: Array.from(activeKafkaHosts)
        }, (response) => {
          if (chrome.runtime.lastError) {
            console.error('Failed to sync active hosts to background:', chrome.runtime.lastError);
          } else {
            console.log('Active hosts synced to background:', response);
          }
        });
      }
    });
  }

  // Save activeKafkaHosts to storage
  function saveActiveKafkaHosts() {
    chrome.storage.local.set({
      activeKafkaHosts: Array.from(activeKafkaHosts)
    }, () => {
      if (chrome.runtime.lastError) {
        console.error('Failed to save active Kafka hosts:', chrome.runtime.lastError);
      } else {
        console.log('Active Kafka hosts saved to storage:', Array.from(activeKafkaHosts));
      }
    });
  }

  function updateStats(requests, favoriteHosts) {
    const hostSet = new Set();
    const endpointSet = new Set();
    let totalCount = 0;

    requests.forEach((req) => {
      try {
        const urlObj = new URL(req.url);
        hostSet.add(urlObj.host);
        endpointSet.add(urlObj.pathname || '/');
      } catch (error) {
        endpointSet.add(req.url);
      }
      totalCount += req.count || 1;
    });

    requestCount.textContent = totalCount;
    if (favoriteHosts) {
      hostCount.textContent = favoriteHosts.size;
    } else {
      hostCount.textContent = hostSet.size;
    }
    endpointCount.textContent = endpointSet.size;
    if (requestCountChip) {
      requestCountChip.textContent = `JSON (${totalCount})`;
    }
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

  function closeToggleItem(item) {
    item.section.classList.remove('is-open');
    item.button.classList.remove('is-active');
    item.button.setAttribute('aria-expanded', 'false');
  }

  function openToggleItem(item) {
    item.section.classList.add('is-open');
    item.button.classList.add('is-active');
    item.button.setAttribute('aria-expanded', 'true');
  }

  function sendMessageSafe(message, callback) {
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        console.warn('Message failed:', chrome.runtime.lastError.message);
        return;
      }
      if (callback) {
        callback(response);
      }
    });
  }

  function getRequestHost(request) {
    try {
      return new URL(request.url).host || 'unknown';
    } catch (error) {
      return 'unknown';
    }
  }

  function sanitizeFilename(value) {
    return String(value || 'host').replace(/[^a-z0-9._-]/gi, '_');
  }

  function showHostView() {
    hostHeader.classList.remove('is-hidden');
    hostList.classList.remove('is-hidden');
    apiHeader.classList.add('is-hidden');
    apiList.classList.add('is-hidden');
  }

  function showApiView(host) {
    hostHeader.classList.add('is-hidden');
    hostList.classList.add('is-hidden');
    apiHeader.classList.remove('is-hidden');
    apiList.classList.remove('is-hidden');
    apiHeaderTitle.textContent = host;
  }

  const toast = document.getElementById('toast');
  let toastTimeoutId = null;

  function showToast(message) {
    if (!toast) {
      return;
    }

    toast.textContent = message;
    toast.classList.add('is-visible');

    if (toastTimeoutId) {
      clearTimeout(toastTimeoutId);
    }

    toastTimeoutId = setTimeout(() => {
      toast.classList.remove('is-visible');
    }, 1500);
  }

  function copyTextToClipboard(text, successMessage) {
    if (!text) {
      return;
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => {
          if (successMessage) {
            showToast(successMessage);
          }
        })
        .catch(() => {});
      return;
    }

    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'absolute';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    if (successMessage) {
      showToast(successMessage);
    }
  }

  function copyHostToClipboard(host) {
    copyTextToClipboard(host, 'Host copied');
  }

  function copyRequestUrlToClipboard(url) {
    copyTextToClipboard(url, 'URL copied');
  }

  function escapeForSingleQuotes(value) {
    return String(value).replace(/'/g, `'\\''`);
  }

  function escapeForPowerShell(value) {
    return String(value)
      .replace(/`/g, '``')
      .replace(/\$/g, '`$')
      .replace(/"/g, '`"');
  }

  function buildBashCurlCommand(req) {
    const parts = ['curl', '-X', req.method];
    const url = req.url || '';
    parts.push(`'${escapeForSingleQuotes(url)}'`);

    if (req.headers && Object.keys(req.headers).length > 0) {
      Object.keys(req.headers).forEach((key) => {
        const headerValue = req.headers[key];
        parts.push('-H');
        parts.push(`'${escapeForSingleQuotes(`${key}: ${headerValue}`)}'`);
      });
    }

    if (req.postData) {
      let body = '';
      if (typeof req.postData === 'string') {
        body = req.postData;
      } else {
        try {
          body = JSON.stringify(req.postData);
        } catch (error) {
          body = String(req.postData);
        }
      }
      parts.push('--data-raw');
      parts.push(`'${escapeForSingleQuotes(body)}'`);
    }

    return parts.join(' ');
  }

  function buildPowerShellCurlCommand(req) {
    const parts = ['curl.exe', '-X', `"${escapeForPowerShell(req.method)}"`];
    const url = req.url || '';
    parts.push(`"${escapeForPowerShell(url)}"`);

    if (req.headers && Object.keys(req.headers).length > 0) {
      Object.keys(req.headers).forEach((key) => {
        const headerValue = req.headers[key];
        parts.push('-H');
        parts.push(`"${escapeForPowerShell(`${key}: ${headerValue}`)}"`);
      });
    }

    if (req.postData) {
      let body = '';
      if (typeof req.postData === 'string') {
        body = req.postData;
      } else {
        try {
          body = JSON.stringify(req.postData);
        } catch (error) {
          body = String(req.postData);
        }
      }
      parts.push('--data-raw');
      parts.push(`"${escapeForPowerShell(body)}"`);
    }

    return parts.join(' ');
  }

  function buildRequestItem(req, index) {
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
    pathText.title = urlObj.pathname || '/';

    const hostText = document.createElement('div');
    hostText.className = 'url-host';
    hostText.textContent = urlObj.host;

    urlBlock.appendChild(pathText);
    urlBlock.appendChild(hostText);
    mainRow.appendChild(methodPill);

    mainRow.appendChild(urlBlock);
    requestItem.appendChild(mainRow);

    if (req.count && req.count > 1) {
      const countPill = document.createElement('span');
      countPill.className = 'request-count';
      countPill.textContent = `x${req.count}`;
      countPill.title = 'Same request captured multiple times';
      requestItem.appendChild(countPill);
    }

    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-button';
    deleteButton.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    deleteButton.title = 'Remove this request';
    deleteButton.setAttribute('aria-label', 'Remove this request');
    deleteButton.addEventListener('click', () => {
      sendMessageSafe({ action: "deleteRequest", index: parseInt(requestItem.dataset.index, 10) }, (res) => {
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

    const detailSections = [];
    const toggleItems = [];

    const copyToggle = document.createElement('button');
    copyToggle.type = 'button';
    copyToggle.className = 'toggle-button toggle-copy';
    copyToggle.title = 'Copy URL';
    copyToggle.setAttribute('aria-label', 'Copy URL');
    copyToggle.innerHTML = '<i class="fa-solid fa-copy" aria-hidden="true"></i>';
    copyToggle.addEventListener('click', () => {
      copyRequestUrlToClipboard(req.url);
    });
    toggles.appendChild(copyToggle);

    if (Object.keys(req.queryParams).length > 0) {
      const queryParamsToggle = document.createElement('button');
      queryParamsToggle.type = 'button';
      queryParamsToggle.className = 'toggle-button';
      queryParamsToggle.setAttribute('aria-expanded', 'false');
      queryParamsToggle.innerHTML = '<span>Query Params</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';

      const queryParamsContent = document.createElement('div');
      queryParamsContent.className = 'request-headers';
      for (const key in req.queryParams) {
        const p = document.createElement('p');
        p.textContent = `${key}: ${req.queryParams[key]}`;
        queryParamsContent.appendChild(p);
      }

      toggleItems.push({ button: queryParamsToggle, section: queryParamsContent });

      toggles.appendChild(queryParamsToggle);
      detailSections.push(queryParamsContent);
    }

    if (Object.keys(req.headers).length > 0) {
      const headersToggle = document.createElement('button');
      headersToggle.type = 'button';
      headersToggle.className = 'toggle-button';
      headersToggle.setAttribute('aria-expanded', 'false');
      headersToggle.innerHTML = '<span>Headers</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';

      const headersContent = document.createElement('div');
      headersContent.className = 'request-headers';
      for (const key in req.headers) {
        const p = document.createElement('p');
        p.textContent = `${key}: ${req.headers[key]}`;
        headersContent.appendChild(p);
      }

      toggleItems.push({ button: headersToggle, section: headersContent });

      toggles.appendChild(headersToggle);
      detailSections.push(headersContent);
    }

    if (req.postData) {
      const payloadToggle = document.createElement('button');
      payloadToggle.type = 'button';
      payloadToggle.className = 'toggle-button';
      payloadToggle.setAttribute('aria-expanded', 'false');
      payloadToggle.innerHTML = '<span>Payload</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';

      const payloadContent = document.createElement('div');
      payloadContent.className = 'payload-content';

      let payloadText = '';
      if (typeof req.postData === 'object') {
        payloadText = JSON.stringify(req.postData, null, 2);
      } else {
        payloadText = req.postData;
      }
      payloadContent.textContent = payloadText;

      toggleItems.push({ button: payloadToggle, section: payloadContent });

      toggles.appendChild(payloadToggle);
      detailSections.push(payloadContent);
    }

    const curlToggle = document.createElement('button');
    curlToggle.type = 'button';
    curlToggle.className = 'toggle-button';
    curlToggle.setAttribute('aria-expanded', 'false');
    curlToggle.innerHTML = '<span>cURL</span><i class="fa-solid fa-chevron-down" aria-hidden="true"></i>';

    const curlContent = document.createElement('div');
    curlContent.className = 'curl-content';

    const curlTabs = document.createElement('div');
    curlTabs.className = 'curl-tabs';

    const bashTab = document.createElement('button');
    bashTab.type = 'button';
    bashTab.className = 'curl-tab is-active';
    bashTab.textContent = 'Bash/macOS';
    bashTab.dataset.target = 'bash';

    const winTab = document.createElement('button');
    winTab.type = 'button';
    winTab.className = 'curl-tab';
    winTab.textContent = 'Windows';
    winTab.dataset.target = 'win';

    curlTabs.appendChild(bashTab);
    curlTabs.appendChild(winTab);

    const bashCommand = buildBashCurlCommand(req);
    const winCommand = buildPowerShellCurlCommand(req);

    const bashPanel = document.createElement('div');
    bashPanel.className = 'curl-panel is-active';
    bashPanel.dataset.panel = 'bash';

    const bashHeader = document.createElement('div');
    bashHeader.className = 'curl-header';

    const bashTitle = document.createElement('span');
    bashTitle.textContent = 'cURL (Bash)';

    const bashCopy = document.createElement('button');
    bashCopy.type = 'button';
    bashCopy.className = 'curl-copy';
    bashCopy.title = 'Copy Bash cURL';
    bashCopy.setAttribute('aria-label', 'Copy Bash cURL');
    bashCopy.innerHTML = '<i class="fa-solid fa-copy" aria-hidden="true"></i>';
    bashCopy.addEventListener('click', () => {
      copyTextToClipboard(bashCommand, 'cURL copied');
    });

    bashHeader.appendChild(bashTitle);
    bashHeader.appendChild(bashCopy);

    const bashPre = document.createElement('pre');
    bashPre.className = 'curl-command';
    bashPre.textContent = bashCommand;

    bashPanel.appendChild(bashHeader);
    bashPanel.appendChild(bashPre);

    const winPanel = document.createElement('div');
    winPanel.className = 'curl-panel';
    winPanel.dataset.panel = 'win';

    const winHeader = document.createElement('div');
    winHeader.className = 'curl-header';

    const winTitle = document.createElement('span');
    winTitle.textContent = 'cURL (Windows)';

    const winCopy = document.createElement('button');
    winCopy.type = 'button';
    winCopy.className = 'curl-copy';
    winCopy.title = 'Copy Win cURL';
    winCopy.setAttribute('aria-label', 'Copy Win cURL');
    winCopy.innerHTML = '<i class="fa-solid fa-copy" aria-hidden="true"></i>';
    winCopy.addEventListener('click', () => {
      copyTextToClipboard(winCommand, 'cURL copied');
    });

    winHeader.appendChild(winTitle);
    winHeader.appendChild(winCopy);

    const winPre = document.createElement('pre');
    winPre.className = 'curl-command';
    winPre.textContent = winCommand;

    winPanel.appendChild(winHeader);
    winPanel.appendChild(winPre);

    curlTabs.addEventListener('click', (event) => {
      const target = event.target.closest('.curl-tab');
      if (!target) {
        return;
      }
      const tabKey = target.dataset.target;
      [bashTab, winTab].forEach((tab) => tab.classList.toggle('is-active', tab.dataset.target === tabKey));
      [bashPanel, winPanel].forEach((panel) => panel.classList.toggle('is-active', panel.dataset.panel === tabKey));
    });

    curlContent.appendChild(curlTabs);
    curlContent.appendChild(bashPanel);
    curlContent.appendChild(winPanel);

    toggleItems.push({ button: curlToggle, section: curlContent });
    toggles.appendChild(curlToggle);
    detailSections.push(curlContent);

    if (toggles.children.length > 0) {
      requestItem.appendChild(toggles);
    }

    if (toggleItems.length > 0) {
      toggleItems.forEach((item) => {
        item.button.addEventListener('click', () => {
          const isOpen = item.section.classList.contains('is-open');
          toggleItems.forEach((otherItem) => closeToggleItem(otherItem));
          if (!isOpen) {
            openToggleItem(item);
          }
        });
      });
    }

    detailSections.forEach((section) => {
      requestItem.appendChild(section);
    });

    return requestItem;
  }

  function exportHostSwagger(host, requests) {
    const hostRequests = requests.filter((req) => getRequestHost(req) === host);
    if (hostRequests.length === 0) {
      showToast('No requests for this host');
      return;
    }

    const swaggerCollection = createSwaggerJson(hostRequests);
    const jsonString = JSON.stringify(swaggerCollection, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const safeHost = sanitizeFilename(host);
    chrome.downloads.download({
      url: url,
      filename: `apifort_${safeHost}_swagger_collection.json`,
      saveAs: true
    });
    showToast('Swagger export started');
  }

  function exportHostPostman(host, requests) {
    const hostRequests = requests.filter((req) => getRequestHost(req) === host);
    if (hostRequests.length === 0) {
      showToast('No requests for this host');
      return;
    }

    const postmanCollection = createPostmanCollection(hostRequests);
    const jsonString = JSON.stringify(postmanCollection, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const safeHost = sanitizeFilename(host);
    chrome.downloads.download({
      url: url,
      filename: `apifort_${safeHost}_postman_collection.json`,
      saveAs: true
    });
    showToast('Postman export started');
  }

  function renderHostList(requests, hosts, favorites) {
    hostList.innerHTML = '';

    const normalizedSearch = hostSearchTerm.trim().toLowerCase();
    const visibleHosts = hosts.filter((host) => {
      const isFavorite = favorites && favorites.has(host);
      if (showFavoritesOnly && !isFavorite) {
        return false;
      }
      if (!normalizedSearch) {
        return true;
      }
      return host.toLowerCase().includes(normalizedSearch);
    });

    if (!visibleHosts || visibleHosts.length === 0) {
      if (hosts.length > 0 && hostSearchTerm.trim()) {
        hostList.innerHTML = '<div class="empty-state">No hosts match your search.</div>';
      } else if (showFavoritesOnly) {
        hostList.innerHTML = '<div class="empty-state">No favorite hosts yet.</div>';
      } else {
        hostList.innerHTML = '<div class="empty-state">No hosts detected yet.</div>';
      }
      return;
    }

    const hostMap = new Map();
    requests.forEach((req) => {
      const host = getRequestHost(req);
      const current = hostMap.get(host) || 0;
      hostMap.set(host, current + (req.count || 1));
    });

    const hostItems = visibleHosts.map((host) => ({
      host,
      count: hostMap.get(host) || 0,
      isFavorite: favorites ? favorites.has(host) : false
    }));

    hostItems
      .sort((a, b) => {
        if (a.isFavorite !== b.isFavorite) {
          return a.isFavorite ? -1 : 1;
        }
        return b.count - a.count;
      })
      .forEach(({ host, count, isFavorite }) => {
        const hostItem = document.createElement('div');
        hostItem.className = 'host-item';
        hostItem.dataset.host = host;
        hostItem.tabIndex = 0;

        const hostLeft = document.createElement('div');
        hostLeft.className = 'host-left';

        const hostFavorite = document.createElement('button');
        hostFavorite.type = 'button';
        hostFavorite.className = 'host-favorite';
        hostFavorite.title = isFavorite ? 'Unfavorite host' : 'Favorite host';
        hostFavorite.setAttribute('aria-label', hostFavorite.title);
        hostFavorite.innerHTML = isFavorite
          ? '<i class="fa-solid fa-star" aria-hidden="true"></i>'
          : '<i class="fa-regular fa-star" aria-hidden="true"></i>';
        hostFavorite.addEventListener('click', (event) => {
          event.stopPropagation();
          sendMessageSafe({ action: "toggleFavorite", host }, (res) => {
            if (res && res.success) {
              displayRequests();
            }
          });
        });

        const hostCopy = document.createElement('button');
        hostCopy.type = 'button';
        hostCopy.className = 'host-copy';
        hostCopy.title = 'Copy host';
        hostCopy.setAttribute('aria-label', 'Copy host');
        hostCopy.innerHTML = '<i class="fa-solid fa-copy" aria-hidden="true"></i>';
        hostCopy.addEventListener('click', (event) => {
          event.stopPropagation();
          copyHostToClipboard(host);
        });

        const hostName = document.createElement('span');
        hostName.className = 'host-name';
        hostName.textContent = host;
        hostName.title = host;

        hostLeft.appendChild(hostFavorite);
        hostLeft.appendChild(hostCopy);
        hostLeft.appendChild(hostName);

        const hostActions = document.createElement('div');
        hostActions.className = 'host-actions';

        // Play/Stop button for Kafka
        const playStopButton = document.createElement('button');
        playStopButton.type = 'button';
        playStopButton.className = 'host-play-stop';
        const isActive = activeKafkaHosts.has(host);
        playStopButton.title = isActive ? 'Stop sending to Kafka' : 'Start sending to Kafka';
        playStopButton.setAttribute('aria-label', playStopButton.title);
        playStopButton.innerHTML = isActive 
          ? '<i class="fa-solid fa-stop" aria-hidden="true"></i>'
          : '<i class="fa-solid fa-play" aria-hidden="true"></i>';
        playStopButton.dataset.active = isActive;
        playStopButton.addEventListener('click', (event) => {
          event.stopPropagation();
          const currentlyActive = activeKafkaHosts.has(host);
          if (currentlyActive) {
            activeKafkaHosts.delete(host);
            console.log(`Stopped sending for host: ${host}`);
            playStopButton.innerHTML = '<i class="fa-solid fa-play" aria-hidden="true"></i>';
            playStopButton.title = 'Start sending to Kafka';
            playStopButton.setAttribute('aria-label', playStopButton.title);
            playStopButton.dataset.active = 'false';
          } else {
            activeKafkaHosts.add(host);
            console.log(`Started sending for host: ${host}`);
            playStopButton.innerHTML = '<i class="fa-solid fa-stop" aria-hidden="true"></i>';
            playStopButton.title = 'Stop sending to Kafka';
            playStopButton.setAttribute('aria-label', playStopButton.title);
            playStopButton.dataset.active = 'true';
          }
          
          // Save to storage
          saveActiveKafkaHosts();
          
          // Send updated active hosts to background
          chrome.runtime.sendMessage({
            action: 'updateActiveKafkaHosts',
            hosts: Array.from(activeKafkaHosts)
          }, (response) => {
            console.log('Background response:', response);
            if (chrome.runtime.lastError) {
              console.error('Runtime message error:', chrome.runtime.lastError);
            }
          });
        });

        const postmanButton = document.createElement('button');
        postmanButton.type = 'button';
        postmanButton.className = 'host-export';
        postmanButton.title = 'Export Postman for this host';
        postmanButton.setAttribute('aria-label', 'Export Postman for this host');
        postmanButton.innerHTML = '<img src="./postman-icon.webp" alt="Postman">';
        postmanButton.addEventListener('click', (event) => {
          event.stopPropagation();
          exportHostPostman(host, requests);
        });

        const swaggerButton = document.createElement('button');
        swaggerButton.type = 'button';
        swaggerButton.className = 'host-export';
        swaggerButton.title = 'Export Swagger for this host';
        swaggerButton.setAttribute('aria-label', 'Export Swagger for this host');
        swaggerButton.innerHTML = '<img src="./swagger-api-icon.webp" alt="Swagger">';
        swaggerButton.addEventListener('click', (event) => {
          event.stopPropagation();
          exportHostSwagger(host, requests);
        });

        const hostCount = document.createElement('span');
        hostCount.className = 'host-count';
        hostCount.textContent = count;

        hostActions.appendChild(playStopButton);
        hostActions.appendChild(postmanButton);
        hostActions.appendChild(swaggerButton);
        hostActions.appendChild(hostCount);

        hostItem.appendChild(hostLeft);
        hostItem.appendChild(hostActions);

        const hostDelete = document.createElement('button');
        hostDelete.type = 'button';
        hostDelete.className = 'host-delete';
        hostDelete.title = 'Remove this host';
        hostDelete.setAttribute('aria-label', 'Remove this host');
        hostDelete.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
        hostDelete.addEventListener('click', (event) => {
          event.stopPropagation();
          sendMessageSafe({ action: "deleteHost", host }, (res) => {
            if (res && res.success) {
              showToast('Host removed');
              displayRequests();
            } else {
              showToast('Failed to remove host');
            }
          });
        });

        hostItem.appendChild(hostDelete);

        hostItem.addEventListener('click', () => {
          if (!isFavorite) {
            showToast('Only favorites are tracked');
            return;
          }
          selectedHost = host;
          displayRequests();
        });

        hostItem.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            if (!isFavorite) {
              showToast('Only favorites are tracked');
              return;
            }
            selectedHost = host;
            displayRequests();
          }
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c') {
            event.preventDefault();
            copyHostToClipboard(host);
          }
        });

        hostList.appendChild(hostItem);
      });
  }

  function renderApiList(requests) {
    apiList.innerHTML = '';

    const normalizedSearch = endpointSearchTerm.trim().toLowerCase();
    const filtered = requests
      .map((req, index) => ({ req, index }))
      .filter((item) => getRequestHost(item.req) === selectedHost)
      .filter((item) => {
        if (!normalizedSearch) {
          return true;
        }
        let urlObj;
        try {
          urlObj = new URL(item.req.url);
        } catch (error) {
          urlObj = { pathname: item.req.url };
        }
        const path = (urlObj.pathname || '').toLowerCase();
        const fullUrl = (item.req.url || '').toLowerCase();
        const method = (item.req.method || '').toLowerCase();
        return path.includes(normalizedSearch)
          || fullUrl.includes(normalizedSearch)
          || method.includes(normalizedSearch);
      });

    if (filtered.length === 0) {
      if (endpointSearchTerm.trim()) {
        apiList.innerHTML = '<div class="empty-state">No endpoints match your search.</div>';
      } else {
        apiList.innerHTML = '<div class="empty-state">No requests for this host yet.</div>';
      }
      return;
    }

    filtered.forEach((item) => {
      const requestItem = buildRequestItem(item.req, item.index);
      apiList.appendChild(requestItem);
    });
  }

  function displayRequests() {
    sendMessageSafe({ action: "getHostData" }, (response) => {
      const requests = response && response.requests ? response.requests : [];
      const hosts = response && response.hosts ? response.hosts : [];
      const favorites = new Set(response && response.favorites ? response.favorites : []);

      updateStats(requests, favorites);

      if (selectedHost && !favorites.has(selectedHost)) {
        selectedHost = null;
      }

      if (selectedHost) {
        showApiView(selectedHost);
        renderApiList(requests);
      } else {
        showHostView();
        renderHostList(requests, hosts, favorites);
      }
    });
  }

  function createSwaggerJson(requests) {
    const paths = {};
    const tagSet = new Set();

    requests.forEach(req => {
      let urlObj;
      try {
        urlObj = new URL(req.url);
      } catch (error) {
        urlObj = { pathname: req.url };
      }
      const path = urlObj.pathname || '/';
      const method = req.method.toLowerCase();
      const hostTag = getRequestHost(req);
      tagSet.add(hostTag);

      if (!paths[path]) {
        paths[path] = {};
      }

      paths[path][method] = {
        tags: [hostTag],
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
      tags: Array.from(tagSet).map((tagName) => ({ name: tagName })),
      servers: buildSwaggerServers(requests),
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

  function buildSwaggerServers(requests) {
    const hostMap = new Map();

    requests.forEach((req) => {
      try {
        const urlObj = new URL(req.url);
        if (!urlObj.host) {
          return;
        }

        if (!hostMap.has(urlObj.host)) {
          hostMap.set(urlObj.host, { protocols: new Set(), paths: [] });
        }

        const entry = hostMap.get(urlObj.host);
        entry.protocols.add(urlObj.protocol.replace(':', ''));
        entry.paths.push(urlObj.pathname || '/');
      } catch (error) {
        return;
      }
    });

    if (hostMap.size === 0) {
      return [{ url: "/", description: "Base URL" }];
    }

    const servers = [];
    hostMap.forEach((entry, host) => {
      const protocol = entry.protocols.has('https')
        ? 'https'
        : (entry.protocols.values().next().value || 'https');
      const url = `${protocol}://${host}`;
      servers.push({ url, description: host });
    });

    return servers;
  }


  function createPostmanCollection(requests) {
    const hostMap = new Map();
    requests.forEach((req) => {
      const host = getRequestHost(req);
      if (!hostMap.has(host)) {
        hostMap.set(host, []);
      }
      hostMap.get(host).push(req);
    });

    const collection = {
      info: {
        _postman_id: generateGuid(),
        name: "APIFORT Captured Network Requests",
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json"
      },
      item: Array.from(hostMap.entries()).map(([host, hostRequests]) => ({
        name: host,
        item: hostRequests.map(req => {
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
      }))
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
    sendMessageSafe({ action: "getRequests" }, (response) => {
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
        showToast('Swagger export started');
      } else {
        alert('No requests to export!');
      }
    });
  });

  exportButton.addEventListener('click', () => {
    sendMessageSafe({ action: "getRequests" }, (response) => {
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
        showToast('Postman export started');
      } else {
        alert('No requests to export!');
      }
    });
  });

  backToHosts.addEventListener('click', () => {
    selectedHost = null;
    displayRequests();
  });

  if (favoriteFilter) {
    favoriteFilter.addEventListener('click', () => {
      showFavoritesOnly = !showFavoritesOnly;
      favoriteFilter.classList.toggle('is-active', showFavoritesOnly);
      favoriteFilter.setAttribute('aria-pressed', showFavoritesOnly ? 'true' : 'false');
      displayRequests();
    });
  }

  if (hostSearch) {
    hostSearch.addEventListener('input', () => {
      hostSearchTerm = hostSearch.value || '';
      displayRequests();
    });
  }

  if (endpointSearch) {
    endpointSearch.addEventListener('input', () => {
      endpointSearchTerm = endpointSearch.value || '';
      displayRequests();
    });
  }

  clearButton.addEventListener('click', () => {
    if (confirm('Are you sure you want to clear all captured requests?')) {
      sendMessageSafe({ action: "clearRequests" }, (response) => {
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
  loadActiveKafkaHosts();
  displayRequests();
});
