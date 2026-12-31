# VahanSpot Frontend

React, TypeScript, Vite, Leaflet with OpenStreetMap, and Laravel Echo for the VahanSpot map.

## Setup

1. Copy `.env.example` to `.env.local`.
2. Leave `VITE_API_BASE_URL` empty for the built-in Vite proxy. This keeps authentication and cookies on one public origin. Set it only when using a separately hosted API.
3. Set `VITE_REVERB_APP_KEY`, host, port, and scheme to the public Reverb application key and the browser-reachable WebSocket endpoint. The app secret must never be placed here.
4. Run `npm install` and `npm run dev`.

The map uses the public `live-map` channel and refetches viewport data after socket reconnects. Browser location access begins only after the viewer signs in, accepts the public-sharing notice, and grants GPS permission.

Run the marker ordering tests with `npm test`; run a production compile with `npm run build`.

## ngrok live-device testing

1. Start Laravel on port 8000 and this frontend on port 5173.
2. Run only one tunnel: `ngrok http 5173`.
3. Open the HTTPS ngrok URL on every device. The Vite server proxies `/api` and `/sanctum` to Laravel, so authentication cookies stay on the same public origin.
4. Do not expose port 8000 separately and do not set `VITE_API_BASE_URL` to `http://localhost:8000` for remote devices.