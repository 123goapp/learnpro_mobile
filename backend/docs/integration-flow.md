# Integration Flow (App)

## Authentication
1. Login by device: `POST /auth/login/device`.
2. Or login by social token: `POST /auth/login/social`.
3. Store `accessToken` and `refreshToken`.
4. Use `Authorization: Bearer <accessToken>` on protected endpoints.
5. When access token expires, call `POST /auth/refresh` with the refresh token.
6. Logout current session using `POST /auth/logout`.

## User Onboarding
1. Fetch combined profile + survey: `GET /users/{id}/survey` (returns `{ profile, survey }`).
2. Update profile + survey in a single call: `PATCH /surveys/{id}` (combined update).

## Character Selection and Purchase
1. Fetch character list: `GET /characters` (public).
2. Select a character: `POST /characters/{id}/select`. Free characters (price = 0) are auto-assigned. Response includes `{ selectedCharacter, nativeLanguage }`.
3. Purchase a character: `POST /characters/{id}/purchase`. Response includes `{ selectedCharacter, nativeLanguage }`.

## Learning and Progress (API Key Guard)
1. For learning content and progress tracking, include headers: `key`, `timestamps`, and optional `guard=admin`.
2. Use `GET /learning` or `GET /learning/all` for lessons.
3. Use `POST /progress/create/message` and `POST /progress-learning-history/question` to store learning progress.
4. Use `POST /speak/progress` to save practice audio (does not finalize the word).
5. Use `POST /speak/progress/next` to finalize a word as learned.
6. Use `GET /history/user/:userId/lesson/:lessonId` to retrieve lesson summary progress across Learning/Speak/Roleplay.
7. Use `GET /learning/resume` or `GET /roleplay-livekit/resume` when recovering from timeout or network loss.

## Notes
- `GET /users/{id}/selected-character` includes `nativeLanguage`.
- `GET /users/{id}/profile` remains available for backward compatibility.
- `PATCH /profiles/user/{userId}` remains available for backward compatibility.
