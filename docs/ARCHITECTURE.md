# Architecture

## Boundaries

- `AuthController` handles account/session flows; `RegisterRequest` and `LoginRequest` validate their payloads.
- `LocationController` handles API transport and map viewport queries; `LocationPositionRequest` validates GPS fields.
- `LocationSharingService` owns atomic enable, update, disable, heartbeat, and expiry transitions.
- `LiveLocationUpdated` and `LiveLocationRemoved` publish minimal public events after successful database mutations.
- React owns browser permissions and rendering only. The backend decides whether sharing is enabled and which markers are current.

## Data

`users` stores a UUID used on the public map, name/email, password hash, role, sharing preference, and monotonic location revision. `live_locations` has a unique foreign key to one user and stores only current coordinates, accuracy, observed time, heartbeat time, and sequence. Deleting a user cascades to its current location. No location trail is retained.

## Lifecycle

1. A viewer opens the map; the public API returns unexpired live markers in the current viewport. Viewing does not request GPS.
2. A signed-in account selects the share switch. Before the first activation for that account, the UI explains that coordinates are public worldwide.
3. The browser requests GPS. Only after a position is obtained does it call `location/enable`.
4. A transaction locks the account, turns sharing on, increments the sequence, and stores the latest current position. Only then is the update event broadcast and the UI shown as `LIVE`.
5. A browser location watch publishes newer coordinates. A 25-second heartbeat keeps a stationary browser present. The server validates every request and rejects updates after OFF.
6. OFF stops local GPS watches and pending requests, then calls the server. The server locks the account, turns sharing off, deletes its location, increments the sequence, and publishes removal. Other clients discard older events by sequence.
7. A scheduler disables and removes entries whose heartbeat exceeds `LOCATION_TTL_SECONDS` (default 120). A closed tab therefore cannot keep a marker alive.
8. Reconnecting map clients refetch the current viewport from the API. Overlapping viewport responses and older socket events are ignored where their generation/revision is stale.

## Security and Privacy

Sessions use Sanctum's first-party SPA model with CSRF cookies and `auth:sanctum`. CORS, stateful domains, and secure cookies must be configured for deployment. Publishing endpoints never accept the identity from the client. Public map routes and public Reverb events deliberately reveal current coordinates only for accounts that opted in. Production must use HTTPS and a narrowly configured set of frontend origins.

The browser cannot prove that a coordinate originated from a physical GPS sensor; authenticated users can still manipulate their own client payload. The system prevents publishing for another account and validates coordinate/time ranges, but does not claim cryptographic GPS attestation.
