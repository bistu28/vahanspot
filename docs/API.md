# API

Base URL: `https://<api-host>/api`. Product endpoints use `/v1`. JSON requests use `Accept: application/json`; validation failures return `422` with Laravel's `message` and `errors` fields.

## Session Authentication

The frontend uses first-party Sanctum cookie sessions, not bearer tokens. Before a state-changing request, fetch `/sanctum/csrf-cookie`, send the `X-XSRF-TOKEN` cookie value as the `X-XSRF-TOKEN` header, and include credentials. Requests from the configured SPA origin are stateful. Never expose session or CSRF cookies through the public map.

- `POST /api/v1/auth/register`: accepts `name`, `email`, `password`, `password_confirmation`, and `role` (`user` or `driver`). Returns `201` and a minimal private account object.
- `POST /api/v1/auth/login`: accepts `email` and `password`; regenerates the session.
- `GET /api/v1/auth/me`: requires authentication; returns account identity and authoritative `sharing_enabled` state.
- `POST /api/v1/auth/logout`: requires authentication; disables sharing, removes the current location, invalidates the session, and rotates the CSRF token.
- `GET /api/health`: minimal health response.

## Location Lifecycle

All publishing routes require `auth:sanctum` and are rate-limited. The server derives the account from the authenticated session; `user_id` and `account_id` payload fields are prohibited.

A GPS update contains:

```json
{
  "latitude": 47.6,
  "longitude": -122.3,
  "accuracy": 12.5,
  "speed": 8.4,
  "bearing": 270,
  "altitude": 36.2,
  "device_info": "VahanSpot Android",
  "tracking_session_id": "7a47f4d8-e444-4d57-880c-8369e5e7f504",
  "observed_at": "2026-10-28T10:00:00.000Z"
}
```

- `POST /api/v1/location/enable`: validates an actual client position, atomically enables sharing, writes the current row, and broadcasts only after persistence. Returns `sharing_enabled: true` after backend confirmation.
- `POST /api/v1/location/update`: accepts a newer validated position only while sharing is enabled. Out-of-order observations do not replace newer coordinates. The optional `tracking_session_id` is diagnostic metadata; identity always comes from the authenticated session.
- `POST /api/v1/location/heartbeat`: refreshes server presence for a sharing account with a current position.
- `POST /api/v1/location/disable`: immediately turns sharing off, deletes the current row, advances its sequence, and broadcasts removal.
- `GET /api/v1/locations/live`: public. Returns only current, enabled, unexpired markers. Optional query bounds are `west`, `east`, `south`, and `north`; provide all four together. West greater than east handles antimeridian-crossing bounds. Without bounds, the whole world is returned.

A public marker contains only `id` (opaque UUID), `role`, `latitude`, `longitude`, `observed_at`, and `sequence`. It never contains name, email, phone, credentials, or route history.

## Realtime

Reverb broadcasts on the public `live-map` channel, which is intentionally readable without authentication. Events are named `live.location.updated` and `live.location.removed`. The removal event contains only `id` and `sequence`. Event classes use `ShouldBroadcastNow`; the state is committed before the event is sent. If the socket is unavailable, the REST state remains authoritative and clients refresh the API on reconnect.

Location and auth endpoints are rate-limited. Laravel validation errors use `422`; unauthenticated requests use `401`; an update while sharing is OFF returns `409`.

Location enable/update responses include `received_at` so native clients can distinguish GPS measurement time (`observed_at`) from server receipt time. Altitude and tracking session metadata are stored for diagnostics and are not included in public live marker payloads.
