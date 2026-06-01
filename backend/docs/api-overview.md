# API Overview

## Base Path
The application sets a global prefix from `API_PREFIX` (env). If empty, routes are root-level. If set to `api`, then every route is prefixed with `/api`.

## Response Formats
There are two active response schemas:

1. Standard API wrapper (most CRUD modules):
```json
{
  "success": true,
  "message": "Fetched successfully",
  "data": {}
}
```

2. Learning/History/Roleplay/Clap response schema:
```json
{
  "message": "Success",
  "code": 200,
  "data": {}
}
```

## Pagination
List endpoints that use `PaginationQueryDto` accept:
- `page` (number, default `1`)
- `limit` (number, default `10`, max `100`)
- `search` (string, optional)
- `sortBy` (string, default `createdAt`)
- `sortOrder` (`ASC` or `DESC`, default `DESC`)

Paginated response format:
```json
{
  "success": true,
  "message": "Fetched successfully",
  "data": {
    "items": [],
    "meta": {
      "page": 1,
      "limit": 10,
      "totalItems": 100,
      "totalPages": 10,
      "hasNextPage": true,
      "hasPreviousPage": false
    }
  }
}
```

## Common Headers
Depending on the module, endpoints require one of the following:
- JWT bearer authentication: `Authorization: Bearer <access_token>`
- API key guard: `guard`, `key`, `timestamps` headers
- Optional language header: `x-native-language` (used by Learning endpoints)

See `docs/authentication.md` for exact rules.

## Validation
Validation uses a global `ValidationPipe` with `transform: true`. Validation errors return HTTP `422` with a structured error payload (see `docs/error-handling.md`).
