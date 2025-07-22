const requests = [];

function isDuplicateRequest(newReq) {
  return requests.some((req) =>
    req.method === newReq.method &&
    req.url === newReq.url &&
    (req.body || "") === (newReq.body || "")
  );
}

function shouldIgnoreUrl(url) {
  return (
    url.includes("/assets/") ||
    url.endsWith(".js") ||
    url.endsWith(".css") ||
    url.endsWith(".svg") ||
    url.endsWith(".ico") ||
    url.endsWith(".html")
  );
}

chrome.devtools.network.onRequestFinished.addListener((req) => {
  if (!req || !req.request || !req.request.method) return;

  // 🔒 Sadece XHR ve fetch isteklerini al
  if (req._resourceType !== "xhr") return;

  const method = req.request.method;
  const url = req.request.url;
  if (!["GET", "POST", "PUT", "DELETE", "PATCH"].includes(method)) return;

  if (shouldIgnoreUrl(url)) return;

  const body = req.request.postData ? req.request.postData.text : undefined;
  const headers = req.request.headers || [];

  const entry = { method, url, body, headers };

  if (isDuplicateRequest(entry)) return;

  requests.push(entry);

  // const li = document.createElement("li");
  // li.textContent = `${method} ${url}`;
  // document.getElementById("request-list").appendChild(li);

  const urlObj = new URL(url);
  const queryParams = Array.from(urlObj.searchParams.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join("&");

  const tbody = document.getElementById("request-table-body");

  const tr = document.createElement("tr");
  const tdMethod = document.createElement("td");
  const tdUrl = document.createElement("td");
  const tdQuery = document.createElement("td");
  const tdHeaders = document.createElement("td");

  tdMethod.textContent = method;
  tdUrl.textContent = urlObj.origin + urlObj.pathname;
  tdQuery.textContent = queryParams || "-";

  // Toggle link
  const toggleLink = document.createElement("span");
  toggleLink.textContent = "View Headers";
  toggleLink.className = "accordion-toggle";
  toggleLink.addEventListener("click", () => {
    hiddenRow.style.display = hiddenRow.style.display === "none" ? "table-row" : "none";
  });
  tdHeaders.appendChild(toggleLink);

  tr.appendChild(tdMethod);
  tr.appendChild(tdUrl);
  tr.appendChild(tdQuery);
  tr.appendChild(tdHeaders);

  // Hidden row for headers
  const hiddenRow = document.createElement("tr");
  hiddenRow.className = "accordion-content";
  hiddenRow.style.display = "none";

  const hiddenTd = document.createElement("td");
  hiddenTd.colSpan = 4;
  hiddenTd.innerHTML = headers.map(h => `<div><strong>${h.name}:</strong> ${h.value}</div>`).join("");
  hiddenRow.appendChild(hiddenTd);

  tbody.appendChild(tr);
  tbody.appendChild(hiddenRow);
});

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
