# API Sniffer DevTools Extension

A Chrome Manifest V3 extension for discovering and inspecting API traffic from the active browser tab. It captures fetch/XHR request data, presents it through a side-panel interface, and supports exporting captured API information as a Postman collection.

## Features

- Captures API request/response traffic from the browser
- Tracks request URL, method, headers, query parameters, body, response status, and response headers
- Filters common static assets and analytics traffic
- Stores host preferences and captured state with Chrome local storage
- Uses a Chrome side panel for the extension interface
- Supports Postman collection-oriented API export workflows
- Includes an experimental Kafka message preparation flow for captured requests

> Kafka payload preparation is currently implemented for debugging/integration work. The backend send block is intentionally disabled in the current branch.

## Tech

- JavaScript
- Chrome Extensions API / Manifest V3
- Chrome `webRequest`, `storage`, `downloads`, and `sidePanel` APIs
- Tailwind CSS
- Font Awesome

## Local Setup

1. Clone the repository.
2. Install dependencies:

```bash
npm install
```

3. Build the CSS:

```bash
npm run build:css
```

4. Open Chrome and go to `chrome://extensions`.
5. Enable **Developer mode**.
6. Choose **Load unpacked** and select the project directory.

For CSS development, you can run:

```bash
npm run watch:css
```

## Project Structure

- `manifest.json` — Chrome extension configuration and permissions
- `background.js` — request capture, filtering, state handling, and Kafka payload preparation
- `popup.html` — side-panel UI
- `popup.css` / `output.css` — extension styling

## Current Focus

The current branch focuses on preparing captured HTTP request/response data for a Kafka-backed integration flow while keeping the browser extension usable for API discovery and debugging.
