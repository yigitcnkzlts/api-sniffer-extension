// function generatePostmanCollection(requests) {
//   return {
//     info: {
//       name: "Captured Requests",
//       schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
//     },
//     item: requests.map((req) => {
//       const urlObj = new URL(req.url);
//       const baseUrl = urlObj.origin; // includes protocol (https://...)
//       const endpoint = urlObj.pathname + urlObj.search;

//       const cleanedHeaders = (req.headers || [])
//         .filter(h => !h.name.startsWith(':') &&
//           h.name.toLowerCase() !== "accept-encoding")
//         .map(h => ({ key: h.name, value: h.value }));

//       // Default Authorization ekle (eğer yoksa)
//       const hasAuth = cleanedHeaders.some(h => h.key.toLowerCase() === 'authorization');
//       if (!hasAuth) {
//         cleanedHeaders.push({ key: 'Authorization', value: 'Bearer <token>' });
//       }

//       return {
//         name: `${req.method} ${endpoint}`,
//         request: {
//           method: req.method,
//           header: cleanedHeaders,
//           url: {
//             raw: req.url,
//             protocol: urlObj.protocol.replace(':', ''),
//             host: urlObj.hostname.split('.'),
//             port: urlObj.port || undefined,
//             path: endpoint.split('/').filter(Boolean)
//           },
//           body: req.body
//             ? {
//               mode: "raw",
//               raw: req.body
//             }
//             : undefined
//         }
//       };
//     })
//   };
// }

function generatePostmanCollection(requests) {
  const collection = {
    info: {
      name: "Captured Requests",
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item: [],
  };

  const ignoredPrefixes = [
    "/assets", "/static", "/images", "/fonts",
    "/favicon", "/js", "/css", "/_next"
  ];

  requests.forEach((req) => {
    try {
      const urlObj = new URL(req.url);
      const pathname = urlObj.pathname;

      // Asset isteklerini dışla
      if (ignoredPrefixes.some(prefix => pathname.startsWith(prefix))) return;

      const cleanedHeaders = (req.headers || [])
        .filter(h =>
          !h.name.startsWith(":") &&
          h.name.toLowerCase() !== "accept-encoding"
        )
        .map(h => ({ key: h.name, value: h.value }));

      // Authorization ekle (yoksa)
      const hasAuth = cleanedHeaders.some(h => h.key.toLowerCase() === 'authorization');
      if (!hasAuth) {
        cleanedHeaders.push({ key: 'Authorization', value: 'Bearer <token>' });
      }

      collection.item.push({
        name: `${req.method} ${pathname}`,
        request: {
          method: req.method,
          header: cleanedHeaders,
          url: {
            raw: req.url,
            protocol: urlObj.protocol.replace(':', ''),
            host: urlObj.hostname.split('.'),
            port: urlObj.port || undefined,
            path: pathname.split('/').filter(Boolean),
            query: Array.from(urlObj.searchParams).map(([key, value]) => ({
              key,
              value
            }))
          },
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
