# Auth API

Base path: `/auth`

## Endpoint: Login By Device
Method: `POST`

Path: `/auth/login/device`

Purpose: Login or register using a device identifier.

Auth: Public

Required Headers: none

Path Params: none

Query Params: none

Request Body
- `deviceId` (string, required, max 255)
- `deviceCategory` (enum `DeviceCategory`, required)
- `pushToken` (string, optional)
- `deviceInfo` (object, optional)

Validation Rules
- `deviceId` must be a string <= 255.
- `deviceCategory` must be a valid enum value.

Business Logic Flow
- Finds or creates a user from `deviceId`.
- Ensures a device record exists and links to user.
- Evicts prior session for `userId + deviceCategory` (clears Redis, silent logout if pushToken exists).
- Issues access and refresh tokens.

Success Response Example
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "...",
    "refreshToken": "...",
    "userId": "...",
    "isNew": false
  }
}
```

Error Response Example
```json
{
  "statusCode": 400,
  "message": "User not found",
  "error": "Bad Request"
}
```

Notes For App
- Use `deviceCategory` to separate sessions per device type.

Example Request
```http
POST /auth/login/device
Content-Type: application/json

{
  "deviceId": "550e8400-e29b-41d4-a716-446655440000",
  "deviceCategory": "MOBILE",
  "pushToken": "fcm_push_token",
  "deviceInfo": { "os": "iOS", "version": "17.0" }
}
```

Example Response
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "...",
    "refreshToken": "...",
    "userId": "...",
    "isNew": true
  }
}
```

## Endpoint: Login By Social
Method: `POST`

Path: `/auth/login/social`

Purpose: Login or register using Firebase ID token.

Auth: Public

Required Headers: none

Path Params: none

Query Params: none

Request Body
- `idToken` (string, required)
- `deviceCategory` (enum `DeviceCategory`, required)
- `pushToken` (string, optional)
- `deviceInfo` (object, optional)

Validation Rules
- `idToken` must be a string.
- `deviceCategory` must be a valid enum value.

Business Logic Flow
- Verifies Firebase ID token.
- Creates or updates user based on Firebase UID.
- Evicts prior session for `userId + deviceCategory`.
- Issues access and refresh tokens.

Success Response Example
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "...",
    "refreshToken": "...",
    "userId": "...",
    "isNew": false
  }
}
```

Error Response Example
```json
{
  "statusCode": 401,
  "message": "INVALID_FIREBASE_TOKEN",
  "error": "Unauthorized"
}
```

Notes For App
- The backend only trusts Firebase-verified tokens.

Example Request
```http
POST /auth/login/social
Content-Type: application/json

{
  "idToken": "firebase_id_token",
  "deviceCategory": "MOBILE",
  "pushToken": "fcm_push_token",
  "deviceInfo": { "os": "Android", "version": "14" }
}
```

Example Response
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "accessToken": "...",
    "refreshToken": "...",
    "userId": "...",
    "isNew": false
  }
}
```

## Endpoint: Refresh Token
Method: `POST`

Path: `/auth/refresh`

Purpose: Refresh access token using refresh token.

Auth: Public

Required Headers: none

Path Params: none

Query Params: none

Request Body
- `refreshToken` (string, required)

Validation Rules
- `refreshToken` must be a string.

Business Logic Flow
- Verifies JWT signature and expiration.
- Loads refresh metadata from Redis.
- If token version or family mismatch, clears cache and rejects.
- Issues new access and refresh tokens.

Success Response Example
```json
{
  "success": true,
  "message": "Token refreshed",
  "data": {
    "accessToken": "...",
    "refreshToken": "..."
  }
}
```

Error Response Example
```json
{
  "statusCode": 401,
  "message": "INVALID_TOKEN",
  "error": "Unauthorized"
}
```

Notes For App
- Always replace the stored refresh token with the new one.

Example Request
```http
POST /auth/refresh
Content-Type: application/json

{ "refreshToken": "..." }
```

Example Response
```json
{
  "success": true,
  "message": "Token refreshed",
  "data": {
    "accessToken": "...",
    "refreshToken": "..."
  }
}
```

## Endpoint: Logout
Method: `POST`

Path: `/auth/logout`

Purpose: Logout the current session.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params: none

Query Params: none

Request Body: none

Business Logic Flow
- Extracts `userId`, `sessionId`, `deviceCategory` from JWT.
- Clears session and refresh cache keys.

Success Response Example
```json
{
  "success": true,
  "message": "Logout successful",
  "data": true
}
```

Error Response Example
```json
{
  "statusCode": 401,
  "message": "INVALID_TOKEN",
  "error": "Unauthorized"
}
```

Notes For App
- Access token becomes invalid after logout.

Example Request
```http
POST /auth/logout
Authorization: Bearer <access_token>
```

Example Response
```json
{
  "success": true,
  "message": "Logout successful",
  "data": true
}
```
