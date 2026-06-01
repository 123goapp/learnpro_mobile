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
