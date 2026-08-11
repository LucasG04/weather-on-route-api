# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
# Development (Bun with hot reload)
bun run dev

# Type-check without running
bun run typecheck

# Run (production-style, no watch)
bun run start
```

No test runner is configured — verify behavior manually or via the running server.

## Architecture

This is a **secure Express.js proxy API** (TypeScript) that fetches weather forecasts along driving routes. It has no database; all state is in-memory.

### Request Flow

1. Client calls `POST /api/auth/session` → receives a signed JWT (1h TTL, bound to IP + User-Agent)
2. Client signs each request with HMAC-SHA256 using `API_SECRET` and passes the JWT in `Authorization: Bearer`
3. `POST /api/proxy/:service` validates the JWT, verifies the HMAC signature, then proxies to external APIs:
   - `weather` → WeatherAPI.com (hourly forecasts by coordinates)
   - `direction` → Mapbox Directions API (driving routes with alternatives)
   - `search` → Mapbox Geocoding (place search)
   - `geo` → self-hosted ipinfo.tw (best-effort IP → country center lookup; always 200, `{}` on any failure)

### Key Files

- `src/index.ts` — Express app setup: all middleware, auth endpoint, and the proxy endpoint with JWT/HMAC validation
- `src/api.ts` — Thin wrappers around the external service calls (weather, directions, geocoding, geo)
- `src/shared/extract-waypoints.ts` — Core business logic: decodes Mapbox polyline geometry, samples waypoints every 15 minutes of travel time, and attaches weather forecasts to each waypoint
- `src/shared/types.ts` — Shared TypeScript interfaces
- `src/shared/formatters.ts` — Response formatting utilities

### Security Layer (src/index.ts)

- Helmet.js + CORS with origin whitelist (`ALLOWED_ORIGINS` env var)
- Rate limiting via `rate-limiter-flexible`: 100 req/min globally, 5 req/min on auth
- JWT fingerprinting: tokens are bound to IP + User-Agent hash; reuse on different clients is rejected
- HMAC-SHA256 request signatures: client signs `timestamp + path + body` with `API_SECRET`
- Honeypot endpoints that block IPs on access
- In-memory token store with 15-minute cleanup interval for expired tokens

### Environment Variables

```
PORT              # Server port (default 3000)
STAGE             # Environment name
ALLOWED_ORIGINS   # Comma-separated list of allowed CORS origins
JWT_SECRET        # Secret for signing session JWTs
API_SECRET        # Shared secret for HMAC request signing
MAPBOX_API_KEY    # Mapbox API key (directions + geocoding)
WEATHER_API_KEY   # WeatherAPI.com key
IPINFO_TW_URL     # Base URL of self-hosted ipinfo.tw instance; unset skips the geo lookup
```

### Docker & CI

Multi-platform Docker image (amd64 + arm64) published to `ghcr.io` on push to `main` via `.github/workflows/docker-build-push.yml`.
