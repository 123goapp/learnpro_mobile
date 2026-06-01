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
