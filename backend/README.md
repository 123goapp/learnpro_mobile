# Backend Project
## Requirements

- [Docker = 20.10.21](https://docs.docker.com/install)
- [Docker-compose = 1.29.0](https://docs.docker.com/compose/install)

## Setup

- Copy file `.env.example` to `.env`,
- Modify `.env` config file (optional). If you modify the `mysql` configurations in `.env` file, remember to modify the configurations in `docker-compose.yml` file too.

- Install or run Docker for the Development Environment

```BASH
# Start
docker-compose up -d

# Stop
docker-compose stop
```

## API Notes (App Integration)
- `POST /characters/{id}/select` auto-assigns free characters (price = 0) and returns the same payload shape as `GET /users/{id}/selected-character`.
- `POST /characters/{id}/purchase` returns the selected-character payload; if the user has no selection yet, the purchased character becomes the selection.
- `GET /users/{id}/selected-character` returns `{ selectedCharacter, nativeLanguage }`.
- `GET /users/{id}/survey` returns combined `{ profile, survey }` for the app flow.
- `PATCH /surveys/{id}` accepts combined survey + profile fields and returns `{ profile, survey }`.
- Legacy profile/survey endpoints remain for backward compatibility.

## Redis Cache Architecture

This backend uses a centralized Redis cache layer to reduce CPU spikes and DB load under high CCU.

Core components:
- `src/common/cache/cache.service.ts` (cache-aside + `rememberWithLock`)
- `src/common/cache/cache-key.registry.ts` (deterministic cache keys)
- `src/common/cache/cache-ttl.registry.ts` (code-defined TTLs)
- `src/common/cache/cache-invalidation.service.ts` (domain invalidation)
- `src/common/cache/cache-lock.service.ts` (anti-stampede lock)

Rules:
- All cacheable GET APIs must use the cache-aside pattern.
- No raw cache keys or magic TTLs in services.
- Every mutation must invalidate all affected caches.
- Resume/progress endpoints use short TTLs to avoid stale data.
