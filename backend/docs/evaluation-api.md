# Evaluation API

## Overview
This module provides evaluation endpoints for Learning, Speak, Roleplay, and Demo. Each endpoint uploads a WAV file, calls Azure Pronunciation Assessment, applies the existing formulas in `src/share/utils/evalution.utils.ts`, saves history, and updates profile level when applicable.

## Endpoints

### POST `/api/evaluation/learning`
Evaluate Learning step (Vocabulary, Grammar, Blank).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `stepType`: `vocabulary` | `grammar` | `blank` (required)
- `correctFirstTry`: number (required for `vocabulary`)
- `totalItems`: number (required for `vocabulary`)
- `fillBlankScore`: number (required for `grammar`)
- `ownExampleScore`: number (required for `grammar`)
- `completedSteps`: number (required for `blank`)
- `wordId`: number (optional)
- `language`: string (optional, default `en-US`)

### POST `/api/evaluation/speak`
Evaluate scripted Speak.

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `referenceText`: string (required)
- `wordId`: number (optional)
- `language`: string (optional)

### POST `/api/evaluation/roleplay`
Evaluate Roleplay (unscripted).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (required)
- `lessonId`: number (required)
- `language`: string (optional)

### POST `/api/evaluation/demo`
Evaluate Demo (unscripted).

**Multipart form-data**
- `file`: WAV audio (required)
- `userId`: string (optional)
- `language`: string (optional)

### GET `/api/evaluation/history`
Query evaluation history with filters.

**Query params**
- `userId`: string (optional)
- `lessonId`: number (optional)
- `evaluationType`: `LEARNING` | `SPEAK` | `ROLEPLAY` | `DEMO` (optional)
- `page`, `limit`, `sortBy`, `sortOrder`

### GET `/api/evaluation/history/:id`
Get a history item by id.

### GET `/api/evaluation/history/summary`
Get lesson evaluation summary by `userId` and `lessonId`.

## Environment
Set:
- `AZURE_SPEECH_KEY`
- `AZURE_SPEECH_REGION`

## Curl Examples

### Learning (Vocabulary)
```bash
curl --location 'http://localhost:3000/api/evaluation/learning' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'stepType="vocabulary"' \
--form 'correctFirstTry="3"' \
--form 'totalItems="5"' \
--form 'language="en-US"'
```

### Speak (Scripted)
```bash
curl --location 'http://localhost:3000/api/evaluation/speak' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'referenceText="Good morning."' \
--form 'language="en-US"'
```

### Roleplay (Unscripted)
```bash
curl --location 'http://localhost:3000/api/evaluation/roleplay' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'lessonId="1"' \
--form 'language="en-US"'
```

### Demo
```bash
curl --location 'http://localhost:3000/api/evaluation/demo' \
--header 'Authorization: Bearer your_token_here' \
--form 'file=@"/absolute/path/audio.wav"' \
--form 'userId="user_123"' \
--form 'language="en-US"'
```

### History List
```bash
curl --location 'http://localhost:3000/api/evaluation/history?userId=user_123&evaluationType=SPEAK&page=1&limit=10' \
--header 'Authorization: Bearer your_token_here'
```

### History Detail
```bash
curl --location 'http://localhost:3000/api/evaluation/history/<history_id>' \
--header 'Authorization: Bearer your_token_here'
```

### Lesson Summary
```bash
curl --location 'http://localhost:3000/api/evaluation/history/summary?userId=user_123&lessonId=1' \
--header 'Authorization: Bearer your_token_here'
```
