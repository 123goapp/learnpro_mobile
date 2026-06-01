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
