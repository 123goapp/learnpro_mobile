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
