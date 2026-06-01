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
