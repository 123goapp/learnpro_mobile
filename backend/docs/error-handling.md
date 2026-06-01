# Error Handling

## HTTP Status Codes Used
- `400 Bad Request` for invalid business inputs (e.g., insufficient balance, already exists).
- `401 Unauthorized` for missing/invalid auth headers.
- `403 Forbidden` for invalid API key or expired timestamp (API key guard).
- `404 Not Found` for missing resources.
- `422 Unprocessable Entity` for validation errors.

## Validation Errors (422)
The global `ValidationPipe` returns a structured error object:
```json
{
  "status": 422,
  "errors": {
    "fieldName": "validation message"
  }
}
```

Example:
```json
{
  "status": 422,
  "errors": {
    "email": "email must be an email"
  }
}
```

## Standard HttpException Errors
For many endpoints, services throw `BadRequestException`, `NotFoundException`, or `UnauthorizedException`. NestJS returns:
```json
{
  "statusCode": 400,
  "message": "User not found",
  "error": "Bad Request"
}
```

## API Key Guard Errors
When the API key guard fails:
- Missing headers: `401` with `Missing authorization headers`
- Timestamp expired: `403` with `Time stamps over`
- Invalid key: `403` with `Key is invalid`

## Notes
A global exception filter exists at `src/common/filters/global-exception.filter.ts` but is currently commented out in `src/main.ts`. If it is enabled, error responses would follow a different structure:
```json
{
  "success": false,
  "statusCode": 400,
  "message": "...",
  "timestamp": "...",
  "path": "/path"
}
```
