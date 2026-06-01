# Roleplay Livekit API

Base paths: `/roleplay-livekit`, `/report-roleplay`, `/seed-roleplay-livekit`

All endpoints are Protected by API Key Guard.

Required Headers
- `key`
- `timestamps`
- `guard` (optional)

Response Format
```json
{ "message": "Success", "code": 200, "data": {} }
```

## Endpoint: Get Roleplay Data And Banner
Method: `GET`

Path: `/roleplay-livekit`

Query Params
- `category` (string, optional)
- `keyword` (string, optional)
- `userId` (string, optional)

Business Logic Flow
- Returns banner data for user and roleplay list based on filters.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "banners": [], "datas": [] } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "Missing authorization headers", "error": "Unauthorized" }
```

Example Request
```http
GET /roleplay-livekit?category=grammar&keyword=hello&userId=1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "banners": [], "datas": [] } }
```

## Endpoint: Get Roleplay Detail
Method: `GET`

Path: `/roleplay-livekit/detail`

Query Params
- `lessonId` (number, optional)

Business Logic Flow
- Returns detail for a roleplay lesson.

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
GET /roleplay-livekit/detail?lessonId=1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Result Lesson
Method: `POST`

Path: `/roleplay-livekit/result`

Request Body
- `userId` (string, required)
- `roleplayId` (number, required)

Business Logic Flow
- Returns completion status and progress summary for the lesson.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "completionStatus": true, "messageCounted": 10, "progressMessages": [] } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
POST /roleplay-livekit/result
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "1", "roleplayId": 10 }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "completionStatus": true, "messageCounted": 10, "progressMessages": [] } }
```

## Endpoint: Create Roleplay Report
Method: `POST`

Path: `/report-roleplay`

Request Body
- `userId` (number, required)
- `roleplayId` (number, required)
- `taskId` (number, optional)
- `content` (string, optional)
- `isLessonDone` (boolean, optional)
- `isWholeLesson` (boolean, optional)
- `typeReport` (enum `TypeReportRoleplayENUM`, required)

Business Logic Flow
- Stores a report for a roleplay conversation.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
POST /report-roleplay
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": 1, "roleplayId": 10, "typeReport": "AUDIO_PROBLEM" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: List Roleplay Reports
Method: `GET`

Path: `/report-roleplay`

Query Params
- `userId` (number, optional)
- `appVersion` (string, optional)
- `country` (string, optional)
- `deviceType` (string, optional)
- `fromDate` (date string, optional)
- `toDate` (date string, optional)
- `isLessonDone` (boolean, optional)
- `roleplayId` (number, optional)
- `typeReport` (enum, optional)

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
GET /report-roleplay?userId=1&typeReport=AUDIO_PROBLEM
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Export Roleplay CSV To JSON
Method: `GET`

Path: `/seed-roleplay-livekit/json`

Business Logic Flow
- Converts a server-local CSV file to JSON.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": [] }
```

Error Response Example
```json
{ "statusCode": 500, "message": "...", "error": "Internal Server Error" }
```

Example Request
```http
GET /seed-roleplay-livekit/json
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Import Roleplay Data
Method: `POST`

Path: `/seed-roleplay-livekit/import/data`

Business Logic Flow
- Clears all roleplay data and re-inserts from seed data.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": 0 }
```

Error Response Example
```json
{ "statusCode": 500, "message": "...", "error": "Internal Server Error" }
```

Example Request
```http
POST /seed-roleplay-livekit/import/data
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": 0 }
```

## Endpoint: Seed Roleplay Media
Method: `POST`

Path: `/seed-roleplay-livekit/media`

Success Response Example
```json
{ "message": "Success", "code": 200, "data": 0 }
```

Error Response Example
```json
{ "statusCode": 500, "message": "...", "error": "Internal Server Error" }
```

Example Request
```http
POST /seed-roleplay-livekit/media
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": 0 }
```

## Endpoint: Seed Roleplay Voice
Method: `POST`

Path: `/seed-roleplay-livekit/voice`

Success Response Example
```json
{ "message": "Success", "code": 200, "data": null }
```

Error Response Example
```json
{ "statusCode": 500, "message": "...", "error": "Internal Server Error" }
```

Example Request
```http
POST /seed-roleplay-livekit/voice
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": null }
```

---

## Endpoint: Resume Roleplay (New)
Method: `GET`

Path: `/roleplay-livekit/resume`

Query Params
- `userId` (string, required)
- `lessonId` (number, required)

Business Logic Flow
- Returns the latest persisted AI message for recovery after interruption.

Example Request
```http
GET /roleplay-livekit/resume?userId=uuid&lessonId=1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{
  "message": "Success",
  "code": 200,
  "data": {
    "isResumable": true,
    "lessonId": 1,
    "userId": "uuid",
    "aiMessage": { "id": 55, "content": "Latest AI response", "createdAt": "2026-04-11T00:00:00.000Z" }
  }
}
```
