# Learning API

Base path: `/learning`

All endpoints are Protected by API Key Guard.

Required Headers
- `key`
- `timestamps`
- `guard` (optional, set to `admin` to bypass)
- `x-native-language` (optional for GET endpoints)

Response Format
```json
{ "message": "Success", "code": 200, "data": {} }
```

## Endpoint: Import Learning From Local File
Method: `POST`

Path: `/learning/import-from-local-file`

Purpose: Import learning data from a server-local JSON file.

Request Body
- `nativeLangue` (string, required)
- `language` (string, required)

Business Logic Flow
- Reads a local JSON file on the server.
- Parses JSON and imports data.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": null }
```

Error Response Example
```json
{ "statusCode": 500, "message": "Could not read file: learning_path_export.json", "error": "Internal Server Error" }
```

Example Request
```http
POST /learning/import-from-local-file
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "nativeLangue": "vi", "language": "en" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": null }
```

## Endpoint: Import Step Content
Method: `POST`

Path: `/learning/step-content`

Purpose: Import step content from a server-local JSON file.

Request Body
- `nativeLangue` (string, required)
- `language` (string, required)

Business Logic Flow
- Reads a local JSON file on the server.
- Parses JSON and upserts step contents.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": null }
```

Error Response Example
```json
{ "statusCode": 400, "message": "File is not a valid JSON.", "error": "Bad Request" }
```

Example Request
```http
POST /learning/step-content
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "nativeLangue": "vi", "language": "en" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": null }
```

## Endpoint: Get All Learning (All Levels)
Method: `GET`

Path: `/learning/all`

Query Params
- `userId` (UUID, required)
- `unitId` (number, optional)
- `levelId` (number, optional)

Business Logic Flow
- Returns learning content grouped by level.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": [] }
```

Error Response Example
```json
{ "statusCode": 401, "message": "Missing authorization headers", "error": "Unauthorized" }
```

Example Request
```http
GET /learning/all?userId=uuid
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Get Learning
Method: `GET`

Path: `/learning`

Query Params
- `userId` (UUID, required)
- `unitId` (number, optional)
- `levelId` (number, optional)

Business Logic Flow
- Returns learning content for the requested level or unit.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": [] }
```

Error Response Example
```json
{ "statusCode": 401, "message": "Missing authorization headers", "error": "Unauthorized" }
```

Example Request
```http
GET /learning?userId=uuid
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Get Lesson By Id
Method: `GET`

Path: `/learning/lesson/:id`

Path Params
- `id` (number)

Business Logic Flow
- Returns lesson detail for the id.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Not Found", "error": "Not Found" }
```

Example Request
```http
GET /learning/lesson/1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Delete Learning Data
Method: `DELETE`

Path: `/learning`

Business Logic Flow
- Clears learning data (service-level behavior).

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "Missing authorization headers", "error": "Unauthorized" }
```

Example Request
```http
DELETE /learning
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```
