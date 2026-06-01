# Payment API

Base path: `/payments`

> Note: Payment status is client-driven in this architecture. The backend does not verify receipts or call any payment provider.

## Endpoint: Update User Payment Status
Method: `PATCH`

Path: `/payments/user/:userId/status`

Purpose: Update a user's payment/subscription status from the client app.

Auth: Protected (JWT Bearer)

Required Headers
- `Authorization: Bearer <access_token>`

Path Params
- `userId` (UUID)

Request Body
- `status` (enum `PaymentStatus`, required)
  - `FREE`
  - `FREE_TRIAL`
  - `PAID`

Behavior
- Validates input.
- Finds the user by id.
- Updates `paymentStatus` and `paymentUpdatedAt` using server time.
- Returns the updated payment info.

Success Response Example
```json
{
  "success": true,
  "message": "Payment status updated successfully",
  "data": {
    "userId": "uuid",
    "paymentStatus": "PAID",
    "paymentUpdatedAt": "2026-04-10T10:00:00.000Z"
  }
}
```

Error Response Example
```json
{
  "statusCode": 404,
  "message": "User not found",
  "error": "Not Found"
}
```

Example Request
```http
PATCH /payments/user/uuid/status
Authorization: Bearer <access_token>
Content-Type: application/json

{ "status": "PAID" }
```
