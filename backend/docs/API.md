# API Documentation (Full)

Base path is controlled by `API_PREFIX` (commonly `/learn-pro/v1`). All paths below are relative to the base prefix unless explicitly stated.

## Common

Authentication
- Bearer JWT: `Authorization: Bearer <access_token>`
- API Key Guard: `key` and `timestamps` headers (only on endpoints that explicitly require them)
- Public endpoints are explicitly marked as Public

Common Headers
- `Authorization: Bearer <access_token>` for JWT protected endpoints
- `key`, `timestamps` for API Key Guard endpoints
- `guard` (optional)
- `x-native-language` (optional for some learning endpoints)
- `x-timezone` (optional for streak record; defaults to server timezone)

Response Envelopes
- Many REST endpoints return:
```json
{ "success": true, "message": "…", "data": {} }
```
- Some endpoints return:
```json
{ "message": "Success", "code": 200, "data": {} }
```
- Errors follow Nest standard with `statusCode`, `message`, `error`

Pagination
- Most list endpoints accept `page` and `limit`
- Standard meta format:
```json
{ "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } }
```

---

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
# User API

Base path: `/users`

## Endpoint: Create User
Method: `POST`

Path: `/users`

Purpose: Create a user.

Auth: Public

Required Headers: none

Path Params: none

Query Params: none

Request Body
- `email` (string, optional, email)
- `passwordHash` (string, optional, min 8, max 255)
- `lastLoginAt` (ISO date string, optional)

Validation Rules
- `email` must be valid email if provided.
- `passwordHash` length 8-255 if provided.

Business Logic Flow
- Validates email uniqueness if provided.
- Creates the user record.
- Invalidates user aggregate caches.

Success Response Example
```json
{ "success": true, "message": "User created successfully", "data": { "id": "...", "email": "john@example.com" } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Email already exists", "error": "Bad Request" }
```

Notes For App
- This is a public endpoint for initial user creation only.

Example Request
```http
POST /users
Content-Type: application/json

{ "email": "john@example.com" }
```

Example Response
```json
{ "success": true, "message": "User created successfully", "data": { "id": "...", "email": "john@example.com" } }
```

## Endpoint: List Users
Method: `GET`

Path: `/users`

Purpose: Get users with pagination.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `email` (string, optional)

Business Logic Flow
- Builds a paginated query and returns results.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /users?page=1&limit=10
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Current User
Method: `GET`

Path: `/users/me`

Purpose: Get current user profile from JWT.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Business Logic Flow
- Fetches user by JWT subject and includes profile relation.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "profile": {} } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /users/me
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "profile": {} } }
```

## Endpoint: Get User By Id
Method: `GET`

Path: `/users/:id`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Fetches user from cache or DB.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "User not found", "error": "Not Found" }
```

Example Request
```http
GET /users/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Update User
Method: `PATCH`

Path: `/users/:id`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Request Body
- `email` (string, optional)
- `passwordHash` (string, optional)
- `lastLoginAt` (ISO date string, optional)

Business Logic Flow
- Validates email uniqueness if changed.
- Updates user and invalidates cache.

Success Response Example
```json
{ "success": true, "message": "User updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Email already exists", "error": "Bad Request" }
```

Example Request
```http
PATCH /users/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "email": "new@example.com" }
```

Example Response
```json
{ "success": true, "message": "User updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete User
Method: `DELETE`

Path: `/users/:id`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Soft deletes the user and invalidates cache.

Success Response Example
```json
{ "success": true, "message": "User deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "User not found", "error": "Not Found" }
```

Example Request
```http
DELETE /users/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "User deleted successfully", "data": { "id": "..." } }
```

## Endpoint: Get Owned Characters
Method: `GET`

Path: `/users/:id/owned-characters`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Returns ownership records with `character` relation.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": [ { "character": { "id": "..." } } ] }
```

Error Response Example
```json
{ "statusCode": 404, "message": "User not found", "error": "Not Found" }
```

Example Request
```http
GET /users/uuid/owned-characters
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": [ { "character": { "id": "..." } } ] }
```

## Endpoint: Get Selected Character
Method: `GET`

Path: `/users/:id/selected-character`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Loads user, selected character, and profile.
- Returns `{ selectedCharacter, nativeLanguage }`.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "vi" } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Selected character not found", "error": "Not Found" }
```

Example Request
```http
GET /users/uuid/selected-character
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "vi" } }
```

## Endpoint: Get User Profile
Method: `GET`

Path: `/users/:id/profile`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Fetches profile by userId.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "userId": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Profile not found", "error": "Not Found" }
```

Example Request
```http
GET /users/uuid/profile
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "userId": "..." } }
```

## Endpoint: Get User Survey (Combined)
Method: `GET`

Path: `/users/:id/survey`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Fetches both profile and survey by userId.
- Returns `{ profile, survey }`.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "profile": {}, "survey": {} } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Survey not found", "error": "Not Found" }
```

Example Request
```http
GET /users/uuid/survey
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "profile": {}, "survey": {} } }
```

## Endpoint: Get User Feedbacks
Method: `GET`

Path: `/users/:id/feedbacks`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Returns feedback list for the user.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /users/uuid/feedbacks
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```

## Endpoint: Get User Reports
Method: `GET`

Path: `/users/:id/reports`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Returns report list for the user.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /users/uuid/reports
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```

## Endpoint: Get User Sessions
Method: `GET`

Path: `/users/:id/sessions`

Auth: Protected (JWT Bearer)

Path Params
- `id` (UUID)

Business Logic Flow
- Returns sessions for the user.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /users/uuid/sessions
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": [] }
```
# Profile API

Base path: `/profiles`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Profile
Method: `POST`

Path: `/profiles`

Request Body
- `nativeLanguage` (string, required, max 50)
- `age` (string, required, max 20)
- `gender` (enum `Gender`, required)
- `name` (string, required, max 120)
- `level` (enum `Level`, required)
- `userId` (UUID, required)

Business Logic Flow
- Verifies user exists.
- Prevents duplicate profile for user.
- Saves profile and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Profile created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Profile already exists for this user", "error": "Bad Request" }
```

Example Request
```http
POST /profiles
Authorization: Bearer <access_token>
Content-Type: application/json

{ "nativeLanguage": "en", "age": "25", "gender": "MALE", "name": "John", "level": "A1", "userId": "uuid" }
```

Example Response
```json
{ "success": true, "message": "Profile created successfully", "data": { "id": "..." } }
```

## Endpoint: List Profiles
Method: `GET`

Path: `/profiles`

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `nativeLanguage`, `gender`, `level`, `userId`

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /profiles?page=1&limit=10
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Profile By Id
Method: `GET`

Path: `/profiles/:id`

Path Params
- `id` (UUID)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Profile not found", "error": "Not Found" }
```

Example Request
```http
GET /profiles/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Get Profile By User Id
Method: `GET`

Path: `/profiles/user/:userId`

Path Params
- `userId` (UUID)

Success Response Example
```json
{
  "success": true,
  "message": "Fetched successfully",
  "data": {
    "profile": { "userId": "..." },
    "evaluation": {
      "currentLevel": "A1",
      "latestDemoEvaluation": {},
      "latestLearningEvaluation": {},
      "latestSpeakEvaluation": {},
      "latestRoleplayEvaluation": {},
      "overallLessonEvaluation": {}
    }
  }
}
```

Error Response Example
```json
{ "statusCode": 404, "message": "Profile not found", "error": "Not Found" }
```

Example Request
```http
GET /profiles/user/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "userId": "..." } }
```

## Endpoint: Update Profile
Method: `PATCH`

Path: `/profiles/:id`

Request Body
- Any field from create profile, optional.

Business Logic Flow
- Validates user change if `userId` provided.
- Updates profile and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Profile updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Profile not found", "error": "Not Found" }
```

Example Request
```http
PATCH /profiles/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "name": "New Name" }
```

Example Response
```json
{ "success": true, "message": "Profile updated successfully", "data": { "id": "..." } }
```

## Endpoint: Update Profile By User Id
Method: `PATCH`

Path: `/profiles/user/:userId`

Request Body
- Any field from create profile, optional.

Business Logic Flow
- Creates profile if missing.
- Updates and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Profile updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "User not found", "error": "Bad Request" }
```

Example Request
```http
PATCH /profiles/user/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "name": "New Name" }
```

Example Response
```json
{ "success": true, "message": "Profile updated successfully", "data": { "id": "..." } }
```

## Endpoint: Update Profile Preferences
Method: `PATCH`

Path: `/profiles/user/:userId/preferences`

Request Body
- `nativeLanguage` (string, optional)
- `responseLength` (enum `ResponseLength`, optional)
- `feedbackStyle` (enum `FeedbackStyle`, optional)

Business Logic Flow
- Updates user and profile native language if provided.
- Updates selected character ownership preferences if present.
- Invalidates user aggregates.

Success Response Example
```json
{ "success": true, "message": "Preferences updated successfully", "data": { "userId": "...", "nativeLanguage": "en" } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "User not found", "error": "Bad Request" }
```

Example Request
```http
PATCH /profiles/user/uuid/preferences
Authorization: Bearer <access_token>
Content-Type: application/json

{ "nativeLanguage": "en", "responseLength": "MEDIUM" }
```

Example Response
```json
{ "success": true, "message": "Preferences updated successfully", "data": { "userId": "...", "nativeLanguage": "en" } }
```

## Endpoint: Delete Profile
Method: `DELETE`

Path: `/profiles/:id`

Success Response Example
```json
{ "success": true, "message": "Profile deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Profile not found", "error": "Not Found" }
```

Example Request
```http
DELETE /profiles/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Profile deleted successfully", "data": { "id": "..." } }
```
# Device API

Base path: `/devices`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Device
Method: `POST`

Path: `/devices`

Purpose: Create a device record.

Request Body
- `deviceId` (string, required, max 255)
- `deviceCategory` (enum `DeviceCategory`, required)
- `provider` (enum `Provider`, required)

Business Logic Flow
- Creates device and invalidates relevant caches.

Success Response Example
```json
{ "success": true, "message": "Device created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 422, "message": "...", "error": "Unprocessable Entity" }
```

Example Request
```http
POST /devices
Authorization: Bearer <access_token>
Content-Type: application/json

{ "deviceId": "device_12345", "deviceCategory": "MOBILE", "provider": "APPLE" }
```

Example Response
```json
{ "success": true, "message": "Device created successfully", "data": { "id": "..." } }
```

## Endpoint: List Devices
Method: `GET`

Path: `/devices`

Purpose: List devices with pagination and filters.

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `deviceId` (string, optional)
- `deviceCategory` (enum, optional)
- `provider` (enum, optional)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
GET /devices?page=1&limit=10&deviceCategory=MOBILE
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Device By Id
Method: `GET`

Path: `/devices/:id`

Path Params
- `id` (UUID)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Device not found", "error": "Not Found" }
```

Example Request
```http
GET /devices/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Update Device
Method: `PATCH`

Path: `/devices/:id`

Request Body
- Any field from create device, optional.

Success Response Example
```json
{ "success": true, "message": "Device updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Device not found", "error": "Not Found" }
```

Example Request
```http
PATCH /devices/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "provider": "GOOGLE" }
```

Example Response
```json
{ "success": true, "message": "Device updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Device
Method: `DELETE`

Path: `/devices/:id`

Success Response Example
```json
{ "success": true, "message": "Device deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Device not found", "error": "Not Found" }
```

Example Request
```http
DELETE /devices/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Device deleted successfully", "data": { "id": "..." } }
```
# Session API

Base path: `/sessions`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Session
Method: `POST`

Path: `/sessions`

Purpose: Create a session record.

Request Body
- `userId` (UUID, required)
- `deviceId` (UUID, required)
- `refreshTokenHash` (string, required, max 255)
- `isRevoked` (boolean, optional)

Business Logic Flow
- Validates device exists.
- Creates session record.

Success Response Example
```json
{ "success": true, "message": "Session created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Device not found", "error": "Bad Request" }
```

Example Request
```http
POST /sessions
Authorization: Bearer <access_token>
Content-Type: application/json

{ "userId": "uuid", "deviceId": "uuid", "refreshTokenHash": "hash" }
```

Example Response
```json
{ "success": true, "message": "Session created successfully", "data": { "id": "..." } }
```

## Endpoint: List Sessions
Method: `GET`

Path: `/sessions`

Purpose: List sessions with pagination and filters.

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `userId` (UUID, optional)
- `deviceId` (UUID, optional)
- `isRevoked` (boolean, optional)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
GET /sessions?userId=uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Session By Id
Method: `GET`

Path: `/sessions/:id`

Path Params
- `id` (UUID)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Session not found", "error": "Not Found" }
```

Example Request
```http
GET /sessions/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Update Session
Method: `PATCH`

Path: `/sessions/:id`

Request Body
- Any field from create session, optional.

Success Response Example
```json
{ "success": true, "message": "Session updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Session not found", "error": "Not Found" }
```

Example Request
```http
PATCH /sessions/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "isRevoked": true }
```

Example Response
```json
{ "success": true, "message": "Session updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Session
Method: `DELETE`

Path: `/sessions/:id`

Success Response Example
```json
{ "success": true, "message": "Session deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Session not found", "error": "Not Found" }
```

Example Request
```http
DELETE /sessions/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Session deleted successfully", "data": { "id": "..." } }
```
# Character API

Base path: `/characters`

## Endpoint: Create Character
Method: `POST`

Path: `/characters`

Purpose: Create a new character.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Request Body
- `name` (string, required, max 120)
- `personality` (string[], required)
- `speed` (enum `CharacterSpeed`, required)
- `avatar` (string, required, max 500)
- `countryCode` (string, required, max 10)
- `status` (enum `CharacterStatus`, required)
- `price` (number, required, min 0)
- `greetingMessage` (string, required)
- `voiceGreeting` (string, required)
- `videoUrl` (string, required, max 500)
- `voiceIntro` (string, required)
- `introMessage` (string, required)
- `responseLanguage` (enum `ResponseLanguage`, required)
- `responseMode` (enum `ResponseMode`, required)
- `feedbackStyle` (enum `FeedbackStyle`, required)
- `responseLength` (enum `ResponseLength`, required)

Validation Rules
- `price` is numeric with up to 2 decimals, >= 0.

Business Logic Flow
- Creates character and invalidates character list cache.

Success Response Example
```json
{ "success": true, "message": "Character created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 422, "message": "...", "error": "Unprocessable Entity" }
```

Example Request
```http
POST /characters
Authorization: Bearer <access_token>
Content-Type: application/json

{ "name": "Luna", "personality": ["friendly"], "speed": "NORMAL", "avatar": "https://...", "countryCode": "US", "status": "ACTIVE", "price": 0, "greetingMessage": "Hi", "voiceGreeting": "audio://...", "videoUrl": "https://...", "voiceIntro": "audio://...", "introMessage": "...", "responseLanguage": "EN", "responseMode": "TEXT", "feedbackStyle": "SOFT", "responseLength": "MEDIUM" }
```

Example Response
```json
{ "success": true, "message": "Character created successfully", "data": { "id": "..." } }
```

## Endpoint: List Characters
Method: `GET`

Path: `/characters`

Purpose: Get characters with pagination and filters.

Auth: Public

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `name` (string, optional)
- `status` (enum `CharacterStatus`, optional)
- `countryCode` (string, optional)
- `responseLanguage` (enum `ResponseLanguage`, optional)

Business Logic Flow
- Returns paginated list using filters.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
GET /characters?page=1&limit=10&status=ACTIVE
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Character By Id
Method: `GET`

Path: `/characters/:id`

Purpose: Get character details by id.

Auth: Public

Path Params
- `id` (UUID)

Business Logic Flow
- Fetches character from cache or DB.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "name": "Luna" } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
GET /characters/uuid
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "name": "Luna" } }
```

## Endpoint: Update Character
Method: `PATCH`

Path: `/characters/:id`

Purpose: Update character by id.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID)

Request Body
- Any field from create character, optional.

Business Logic Flow
- Updates character and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Character updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
PATCH /characters/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "price": 10.5 }
```

Example Response
```json
{ "success": true, "message": "Character updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Character
Method: `DELETE`

Path: `/characters/:id`

Purpose: Soft delete character.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID)

Business Logic Flow
- Soft deletes and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Character deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
DELETE /characters/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Character deleted successfully", "data": { "id": "..." } }
```

## Endpoint: Purchase Character
Method: `POST`

Path: `/characters/:id/purchase`

Purpose: Purchase a character for a user and return selected-character payload.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID, character id)

Request Body
- `userId` (UUID, required)

Business Logic Flow
- Validates user and character.
- If already owned, returns current selected-character payload.
- Checks balance and deducts price.
- Creates ownership.
- If user has no selected character, auto-selects this one.
- Returns `{ selectedCharacter, nativeLanguage }`.

Success Response Example
```json
{
  "success": true,
  "message": "Character purchased successfully",
  "data": {
    "selectedCharacter": { "id": "..." },
    "nativeLanguage": "en"
  }
}
```

Error Response Example
```json
{ "statusCode": 400, "message": "Insufficient balance", "error": "Bad Request" }
```

Example Request
```http
POST /characters/uuid/purchase
Authorization: Bearer <access_token>
Content-Type: application/json

{ "userId": "uuid" }
```

Example Response
```json
{
  "success": true,
  "message": "Character purchased successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```

## Endpoint: Select Character
Method: `POST`

Path: `/characters/:id/select`

Purpose: Select a character. Free characters are auto-assigned.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID, character id)

Request Body
- `userId` (UUID, required)

Business Logic Flow
- Validates user and character.
- If owned, selects it.
- If not owned and price = 0, auto-creates ownership then selects.
- If not owned and price > 0, checks balance; throws if insufficient.
- Returns `{ selectedCharacter, nativeLanguage }`.

Success Response Example
```json
{
  "success": true,
  "message": "Character selected successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```

Error Response Example
```json
{ "statusCode": 400, "message": "Insufficient balance", "error": "Bad Request" }
```

Example Request
```http
POST /characters/uuid/select
Authorization: Bearer <access_token>
Content-Type: application/json

{ "userId": "uuid" }
```

Example Response
```json
{
  "success": true,
  "message": "Character selected successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```
# Evaluation API

## Overview
This module provides evaluation endpoints for Learning, Speak, Roleplay, and Demo. Each endpoint uploads a WAV file, calls Azure Pronunciation Assessment, applies the existing formulas in `src/share/utils/evalution.utils.ts`, saves history, and updates profile level when applicable.

## Endpoints

### POST `/api/evaluation/learning`
Evaluate Learning step (Vocabulary, Grammar, Blank).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `stepType`: `vocabulary` | `grammar` | `blank` (required)
- `correctFirstTry`: number (required for `vocabulary`)
- `totalItems`: number (required for `vocabulary`)
- `fillBlankScore`: number (required for `grammar`)
- `ownExampleScore`: number (required for `grammar`)
- `completedSteps`: number (required for `blank`)
- `wordId`: number (optional)
- `language`: string (optional, default `en-US`)

### POST `/api/evaluation/speak`
Evaluate scripted Speak.

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `referenceText`: string (required)
- `wordId`: number (optional)
- `language`: string (optional)

### POST `/api/evaluation/roleplay`
Evaluate Roleplay (unscripted).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `language`: string (optional)

### POST `/api/evaluation/demo`
Evaluate Demo (unscripted).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (optional)
- `language`: string (optional)

### GET `/api/evaluation/history`
Query evaluation history with filters.

**Query params**
- `userId`: string (optional)
- `lessonId`: number (optional)
- `evaluationType`: `LEARNING` | `SPEAK` | `ROLEPLAY` | `DEMO` (optional)
- `page`, `limit`, `sortBy`, `sortOrder`

### GET `/api/evaluation/history/:id`
Get a history item by id.

### GET `/api/evaluation/history/summary`
Get lesson evaluation summary by `userId` and `lessonId`.

## Environment
Set:
- `AZURE_SPEECH_KEY`
- `AZURE_SPEECH_REGION`

## Curl Examples

### Learning (Vocabulary)
```bash
curl --location 'http://localhost:3000/api/evaluation/learning' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'stepType="vocabulary"' \
--form 'correctFirstTry="3"' \
--form 'totalItems="5"' \
--form 'language="en-US"'
```

### Speak (Scripted)
```bash
curl --location 'http://localhost:3000/api/evaluation/speak' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'referenceText="Good morning."' \
--form 'language="en-US"'
```

### Roleplay (Unscripted)
```bash
curl --location 'http://localhost:3000/api/evaluation/roleplay' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'language="en-US"'
```

### Demo
```bash
curl --location 'http://localhost:3000/api/evaluation/demo' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'language="en-US"'
```

### History List
```bash
curl --location 'http://localhost:3000/api/evaluation/history?userId=user_123&evaluationType=SPEAK&page=1&limit=10' \
--header 'Authorization: Bearer your_token_here'
```

### History Detail
```bash
curl --location 'http://localhost:3000/api/evaluation/history/<history_id>' \
--header 'Authorization: Bearer your_token_here'
```

### Lesson Summary
```bash
curl --location 'http://localhost:3000/api/evaluation/history/summary?userId=user_123&lessonId=1' \
--header 'Authorization: Bearer your_token_here'
```
# Feedback API

Base path: `/feedbacks`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Feedback
Method: `POST`

Path: `/feedbacks`

Request Body
- `rated` (int 1-5, optional)
- `type` (enum `FeedbackType`, optional)
- `content` (string, optional)
- `userId` (UUID, required)

Business Logic Flow
- Creates feedback and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Feedback created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 422, "message": "...", "error": "Unprocessable Entity" }
```

Example Request
```http
POST /feedbacks
Authorization: Bearer <access_token>
Content-Type: application/json

{ "rated": 5, "type": "PRAISE", "content": "Great", "userId": "uuid" }
```

Example Response
```json
{ "success": true, "message": "Feedback created successfully", "data": { "id": "..." } }
```

## Endpoint: List Feedbacks
Method: `GET`

Path: `/feedbacks`

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `rated` (int, optional)
- `type` (enum, optional)
- `userId` (UUID, optional)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
GET /feedbacks?userId=uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Feedback By Id
Method: `GET`

Path: `/feedbacks/:id`

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Feedback not found", "error": "Not Found" }
```

Example Request
```http
GET /feedbacks/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Update Feedback
Method: `PATCH`

Path: `/feedbacks/:id`

Request Body
- Any field from create feedback, optional.

Success Response Example
```json
{ "success": true, "message": "Feedback updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Feedback not found", "error": "Not Found" }
```

Example Request
```http
PATCH /feedbacks/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "rated": 4 }
```

Example Response
```json
{ "success": true, "message": "Feedback updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Feedback
Method: `DELETE`

Path: `/feedbacks/:id`

Success Response Example
```json
{ "success": true, "message": "Feedback deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Feedback not found", "error": "Not Found" }
```

Example Request
```http
DELETE /feedbacks/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Feedback deleted successfully", "data": { "id": "..." } }
```
# Report API

Base path: `/reports`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Report
Method: `POST`

Path: `/reports`

Request Body
- `rate` (int 1-5, optional)
- `type` (enum `ReportType`, optional)
- `content` (string, optional)
- `userId` (UUID, required)

Business Logic Flow
- Creates report and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Report created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 422, "message": "...", "error": "Unprocessable Entity" }
```

Example Request
```http
POST /reports
Authorization: Bearer <access_token>
Content-Type: application/json

{ "rate": 3, "type": "ABUSE", "content": "Inappropriate", "userId": "uuid" }
```

Example Response
```json
{ "success": true, "message": "Report created successfully", "data": { "id": "..." } }
```

## Endpoint: List Reports
Method: `GET`

Path: `/reports`

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `rate` (int, optional)
- `type` (enum, optional)
- `userId` (UUID, optional)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /reports?page=1&limit=10
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Report By Id
Method: `GET`

Path: `/reports/:id`

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Report not found", "error": "Not Found" }
```

Example Request
```http
GET /reports/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Update Report
Method: `PATCH`

Path: `/reports/:id`

Request Body
- Any field from create report, optional.

Success Response Example
```json
{ "success": true, "message": "Report updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Report not found", "error": "Not Found" }
```

Example Request
```http
PATCH /reports/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "rate": 4 }
```

Example Response
```json
{ "success": true, "message": "Report updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Report
Method: `DELETE`

Path: `/reports/:id`

Success Response Example
```json
{ "success": true, "message": "Report deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Report not found", "error": "Not Found" }
```

Example Request
```http
DELETE /reports/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Report deleted successfully", "data": { "id": "..." } }
```
# Survey API

Base path: `/surveys`

All endpoints are Protected (JWT Bearer).

Required Headers
- `Authorization: Bearer <access_token>`

## Endpoint: Create Survey
Method: `POST`

Path: `/surveys`

Purpose: Create a survey for a user.

Request Body
- `achievement` (string[], required)
- `progress` (string, required, max 120)
- `challenges` (string[], required)
- `hobbies` (string[], required)
- `practiceDaily` (string, required, max 50)
- `timePractice` (string, required, max 50)
- `userId` (UUID, required)

Business Logic Flow
- Validates user exists.
- Prevents duplicate survey per user.
- Saves survey and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Survey created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Survey already exists for this user", "error": "Bad Request" }
```

Example Request
```http
POST /surveys
Authorization: Bearer <access_token>
Content-Type: application/json

{ "achievement": ["A1"], "progress": "good", "challenges": ["time"], "hobbies": ["reading"], "practiceDaily": "yes", "timePractice": "30m", "userId": "uuid" }
```

Example Response
```json
{ "success": true, "message": "Survey created successfully", "data": { "id": "..." } }
```

## Endpoint: List Surveys
Method: `GET`

Path: `/surveys`

Purpose: Get surveys with pagination.

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `progress` (string, optional)
- `userId` (UUID, optional)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "INVALID_TOKEN", "error": "Unauthorized" }
```

Example Request
```http
GET /surveys?page=1&limit=10
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Survey By Id
Method: `GET`

Path: `/surveys/:id`

Path Params
- `id` (UUID)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Survey not found", "error": "Not Found" }
```

Example Request
```http
GET /surveys/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "..." } }
```

## Endpoint: Get Survey By User Id
Method: `GET`

Path: `/surveys/user/:userId`

Path Params
- `userId` (UUID)

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "userId": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Survey not found", "error": "Not Found" }
```

Example Request
```http
GET /surveys/user/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "userId": "..." } }
```

## Endpoint: Update Survey And Profile (Combined)
Method: `PATCH`

Path: `/surveys/:id`

Purpose: Unified update for survey + profile.

Request Body
Survey fields (optional)
- `achievement`, `progress`, `challenges`, `hobbies`, `practiceDaily`, `timePractice`

Profile fields (optional)
- `nativeLanguage`, `age`, `gender`, `name`, `level`

Business Logic Flow
- Updates survey fields on the survey record.
- If profile fields provided, updates profile by survey userId.
- Returns combined `{ profile, survey }`.

Success Response Example
```json
{ "success": true, "message": "Survey updated successfully", "data": { "profile": {}, "survey": {} } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Survey not found", "error": "Not Found" }
```

Example Request
```http
PATCH /surveys/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "progress": "better", "nativeLanguage": "vi" }
```

Example Response
```json
{ "success": true, "message": "Survey updated successfully", "data": { "profile": { "nativeLanguage": "vi" }, "survey": { "progress": "better" } } }
```

## Endpoint: Update Survey By User Id
Method: `PATCH`

Path: `/surveys/user/:userId`

Request Body
- Any survey field, optional.

Business Logic Flow
- Creates survey if missing.
- Updates survey and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Survey updated successfully", "data": { "userId": "..." } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "User not found", "error": "Bad Request" }
```

Example Request
```http
PATCH /surveys/user/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "progress": "ok" }
```

Example Response
```json
{ "success": true, "message": "Survey updated successfully", "data": { "userId": "..." } }
```

## Endpoint: Delete Survey
Method: `DELETE`

Path: `/surveys/:id`

Success Response Example
```json
{ "success": true, "message": "Survey deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Survey not found", "error": "Not Found" }
```

Example Request
```http
DELETE /surveys/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Survey deleted successfully", "data": { "id": "..." } }
```
# Payment API

Base path: `/payments`

> Note: Payment status is client-driven in this architecture. The backend does not verify receipts or call any payment provider.

## Endpoint: Update User Payment Status
Method: `PATCH`

Path: `/payments/user/:userId/status`

Purpose: Update a user's payment/subscription status from the client app.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `userId` (UUID)

Request Body
- `status` (enum `PaymentStatus`, required)
  - `FREE`
  - `FREE_TRIAL`
  - `PAID`

Behavior
- Validates input.
- Finds the user by id.
- Updates `paymentStatus` and `paymentUpdatedAt` using server time.
- Returns the updated payment info.

Success Response Example
```json
{
  "success": true,
  "message": "Payment status updated successfully",
  "data": {
    "userId": "uuid",
    "paymentStatus": "PAID",
    "paymentUpdatedAt": "2026-04-10T10:00:00.000Z"
  }
}
```

Error Response Example
```json
{
  "statusCode": 404,
  "message": "User not found",
  "error": "Not Found"
}
```

Example Request
```http
PATCH /payments/user/uuid/status
Authorization: Bearer <access_token>
Content-Type: application/json

{ "status": "PAID" }
```
# Clap API

Base path: `/clap`

All endpoints are Public.

Response Format
```json
{ "message": "Success", "code": 200, "data": {} }
```

## Endpoint: Create Clap
Method: `POST`

Path: `/clap`

Request Body
- `date` (date string, required)
- `country` (string, required)
- `screen` (string, required)
- `time` (string, required)

Validation Rules
- `date` is transformed into a Date.

Business Logic Flow
- Creates a clap record.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "status": 422, "errors": { "date": "date must be a Date instance" } }
```

Example Request
```http
POST /clap
Content-Type: application/json

{ "date": "2025-01-01", "country": "US", "screen": "home", "time": "10:00" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: List Claps
Method: `GET`

Path: `/clap`

Query Params
- `startDate` (string, optional)
- `endDate` (string, optional)
- `country` (string, optional)
- `screen` (string, optional)
- `time` (string, optional)
- `exportCsv` (boolean, optional). If `true`, returns CSV instead of JSON.

Business Logic Flow
- Filters by date range and fields.
- If `exportCsv=true`, writes CSV to response.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": [ { "id": 1 } ] }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
GET /clap?country=US&exportCsv=false
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [ { "id": 1 } ] }
```

## Endpoint: Get Clap By Id
Method: `GET`

Path: `/clap/:id`

Path Params
- `id` (number)

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Clap not found", "error": "Not Found" }
```

Example Request
```http
GET /clap/1
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Update Clap
Method: `PUT`

Path: `/clap/:id`

Request Body
- Any field from create clap, optional.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Clap not found", "error": "Not Found" }
```

Example Request
```http
PUT /clap/1
Content-Type: application/json

{ "screen": "detail" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Delete Clap
Method: `DELETE`

Path: `/clap/:id`

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Clap not found", "error": "Not Found" }
```

Example Request
```http
DELETE /clap/1
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```

---

# Learning API (JWT Auth)

Base path: `/learning`

Auth: Bearer JWT

Required Headers
- `Authorization: Bearer <access_token>`

## POST `/learning/imports-from-local-file`
Body
- `nativeLangue` string, required
- `language` string, required

Status Codes
- 201 Created
- 400 Bad Request if JSON invalid
- 500 Internal Server Error if file missing

## POST `/learning/step-content`
Body
- `nativeLangue` string, required
- `language` string, required

Status Codes
- 201 Created
- 400 Bad Request if JSON invalid

## GET `/learning`
Query `LearningQueryDto`
- `userId` string, optional
- `unitId` number, optional

Response
- Levels -> Units -> Lessons -> Contents
- Each lesson includes completion and progress percentages:
  - `learningCompletionPercentage`
  - `speakCompletionPercentage`
  - `roleplayCompletionPercentage`

## GET `/learning/resume`
Query `LearningResumeQueryDto`
- `userId` string, required
- `lessonId` number, required

Response
- Resume state for interrupted lesson

---

# History / Progress API (JWT Auth)

Base paths: `/progress`, `/progress-learning-history`, `/history`

Auth: Bearer JWT

## GET `/progress/messages`
Query
- `historyId` number, required

## GET `/progress/progress`
Query
- `userId` string, required
- `lessonId` number, required

## POST `/progress/create/message`
Body
- `progressId` number, required
- `task` string, required
- `inputUser` string, optional
- `responseAI` string, optional
- `metadata` object, optional
- `userIntent` object, required

`metadata` fields (StepMetadata)
- `stepId` number, optional
- `stepType` enum `greeting` | `vocabulary` | `conversation` | `blank` | `grammar`, optional
- `word` string, optional
- `blockType` number, required
- `progressPercentage` number, required
- `lessonCompleted` boolean, required
- `subTaskOrder` number, required
- `lessonId` number, required
- `userId` string, required
- `userAction` boolean, required

`userIntent` fields
- `intent` enum `attempt` | `off_topic` | `revisit` | `skip_req` | `clarify` | `null`
- `quality` enum `correct` | `incorrect` | `null`, optional
- `word` string, optional
- `targetStepType` enum `vocabulary` | `blank` | `grammar` | `conversation`, optional
- `isCorrect` boolean, optional

## POST `/progress-learning-history/question`
Body `CreateUserProgressLessonHistoryDto`
- `userId` string, required
- `lessonId` number, required

## POST `/progress-learning-history/unlock`
Body `UpdateUserProgressLessonHistoryDto`
- `userId` string, optional
- `lessonId` number, optional
- `currentPart` enum `LEARNING` | `SPEAK` | `ROLEPLAY`, optional
- `learningCompletionPercentage` integer 0-100, optional
- `speakCompletionPercentage` integer 0-100, optional
- `roleplayCompletionPercentage` integer 0-100, optional

## PUT `/progress-learning-history`
Body `UpdateUserProgressHistoryDto`
- `userId` UUID, required
- `lessonId` number, optional
- `nativeLanguage` string, required
- `blockTypeCurrent` enum `LessonBlockEnum` (1..5), optional
- `stepCurrent` number, optional
- `completionStatus` boolean, optional

## GET `/progress-learning-history`
Query `UserProgressLessonHistoryQueryDto`
- `userId` UUID, required
- `lessonId` number, optional
- `blockType` enum `LessonBlockEnum` (1..5), optional
- `step` number, optional

## GET `/progress-learning-history/lessons/latest/:userId`
Path
- `userId` string, required

## DELETE `/progress-learning-history`
Query `UpdateUserProgressLessonHistoryDto`
- `userId` string, optional
- `lessonId` number, optional

## GET `/history/user/:userId/lesson/:lessonId`
Path
- `userId` string, required
- `lessonId` number, required

## GET `/history/user/:userId`
Query `QueryLessonHistoryDto`
- `page` number, optional (min 1)
- `limit` number, optional (min 1, max 100)
- `order` string `ASC` | `DESC`, optional

---

# Roleplay Livekit API (JWT Auth)

Base paths: `/roleplay-livekit`, `/report-roleplay`, `/seed-roleplay-livekit`

Auth: Bearer JWT

## GET `/roleplay-livekit`
Query `FilterDataDTO`
- `category` string, optional
- `keyword` string, optional
- `userId` string, optional

## GET `/roleplay-livekit/detail`
Query
- `lessonId` number, optional

## POST `/roleplay-livekit/result`
Body `ResultLessonDto`
- `userId` string, required
- `roleplayId` number, required

## GET `/roleplay-livekit/resume`
Query `RoleplayResumeQueryDto`
- `userId` string, required
- `lessonId` number, required

## POST `/report-roleplay`
Body `ReportRoleplayDTO`
- `userId` string, required
- `roleplayId` number, required
- `taskId` number, optional
- `content` string, optional
- `isLessonDone` boolean, optional
- `isWholeLesson` boolean, optional
- `typeReport` enum `TypeReportRoleplayENUM`, required

## GET `/report-roleplay`
Query `FilterReportRoleplayDTO`
- `userId` string, optional
- `appVersion` string, optional
- `country` string, optional
- `deviceType` string, optional
- `fromDate` ISO date, optional
- `toDate` ISO date, optional
- `isLessonDone` boolean, optional
- `typeReport` enum, optional
- `roleplayId` number, optional

## Seed Roleplay (admin only)
- `GET /seed-roleplay-livekit/json`
- `POST /seed-roleplay-livekit/import/data`
- `POST /seed-roleplay-livekit/media`
- `POST /seed-roleplay-livekit/voice`

---

# Lessons API

Base path: `/lessons`

Auth: Bearer JWT

## GET `/lessons/detail`
Query `LessonDetailQueryDto`
- `lessonBundleId` number, required, integer

## GET `/lessons/result/learning`
Query `LessonResultQueryDto`
- `lessonBundleId` number, required, integer

Response
- SSE when `Accept: text/event-stream` or `?stream=1`
- Events: `evaluation`, `comment`, `comment_done`, `error`

## GET `/lessons/result/speak`
Query `LessonResultQueryDto`
- `lessonBundleId` number, required, integer

Response
- Includes `lowPronWords` with word-level scores and `pronunciationScore`

## GET `/lessons/result/roleplay`
Query `LessonResultQueryDto`
- `lessonBundleId` number, required, integer

## GET `/lessons/result/overall`
Query `LessonResultQueryDto`
- `lessonBundleId` number, required, integer

## GET `/lessons/continue`
Query `LessonResultQueryDto`
- `lessonBundleId` number, required, integer

---

# Evaluation API (SSE Updates)

Base path: `/evaluation`

Auth: Bearer JWT

## POST `/evaluation/speak`
Multipart form-data
- `file` binary WAV, required
- `userId` string, required
- `lessonId` number, required
- `referenceText` string, required
- `wordId` number, optional

If `Accept: text/event-stream` or `?stream=1`:
- Responds with SSE
- Events: `evaluation`, `comment`, `comment_done`, `error`

---

# Azure Pronunciation API

Base path: `/azure-pronunciation`

Auth: Bearer JWT

## POST `/azure-pronunciation/assess`
Multipart form-data
- `file` binary WAV, required
- `mode` enum `SCRIPTED` | `UNSCRIPTED`, required
- `referenceText` string, optional (required for scripted)
- `language` string, optional

---

# Token LiveKit API

Base path: `/token-livekit`

Auth: Bearer JWT

## POST `/token-livekit/generate`
Body `LivekitDTO`
- `userId` string, required

## POST `/token-livekit/generate-learn-path`
Body `LivekitDTO`
- `userId` string, required
- `lessonId` number, required

## POST `/token-livekit/generate-role-play`
Body `LivekitDTO`
- `userId` string, required
- `lessonId` number, required

---

# Chat Roleplay Livekit API

Base path: `/chat-roleplay-livekit`

Auth: Bearer JWT

## POST `/chat-roleplay-livekit/check-improve`
Body `CheckAndImproveDto`
- `lessonId` number, required
- `userId` string, required
- `aiResponse` string, required
- `userResponse` string, required

## POST `/chat-roleplay-livekit/improve`
Body `ImproveDto`
- `lessonId` number, required
- `userId` string, required
- `aiResponse` string, required
- `userResponse` string, required
- `progressId` number, required

## POST `/chat-roleplay-livekit/hint`
Body `HintDto`
- `lessonId` number, required
- `aiResponse` string, required

## POST `/chat-roleplay-livekit/check-task`
Body `CheckTaskDto`
- `lessonId` number, required
- `userResponse` string, required

## POST `/chat-roleplay-livekit/prompt-check-task`
Body `CheckTaskDto`

## POST `/chat-roleplay-livekit/character-reply`
Body `CharacterReplyDto`
- `lessonId` number, required
- `userResponse` string, required

## POST `/chat-roleplay-livekit/prompt-greeting`
Body
- `lessonId` number, required

## POST `/chat-roleplay-livekit/prompt-done`
Body
- `lessonId` number, required

## POST `/chat-roleplay-livekit/prompt-character-reply`
Body `CharacterReplyDto`

## POST `/chat-roleplay-livekit/voice`
Body `VoiceDto`
- `lessonId` number, required

## POST `/chat-roleplay-livekit/save-task-done`
Body `SaveTaskDoneDto`
- `lessonId` number, required
- `userId` string, required
- `taskIds` number[], required

## POST `/chat-roleplay-livekit/save-progress`
Body `SaveProgressLessonDto`
- `lessonId` number, required
- `userId` string, required
- `taskId` number, required
- `aiResponse` string, optional
- `userResponse` string, optional
- `isCorrect` boolean, optional

## GET `/chat-roleplay-livekit/history`
Query `GetHistoryDto`
- `userId` string, required
- `lessonId` number, optional
- `page` number, optional
- `limit` number, optional

## GET `/chat-roleplay-livekit/progress`
Query `GetProgressDto`
- `userId` string, required
- `lessonId` number, required
- `page` number, optional
- `limit` number, optional

## POST `/chat-roleplay-livekit/reset`
Query `ResetProgressDTO`
- `userId` string, required
- `lessonId` number, optional

---

# Speaks API

Base path: `/speak`

Auth: Bearer JWT

## GET `/speak/all`
Query `SpeakQueryDTO`
- `userId` string, optional
- `language` string, optional
- `level` number, optional

## GET `/speak/progress`
Query `GetSpeakProgressDto`
- `userId` string, required
- `lessonId` number, required

## POST `/speak/progress`
Body `SaveSpeakProgressDto`
- `userId` string, required
- `lessonId` number, required
- `wordId` number, required
- `voiceFileUrl` string, optional
- `voiceFilePath` string, optional

## POST `/speak/progress/next`
Body `NextSpeakProgressDto`
- `userId` string, required
- `lessonId` number, required
- `wordId` number, required
- `nextWordId` number, optional
- `totalWords` number, required

---

# Coins API

Base path: `/coins` and `/users/:id/coins`

Auth: Bearer JWT

## GET `/users/:id/coins`
Query `CoinHistoryQueryDto`
- `page` number, optional, min 1
- `limit` number, optional, min 1

Response
- `balance` number
- `rank` enum `Dong` | `Bac` | `Vang` | `BachKim`
- `history` array of transactions

Transaction fields
- `id`, `userId`, `amount`, `type` (`EARN` | `SPEND`)
- `source` (`DAILY_LOGIN`, `STREAK_MILESTONE`, `SPEND_CHARACTER`, `SPEND_ITEM`)
- `createdAt`

## POST `/coins/spend`
Body `SpendCoinDto`
- `userId` string, required
- `item` enum `streak_freeze` | `bonus_lesson` | `roleplay_hint`

---

# Streak API

Base path: `/users/:id/streak`

Auth: Bearer JWT

## GET `/users/:id/streak`
Response
- `streakDays`
- `longestStreak`
- `lastSessionDate`
- `streakFreezeRemaining`
- `coinBalance`

## GET `/users/:id/streak/record`
Optional header
- `x-timezone` (IANA TZ, e.g. `Asia/Bangkok`)

Behavior
- Records daily login (+2 coins)
- Grace period: sessions before 02:00 count for previous day
- Milestones: 7 days (+50), 30 days (+200)

---

# Rank API

Base path: `/users/:id/rank`

Auth: Bearer JWT

## GET `/users/:id/rank`
Response
- `position`
- `totalUsers`
- `deltaRank` (vs 7 days ago)
- `percentile`
- `nextMilestoneScore`
- `cefrLevel`

---

# Character API (Purchase/Select)

Base path: `/characters`

Auth: Bearer JWT

## POST `/characters/:id/purchase`
Body `PurchaseCharacterDto`
- `userId` string, required

## POST `/characters/:id/select`
Body `SelectCharacterDto`
- `userId` string, required

