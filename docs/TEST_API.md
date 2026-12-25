# Practice Tests API Documentation

Base path: `/api/v1/test`

These endpoints power the mobile `Practice & Tests` screens (mock tests, daily quiz, PYQ papers, attempts, solutions, bookmarks and stats). They mirror the existing frontend `PracticeItem` / `TestAttemptRecord` shapes used by `src/data/testsData.ts` and `store/useTestsStore.ts`.

All responses use the standard envelope:

```json
{
  "success": true,
  "code": 200,
  "msg": "Tests retrieved successfully",
  "data": {}
}
```

Errors use the same envelope without `data`:

```json
{
  "success": false,
  "code": 404,
  "msg": "Test not found"
}
```

- `201` for attempts; `200` for reads/bookmarks.
- Validation errors return `422`; unknown/out-of-range ids return `400`/`404`.
- JSON body endpoints expect `Content-Type: application/json`.
- `GET /test/tests` and `GET /test/tests/:testIdOrSlug` accept an optional user Bearer token. When present, each item includes `attempted` and `lastAttempt`; `GET` detail includes `lastAttempt`. Invalid/expired optional tokens are simply treated as unauthenticated.
- Protected endpoints require a normal user access token (`Authorization: Bearer <accessToken>` from `/api/v1/auth/login/email`). Admin tokens are rejected with `401`.

## Endpoint Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/test/tests` | Optional | List published tests, quizzes and PYQ papers |
| `GET` | `/test/tests/:testIdOrSlug` | Optional | Get test instructions, sections, questions and solved paper |
| `POST` | `/test/tests/:testIdOrSlug/attempts` | User | Submit an attempt; server scores it |
| `GET` | `/test/attempts` | User | List my attempt history |
| `GET` | `/test/attempts/:attemptId` | User | Get one attempt scorecard |
| `GET` | `/test/attempts/:attemptId/solutions` | User | Get attempted test with correct answers and explanations |
| `GET` | `/test/bookmarks` | User | List my bookmarked question ids |
| `POST` | `/test/questions/:questionId/bookmark` | User | Toggle a question bookmark |
| `DELETE` | `/test/questions/:questionId/bookmark` | User | Remove a question bookmark |
| `GET` | `/test/stats` | User | Attempt, streak, XP and bookmark stats |

## List Tests

`GET /api/v1/test/tests`

Query params:

| Param | Type | Notes |
| --- | --- | --- |
| `search` | string | Matches title, subject, description, chapter or badge |
| `type` | `tests` \| `quiz` \| `pyq` | Practice category |
| `subject` | string | Case-insensitive subject match (`Science`, `Maths`, `SST`) |
| `year` | string | PYQ year (`2023`, `2024`, `2025`) |
| `highlighted` | boolean | Only highlighted items when `true` |
| `page` | integer | Default `1`, max `10000` |
| `limit` | integer | Default `20`, max `50` |

Response `data`:

```json
{
  "tests": [
    {
      "id": "uuid",
      "slug": "mock-sci-04",
      "type": "tests",
      "title": "Class 10th Science Full Syllabus Mock Test #04",
      "subject": "Science",
      "description": "",
      "durationMinutes": 45,
      "questionsCount": 8,
      "totalMarks": 32,
      "positiveMarks": 4,
      "negativeMarks": 1,
      "year": "2024",
      "chapter": "Full Paper",
      "xpReward": 50,
      "badgeLabel": "AVAILABLE NOW",
      "isHighlighted": false,
      "sections": [
        { "name": "Physics", "count": 3 },
        { "name": "Chemistry", "count": 3 },
        { "name": "Biology", "count": 2 }
      ],
      "instructions": ["Timer starts immediately after tapping Start Test Now."],
      "attempted": true,
      "lastAttempt": {
        "id": "uuid",
        "score": 28,
        "totalMarks": 32,
        "accuracyPercent": 87,
        "submittedAt": "2026-12-21T09:30:00.000Z"
      }
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 8,
    "totalPages": 1,
    "hasNext": false,
    "hasPrev": false
  }
}
```

When unauthenticated, `attempted` is `false` and `lastAttempt` is `null`. Optional fields (`year`, `chapter`, `xpReward`) are omitted when not set on the test. `totalMarks` is `questionsCount * positiveMarks`.

## Get Test Details

`GET /api/v1/test/tests/:testIdOrSlug`

`:testIdOrSlug` accepts the test UUID or slug (for example `mock-sci-04`). Only `PUBLISHED` tests are returned; drafts/archived/deleted return `404`.

Response `data` contains the list fields plus:

```json
{
  "questions": [
    {
      "id": "uuid",
      "testId": "uuid",
      "sectionId": "uuid",
      "section": "Physics",
      "question": "A particle starts from rest ...",
      "options": ["25 m", "50 m", "100 m", "20 m"],
      "correctIndex": 1,
      "explanation": "Using s = ut + 1/2 at^2 ...",
      "topperTimeSec": 22
    }
  ],
  "solvedPaperQuestions": [
    {
      "id": "uuid",
      "section": "Sec A: 1M MCQ",
      "marks": 1,
      "question": "Which phenomenon always results in a cooling effect?",
      "answer": "(b) Evaporation",
      "steps": ["Surface molecules absorb latent heat ..."]
    }
  ],
  "lastAttempt": null
}
```

`questions` are ordered by section order then question display order. `solvedPaperQuestions` are only present for PYQ papers that have them. Includes `correctIndex` and `explanation` because the quiz UI does instant answer checking and the solutions screen runs client-side filtering.

## Submit Attempt

`POST /api/v1/test/tests/:testIdOrSlug/attempts` — requires user Bearer token.

Body:

```json
{
  "answers": {
    "question-uuid-1": 1,
    "question-uuid-2": 0
  },
  "reviewIds": ["question-uuid-1"],
  "timeTakenSec": 1234
}
```

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `answers` | object | yes | Map of `questionId -> chosen option index (0..3)`; omitted questions count as skipped |
| `reviewIds` | uuid[] | no | Question ids marked for review; must belong to the test |
| `timeTakenSec` | integer | no | `0..86400`, stored as supplied |

Scoring rules match the frontend store:

- `correctCount`, `wrongCount` and `skippedCount` are raw question counts
- `score = correctCount * positiveMarks - wrongCount * negativeMarks` (can be negative)
- `accuracyPercent = round(correct / (correct + wrong) * 100)` (skipped excluded; `0` when nothing attempted)
- `subjectBreakdown` is grouped by section name in section order.

Unknown question ids in `answers` or `reviewIds` return `400`. A test with no questions returns `400`.

Response `201`:

```json
{
  "id": "uuid",
  "testId": "uuid",
  "title": "Class 10th Science Full Syllabus Mock Test #04",
  "type": "tests",
  "score": 31,
  "totalMarks": 32,
  "correctCount": 8,
  "wrongCount": 1,
  "skippedCount": 0,
  "accuracyPercent": 89,
  "timeTakenSec": 1234,
  "submittedAt": "2026-12-21T09:30:00.000Z",
  "answers": { "question-uuid-1": 1 },
  "reviewIds": ["question-uuid-1"],
  "subjectBreakdown": [
    { "subject": "Physics", "correct": 3, "total": 3, "accuracy": 100 }
  ]
}
```

## Attempt History, Result and Solutions

`GET /api/v1/test/attempts?testId=&page=&limit=` returns `{ attempts: Attempt[], pagination }`, newest first. `limit` max `50`.

`GET /api/v1/test/attempts/:attemptId` returns `{ attempt: Attempt, test: TestSummary | null }` for the authenticated owner only (`404` otherwise).

`GET /api/v1/test/attempts/:attemptId/solutions` returns `{ attempt: Attempt, test: TestDetail }` with `questions[].correctIndex`, `explanation` and `solvedPaperQuestions` so the solutions screen can render review mode and filters.

## Bookmarks

- `POST /api/v1/test/questions/:questionId/bookmark` — toggles. Returns `{ "questionId": "uuid", "bookmarked": true | false }`. Question must belong to a published test (`404` otherwise).
- `DELETE /api/v1/test/questions/:questionId/bookmark` — idempotently removes. Returns `{ "questionId": "uuid", "bookmarked": false }`.
- `GET /api/v1/test/bookmarks` — returns `{ "questionIds": ["uuid", ...] }`, newest first. Soft-deleted questions are excluded.

## Practice Stats

`GET /api/v1/test/stats`

```json
{
  "totalAttempts": 12,
  "quizStreakDays": 3,
  "totalXp": 150,
  "quizzesCompleted": 3,
  "bookmarkedQuestionsCount": 5
}
```

- `totalXp`: sum of `xpReward` (fallback `50`) for each distinct quiz test completed.
- `quizStreakDays`: consecutive UTC days with at least one quiz attempt, allowing today or yesterday as the streak anchor.
- `bookmarkedQuestionsCount`: active bookmarks pointing to non-deleted questions.

## Seed Data

The frontend dummy practice data was copied to `src/databases/postgres/seeds/test/data.ts` and seeded into the local DB (8 tests, 14 sections, 36 questions, 10 solved-paper questions). To seed a fresh database after applying the `test_module` migration:

```bash
bun run src/databases/postgres/seeds/test/index.ts
```

The seeder is idempotent by test `slug` (the original frontend ids, e.g. `mock-sci-04`, are used as slugs).

## Admin CRUD

Admin management of tests, sections, questions, solved-paper questions and attempts lives in `src/x/test/admin/` and is documented in [ADMIN_API.md](./ADMIN_API.md). Admin endpoints require `test:manage` and use the `/api/v1/admin` base path.
