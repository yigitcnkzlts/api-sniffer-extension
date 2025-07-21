const requests = [];

function isDuplicateRequest(newReq) {
  return requests.some(
    (req) =>
      req.method === newReq.method &&
      req.url === newReq.url &&
      req.body === newReq.body
  );
}

chrome.devtools.network.onRequestFinished.addListener((req) => {
  if (!req || !req.request || !req.request.method) return;

  // 🔒 Sadece XHR ve fetch isteklerini al
  if (req._resourceType !== 'xhr') return;

  const method = req.request.method;
  const url = req.request.url;
  if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) return;

  const body = req.request.postData ? req.request.postData.text : undefined;
  const headers = req.request.headers || [];

  const entry = { method, url, body, headers };

  // ❗ Aynı method + url + body varsa tekrar ekleme
  if (isDuplicateRequest(entry)) return;

  requests.push(entry);

  const li = document.createElement("li");
  li.textContent = method + " " + url;
  document.getElementById("request-list").appendChild(li);
});

// Export to Postman

document.getElementById("export").addEventListener("click", () => {
  const json = generatePostmanCollection(requests);
  const blob = new Blob([JSON.stringify(json, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "captured_requests.postman_collection.json";
  a.click();
});