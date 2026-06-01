# History / Progress API

Base paths: `/progress`, `/progress-learning-history`

All endpoints are Protected by API Key Guard.

Required Headers
- `key`
- `timestamps`
- `guard` (optional)

Response Format
```json
{ "message": "Success", "code": 200, "data": {} }
```

## Endpoint: Get Messages Progress
Method: `GET`

Path: `/progress/messages`

Query Params
- `historyId` (number, required)

Business Logic Flow
- Returns message history for the given progress history id.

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
GET /progress/messages?historyId=1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Create Progress History
Method: `GET`

Path: `/progress/progress`

Query Params
- `userId` (string, required)
- `lessonId` (number, required)

Business Logic Flow
- Creates or returns a progress history record for the user and lesson.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

Error Response Example
```json
{ "statusCode": 401, "message": "Missing authorization headers", "error": "Unauthorized" }
```

Example Request
```http
GET /progress/progress?userId=uuid&lessonId=1
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Create Message Progress
Method: `POST`

Path: `/progress/create/message`

Request Body
- `progressId` (number, required)
- `task` (string, required)
- `inputUser` (string, optional)
- `responseAI` (string, optional)
- `metadata` (object, optional)
- `userIntent` (enum `UserIntent`, required)

Metadata Fields
- `stepId` (number, optional)
- `stepType` (enum `StepType`, optional)
- `word` (string, optional)
- `blockType` (number, required)
- `progressPercentage` (number, required)
- `lessonCompleted` (boolean, required)
- `subTaskOrder` (number, required)
- `lessonId` (number, required)
- `userId` (string, required)
- `userAction` (boolean, required)

Business Logic Flow
- Stores message history and metadata.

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
POST /progress/create/message
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "progressId": 1, "task": "listen", "userIntent": "ANSWER", "metadata": { "blockType": 1, "progressPercentage": 10, "lessonCompleted": false, "subTaskOrder": 1, "lessonId": 1, "userId": "uuid", "userAction": true } }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Create Progress Learning Question
Method: `POST`

Path: `/progress-learning-history/question`

Request Body
- `userId` (string, required)
- `lessonId` (number, required)

Business Logic Flow
- Creates a progress-learning question history entry.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "lessonId": 1 } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Failed to unlock progress learning status.", "error": "Bad Request" }
```

Example Request
```http
POST /progress-learning-history/question
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "uuid", "lessonId": 1 }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "lessonId": 1 } }
```

## Endpoint: Unlock Progress Learning
Method: `POST`

Path: `/progress-learning-history/unlock`

Request Body
- `userId` (string, required)
- `lessonId` (number, optional)
- `isAll` (boolean, optional)
- `nativeLanguage` (string, required)

Business Logic Flow
- Unlocks a progress learning status for the user.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "userId": "uuid" } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "Failed to unlock progress learning status.", "error": "Bad Request" }
```

Example Request
```http
POST /progress-learning-history/unlock
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "uuid", "lessonId": 1, "nativeLanguage": "vi" }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "userId": "uuid" } }
```

## Endpoint: Update Progress Learning History
Method: `PUT`

Path: `/progress-learning-history`

Request Body
- `userId` (string, required)
- `lessonId` (number, optional)
- `nativeLanguage` (string, required)
- `blockTypeCurrent` (enum `LessonBlockEnum`, optional)
- `stepCurrent` (number, optional)
- `completionStatus` (boolean, optional)

Business Logic Flow
- Updates progress history for a user and lesson.

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "userId": "uuid" } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
PUT /progress-learning-history
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "uuid", "lessonId": 1, "nativeLanguage": "vi", "completionStatus": true }
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "userId": "uuid" } }
```

## Endpoint: Get Progress Learning History
Method: `GET`

Path: `/progress-learning-history`

Query Params
- `userId` (string, required)
- `lessonId` (number, optional)
- `nativeLanguage` (string, required)
- `blockType` (enum `LessonBlockEnum`, optional)
- `step` (number, optional)

Business Logic Flow
- Returns learning history by filters.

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
GET /progress-learning-history?userId=uuid&nativeLanguage=vi
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": [] }
```

## Endpoint: Get Latest Lesson Info
Method: `GET`

Path: `/progress-learning-history/lessons/latest/:userId`

Path Params
- `userId` (string, in path but handler reads query param)

Query Params
- `userId` (string, required by implementation)

Notes
- The current implementation reads `userId` from query, not from the path param.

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
GET /progress-learning-history/lessons/latest/uuid?userId=uuid
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "id": 1 } }
```

## Endpoint: Delete Progress Learning History
Method: `DELETE`

Path: `/progress-learning-history`

Query Params
- `userId` (string, required)
- `lessonId` (number, optional)
- `nativeLanguage` (string, required)

Success Response Example
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```

Error Response Example
```json
{ "statusCode": 400, "message": "...", "error": "Bad Request" }
```

Example Request
```http
DELETE /progress-learning-history?userId=uuid&nativeLanguage=vi
key: <signed_key>
timestamps: <ts>
```

Example Response
```json
{ "message": "Success", "code": 200, "data": { "deleted": true } }
```

---

# Speak Progress API (New)

Base path: `/speak`

## Important Rule
- Uploading voice/audio is **practice evidence only**.
- A word is **only finalized as learned** when the user presses **NEXT**.

## Endpoint: Get Speak Progress
Method: `GET`

Path: `/speak/progress`

Query Params
- `userId` (string, required)
- `lessonId` (number, required)

Response Fields
- `currentWordId`
- `learnedWordIds`
- `voiceFileUrl` / `voiceFilePath`
- `completionPercentage`
- `completionStatus`

Example Request
```http
GET /speak/progress?userId=uuid&lessonId=1
key: <signed_key>
timestamps: <ts>
```

## Endpoint: Save Speak Practice (Audio Upload)
Method: `POST`

Path: `/speak/progress`

Request Body
- `userId` (string, required)
- `lessonId` (number, required)
- `wordId` (number, required)
- `voiceFileUrl` (string, optional)
- `voiceFilePath` (string, optional)

Business Logic Flow
- Saves audio info for the current word.
- **Does not** finalize the word as learned.

Example Request
```http
POST /speak/progress
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "uuid", "lessonId": 1, "wordId": 101, "voiceFileUrl": "https://..." }
```

## Endpoint: Next Word (Finalize Learned Word)
Method: `POST`

Path: `/speak/progress/next`

Request Body
- `userId` (string, required)
- `lessonId` (number, required)
- `wordId` (number, required)
- `nextWordId` (number, optional)
- `totalWords` (number, optional)

Business Logic Flow
- Marks the current word as learned.
- Updates learned words and completion percentage.

Example Request
```http
POST /speak/progress/next
key: <signed_key>
timestamps: <ts>
Content-Type: application/json

{ "userId": "uuid", "lessonId": 1, "wordId": 101, "nextWordId": 102, "totalWords": 12 }
```

---

# Lesson Summary History API (New)

Base path: `/history`

Purpose
- Aggregated lesson-level summary across Learning, Speak, Roleplay.
- `completionPercentage` = average of the 3 parts, rounded to nearest integer.
- `completionStatus` meaning:
  - `null`: not started (no progress in all 3 parts)
  - `false`: started but not completed
  - `true`: completed

## Endpoint: Get Lesson Summary by User + Lesson
Method: `GET`

Path: `/history/user/:userId/lesson/:lessonId`

Example Request
```http
GET /history/user/uuid/lesson/1
key: <signed_key>
timestamps: <ts>
```

Response Fields
- `currentPart`
- `learningCompletionPercentage`
- `speakCompletionPercentage`
- `roleplayCompletionPercentage`
- `completionPercentage`
- `completionStatus`

## Endpoint: Get Lesson Summary List by User
Method: `GET`

Path: `/history/user/:userId`

Query Params
- `page` (number, optional, default 1)
- `limit` (number, optional, default 20)
- `order` (ASC | DESC, optional)

Example Request
```http
GET /history/user/uuid?page=1&limit=20
key: <signed_key>
timestamps: <ts>
```

---

# Learning Resume API (New)

Base path: `/learning`

Purpose
- Recover the latest persisted AI response sequence after client interruption.
- Returns **all AI messages** after the latest user input (ordered).

## Endpoint: Resume Learning
Method: `GET`

Path: `/learning/resume`

Query Params
- `userId` (string, required)
- `lessonId` (number, required)

Business Logic Flow
- Finds the latest user message in the lesson.
- Returns all AI messages saved after that user message.

Example Request
```http
GET /learning/resume?userId=uuid&lessonId=1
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
    "aiMessages": [
      { "id": 10, "content": "First AI message", "createdAt": "2026-04-11T00:00:00.000Z" },
      { "id": 11, "content": "Second AI message", "createdAt": "2026-04-11T00:00:01.000Z" }
    ]
  }
}
```
