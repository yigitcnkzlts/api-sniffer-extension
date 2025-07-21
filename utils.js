function generatePostmanCollection(requests) {
  const collection = {
    info: {
      name: "Captured Requests",
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: [],
  };

  const seen = new Set();

  requests.forEach((req) => {
    try {
      const urlObj = new URL(req.url);
      const pathname = urlObj.pathname;
      const url = req.url;

      // Assets veya dosya uzantılarına göre filtreleme
      const isIgnored =
        url.includes("/assets/") ||
        url.endsWith(".js") ||
        url.endsWith(".css") ||
        url.endsWith(".svg") ||
        url.endsWith(".ico") ||
        url.endsWith(".html");

      if (isIgnored) return;

      const dedupKey = `${req.method}_${urlObj.origin}${pathname}`;
      if (seen.has(dedupKey)) return;
      seen.add(dedupKey);

      const cleanedHeaders = (req.headers || [])
        .filter(h =>
          !h.name.startsWith(":") &&
          h.name.toLowerCase() !== "accept-encoding"
        )
        .map(h => ({ key: h.name, value: h.value }));

      const hasAuth = cleanedHeaders.some(h => h.key.toLowerCase() === 'authorization');
      if (!hasAuth) {
        cleanedHeaders.push({ key: 'Authorization', value: 'Bearer <token>' });
      }

      const hasContentType = cleanedHeaders.some(h => h.key.toLowerCase() === 'content-type');
      if (req.body && !hasContentType) {
        cleanedHeaders.push({ key: 'Content-Type', value: 'application/json' });
      }

      const queryParams = Array.from(urlObj.searchParams).map(([key, value]) => ({
        key,
        value
      }));

      const urlSection = {
        raw: req.url,
        protocol: urlObj.protocol.replace(':', ''),
        host: urlObj.hostname.split('.'),
        path: pathname.split('/').filter(Boolean),
      };

      if (urlObj.port) urlSection.port = urlObj.port;
      if (queryParams.length > 0) urlSection.query = queryParams;

      collection.item.push({
        name: `${req.method} ${pathname}`,
        request: {
          method: req.method,
          header: cleanedHeaders,
          url: urlSection,
          ...(req.body
            ? {
                body: {
                  mode: "raw",
                  raw: req.body
                }
              }
            : {})
        }
      });
    } catch (e) {
      console.warn("Skipping malformed request:", req.url);
    }
  });

  return collection;
}
