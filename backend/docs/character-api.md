# Character API

Base path: `/characters`

## Endpoint: Create Character
Method: `POST`

Path: `/characters`

Purpose: Create a new character.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Request Body
- `name` (string, required, max 120)
- `personality` (string[], required)
- `speed` (enum `CharacterSpeed`, required)
- `avatar` (string, required, max 500)
- `countryCode` (string, required, max 10)
- `status` (enum `CharacterStatus`, required)
- `price` (number, required, min 0)
- `greetingMessage` (string, required)
- `voiceGreeting` (string, required)
- `videoUrl` (string, required, max 500)
- `voiceIntro` (string, required)
- `introMessage` (string, required)
- `responseLanguage` (enum `ResponseLanguage`, required)
- `responseMode` (enum `ResponseMode`, required)
- `feedbackStyle` (enum `FeedbackStyle`, required)
- `responseLength` (enum `ResponseLength`, required)

Validation Rules
- `price` is numeric with up to 2 decimals, >= 0.

Business Logic Flow
- Creates character and invalidates character list cache.

Success Response Example
```json
{ "success": true, "message": "Character created successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 422, "message": "...", "error": "Unprocessable Entity" }
```

Example Request
```http
POST /characters
Authorization: Bearer <access_token>
Content-Type: application/json

{ "name": "Luna", "personality": ["friendly"], "speed": "NORMAL", "avatar": "https://...", "countryCode": "US", "status": "ACTIVE", "price": 0, "greetingMessage": "Hi", "voiceGreeting": "audio://...", "videoUrl": "https://...", "voiceIntro": "audio://...", "introMessage": "...", "responseLanguage": "EN", "responseMode": "TEXT", "feedbackStyle": "SOFT", "responseLength": "MEDIUM" }
```

Example Response
```json
{ "success": true, "message": "Character created successfully", "data": { "id": "..." } }
```

## Endpoint: List Characters
Method: `GET`

Path: `/characters`

Purpose: Get characters with pagination and filters.

Auth: Public

Query Params
- `page`, `limit`, `search`, `sortBy`, `sortOrder`
- `name` (string, optional)
- `status` (enum `CharacterStatus`, optional)
- `countryCode` (string, optional)
- `responseLanguage` (enum `ResponseLanguage`, optional)

Business Logic Flow
- Returns paginated list using filters.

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
GET /characters?page=1&limit=10&status=ACTIVE
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "items": [], "meta": { "page": 1, "limit": 10, "totalItems": 0, "totalPages": 1, "hasNextPage": false, "hasPreviousPage": false } } }
```

## Endpoint: Get Character By Id
Method: `GET`

Path: `/characters/:id`

Purpose: Get character details by id.

Auth: Public

Path Params
- `id` (UUID)

Business Logic Flow
- Fetches character from cache or DB.

Success Response Example
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "name": "Luna" } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
GET /characters/uuid
```

Example Response
```json
{ "success": true, "message": "Fetched successfully", "data": { "id": "...", "name": "Luna" } }
```

## Endpoint: Update Character
Method: `PATCH`

Path: `/characters/:id`

Purpose: Update character by id.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID)

Request Body
- Any field from create character, optional.

Business Logic Flow
- Updates character and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Character updated successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
PATCH /characters/uuid
Authorization: Bearer <access_token>
Content-Type: application/json

{ "price": 10.5 }
```

Example Response
```json
{ "success": true, "message": "Character updated successfully", "data": { "id": "..." } }
```

## Endpoint: Delete Character
Method: `DELETE`

Path: `/characters/:id`

Purpose: Soft delete character.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID)

Business Logic Flow
- Soft deletes and invalidates caches.

Success Response Example
```json
{ "success": true, "message": "Character deleted successfully", "data": { "id": "..." } }
```

Error Response Example
```json
{ "statusCode": 404, "message": "Character not found", "error": "Not Found" }
```

Example Request
```http
DELETE /characters/uuid
Authorization: Bearer <access_token>
```

Example Response
```json
{ "success": true, "message": "Character deleted successfully", "data": { "id": "..." } }
```

## Endpoint: Purchase Character
Method: `POST`

Path: `/characters/:id/purchase`

Purpose: Purchase a character for a user and return selected-character payload.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID, character id)

Request Body
- `userId` (UUID, required)

Business Logic Flow
- Validates user and character.
- If already owned, returns current selected-character payload.
- Checks balance and deducts price.
- Creates ownership.
- If user has no selected character, auto-selects this one.
- Returns `{ selectedCharacter, nativeLanguage }`.

Success Response Example
```json
{
  "success": true,
  "message": "Character purchased successfully",
  "data": {
    "selectedCharacter": { "id": "..." },
    "nativeLanguage": "en"
  }
}
```

Error Response Example
```json
{ "statusCode": 400, "message": "Insufficient balance", "error": "Bad Request" }
```

Example Request
```http
POST /characters/uuid/purchase
Authorization: Bearer <access_token>
Content-Type: application/json

{ "userId": "uuid" }
```

Example Response
```json
{
  "success": true,
  "message": "Character purchased successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```

## Endpoint: Select Character
Method: `POST`

Path: `/characters/:id/select`

Purpose: Select a character. Free characters are auto-assigned.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `id` (UUID, character id)

Request Body
- `userId` (UUID, required)

Business Logic Flow
- Validates user and character.
- If owned, selects it.
- If not owned and price = 0, auto-creates ownership then selects.
- If not owned and price > 0, checks balance; throws if insufficient.
- Returns `{ selectedCharacter, nativeLanguage }`.

Success Response Example
```json
{
  "success": true,
  "message": "Character selected successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```

Error Response Example
```json
{ "statusCode": 400, "message": "Insufficient balance", "error": "Bad Request" }
```

Example Request
```http
POST /characters/uuid/select
Authorization: Bearer <access_token>
Content-Type: application/json

{ "userId": "uuid" }
```

Example Response
```json
{
  "success": true,
  "message": "Character selected successfully",
  "data": { "selectedCharacter": { "id": "..." }, "nativeLanguage": "en" }
}
```
