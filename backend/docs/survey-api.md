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
