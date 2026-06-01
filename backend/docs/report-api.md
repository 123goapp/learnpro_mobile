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
