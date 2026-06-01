# Authentication

This backend uses two distinct protection mechanisms:

1. JWT Bearer Authentication (AuthGuard)
2. API Key Guard (guard/key/timestamps headers)

Some endpoints are public and require neither.

## 1. JWT Bearer Authentication
Used by most CRUD modules (`/auth` logout, `/users`, `/profiles`, `/surveys`, `/characters`, `/devices`, `/sessions`, `/feedbacks`, `/reports`).

### Required Header
- `Authorization: Bearer <access_token>`

### Behavior
- Missing or invalid `Authorization` header returns `401` with message `INVALID_TOKEN`.
- Expired access token returns `401` with message `TOKEN_EXPIRED`.

### Example
```
Authorization: Bearer eyJhbGciOi...
```

## 2. API Key Guard (Learning/History/Roleplay)
Used by `learning`, `progress`, `progress-learning-history`, `roleplay-livekit`, `report-roleplay`, `seed-roleplay-livekit` endpoints.

### Required Headers
- `key`: Signed access key
- `timestamps`: Signed timestamp (numeric, milliseconds)
- `guard`: Optional. If set to `admin`, key validation is bypassed.

### Behavior
- Missing `key` or `timestamps` returns `401` with message `Missing authorization headers`.
- If timestamps are expired, returns `403` with message `Time stamps over`.
- If key is invalid, returns `403` with message `Key is invalid`.

### Example
```
key: <signed_key>
timestamps: 1712750000000
guard: admin   // optional
```

## Public Endpoints
Public endpoints do not require any auth headers. Current public endpoints include:
- `POST /auth/login/device`
- `POST /auth/login/social`
- `POST /auth/refresh`
- `POST /users`
- `GET /characters`
- `GET /characters/:id`
- `CLAP` endpoints (no guard)

## Swagger UI Access
Swagger UI is protected by HTTP Basic Auth at `/api` and `/api-json`.
- Username: `admin`
- Password: `APP_SWAGGER_PASSWORD` (configured via `appConfig.passSwagger`)
