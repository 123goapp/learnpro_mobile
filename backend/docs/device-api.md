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
