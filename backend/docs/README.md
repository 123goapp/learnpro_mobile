# Backend API Documentation

This folder contains API documentation generated from the current source code.

## Files
- `docs/api-overview.md`
- `docs/authentication.md`
- `docs/error-handling.md`
- `docs/integration-flow.md`
- `docs/auth-api.md`
- `docs/user-api.md`
- `docs/profile-api.md`
- `docs/survey-api.md`
- `docs/character-api.md`
- `docs/device-api.md`
- `docs/session-api.md`
- `docs/feedback-api.md`
- `docs/report-api.md`
- `docs/learning-api.md`
- `docs/history-api.md`
- `docs/roleplay-livekit-api.md`
- `docs/clap-api.md`
- `docs/payment-api.md`
- `docs/evaluation-api.md`

## Base URL
The server applies a global prefix from `API_PREFIX`. If `API_PREFIX` is empty, routes are served at the root. Otherwise, prefix all routes with `/${API_PREFIX}`.

Example:
- If `API_PREFIX=api`, then `GET /users` becomes `GET /api/users`.

## Response Formats
There are two response formats in this codebase:

1. Standard API wrapper used by most CRUD modules:
```json
{
  "success": true,
  "message": "...",
  "data": {}
}
```

2. Response schema used by Learning/History/Roleplay/Clap modules:
```json
{
  "message": "Success",
  "code": 200,
  "data": {}
}
```

See `docs/api-overview.md` and each module file for exact examples.
