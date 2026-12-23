# Test Module — Admin & User API Flows

This document explains the Practice Tests module (mock tests, daily quizzes, PYQ papers, sections, questions, solved-paper questions, attempts, solutions, bookmarks and stats) for both **Admin** and **User** flows, including the exact order of API calls.

Related docs:
- [TEST_API.md](./TEST_API.md) — detailed user response shapes and examples.
- [ADMIN_API.md](./ADMIN_API.md) — admin CRUD request/response bodies.
- [AUTH_OTP_API.md](./AUTH_OTP_API.md) — user authentication.
- [course.md](./course.md) / [payment.md](./payment.md) — course and payment modules.

## Base Paths & Authentication

| Area | Base path | Authentication |
| --- | --- | --- |
| User/public test APIs | `/api/v1/test` | Public list/detail: optional user Bearer; attempts/bookmarks/stats: user Bearer |
| Admin test APIs | `/api/v1/admin` | Admin Bearer token + permission `test:manage` |
| User auth APIs | `/api/v1/auth` | Login/signup public; logout/refresh Bearer |
| Admin auth API | `/api/v1/admin/auth` | `POST /login` public; other routes admin Bearer |

- User token: `POST /api/v1/auth/login/email` (verified account logs in directly) or `POST /api/v1/auth/verify/email` after signup.
- Admin token: `POST /api/v1/admin/auth/login`, then `Authorization: Bearer <adminAccessToken>`.
- Admin tokens are rejected on user test routes (`401`); user tokens are rejected on admin routes.
- Response envelope: `{ "success": boolean, "code": number, "msg": string, "data": object }`. Errors omit `data`.
- Only tests with `status: "PUBLISHED"` are visible to users. `DRAFT` and `ARCHIVED` tests are admin-only.
- Admin test routes require permission `test:manage`, which both `ADMIN` and `SUPER_ADMIN` roles have.

---

## Admin Flow — Create & Manage Tests

### API call order (summary)

```text
1.  POST   /api/v1/admin/auth/login
              └─ returns adminAccessToken
2.  GET    /api/v1/admin/tests                            [optional inspect/list; test:manage]
3.  POST   /api/v1/admin/tests                            [test:manage]
              └─ creates test container, returns test.id, slug
                 (status defaults to PUBLISHED; pass "status": "DRAFT" to build first)
4.  POST   /api/v1/admin/tests/:testId/sections           [test:manage]
              └─ returns section.id (needed before questions)
5.  POST   /api/v1/admin/tests/:testId/questions          [test:manage]
              └─ body.sectionId required; returns question.id
6.  POST   /api/v1/admin/tests/:testId/solved-questions   [test:manage, PYQ papers only]
              └─ optional solved-paper subjective questions
7.  PATCH  /api/v1/admin/tests/:testId                    [test:manage]
              └─ body { "status": "PUBLISHED" } if created as DRAFT
8.  GET    /api/v1/admin/tests/:testId                    [test:manage]
              └─ verify test bundle: sections, questions, solved-paper questions, attemptsCount
9.  GET    /api/v1/admin/test-attempts?testId=&userId=    [test:manage]
    GET    /api/v1/admin/test-attempts/:attemptId         [test:manage]
    DELETE /api/v1/admin/test-attempts/:attemptId         [test:manage]
```

### Admin sequence diagram

```mermaid
sequenceDiagram
    participant Admin as Admin Client
    participant API as Backend API

    Admin->>API: POST /api/v1/admin/auth/login
    API-->>Admin: adminAccessToken
    Admin->>API: POST /api/v1/admin/tests (optionally status DRAFT)
    API-->>Admin: testId + slug
    Admin->>API: POST /api/v1/admin/tests/:testId/sections
    API-->>Admin: sectionId
    Admin->>API: POST /api/v1/admin/tests/:testId/questions
    API-->>Admin: questionId
    Admin->>API: POST /api/v1/admin/tests/:testId/solved-questions (PYQ optional)
    Admin->>API: PATCH /api/v1/admin/tests/:testId {status: PUBLISHED}
    Admin->>API: GET /api/v1/admin/tests/:testId
    API-->>Admin: full test bundle
    Admin->>API: GET /api/v1/admin/test-attempts?testId=...
    Admin->>API: DELETE /api/v1/admin/test-attempts/:attemptId (if needed)
```

### Step-by-step details

1. **Admin login** — `POST /api/v1/admin/auth/login`

   ```json
   { "email": "admin@example.com", "password": "Admin@1234" }
   ```

   Use `data.accessToken` as `Authorization: Bearer <adminAccessToken>`.

2. **List/inspect existing tests (optional)** — `GET /api/v1/admin/tests`

   Query: `search`, `type` (`tests`/`quiz`/`pyq`), `status` (`DRAFT`/`PUBLISHED`/`ARCHIVED`), `subject`, `year`, `page` (default 1), `limit` (default 20, max 100). Returns all statuses with sections, question counts, total marks and attempt counts. `GET /api/v1/admin/tests/:testId` returns `{ test, questions[], solvedPaperQuestions[], attemptsCount }`.

3. **Create the test container** — `POST /api/v1/admin/tests`

   Required: `type` (`tests` | `quiz` | `pyq`), `title`, `subject`, `durationMinutes` (`1..1440`).

   ```json
   {
     "type": "tests",
     "title": "Class 10 Science Full Syllabus Mock Test #04",
     "subject": "Science",
     "durationMinutes": 45,
     "positiveMarks": 4,
     "negativeMarks": 1,
     "status": "DRAFT"
   }
   ```

   Optional fields: `slug` (auto-generated from title when omitted; must be unique), `description`, `year`, `chapter`, `xpReward` (`0..100000`), `badgeLabel`, `isHighlighted`, `instructions[]`, `displayOrder`. Defaults: `positiveMarks: 4`, `negativeMarks: 1`, `status: "PUBLISHED"`, `isHighlighted: false`, `instructions: []`. **Save returned `id` as `:testId`.**

4. **Create sections** — `POST /api/v1/admin/tests/:testId/sections`

   Required: `name` (unique within the test). Optional: `displayOrder`. Returns `section.id`. Sections are required before questions.

   Update/delete: `PATCH /api/v1/admin/tests/:testId/sections/:sectionId`, `DELETE /api/v1/admin/tests/:testId/sections/:sectionId` (deleting a section soft-deletes all its questions).

5. **Add MCQs/questions** — `POST /api/v1/admin/tests/:testId/questions`

   Required: `sectionId` (must belong to the test), `question`, `options` (exactly **4** strings), `correctIndex` (`0..3`). Optional: `explanation`, `topperTimeSec`, `displayOrder`.

   ```json
   {
     "sectionId": "<section-uuid>",
     "question": "A particle starts from rest and accelerates at 2 m/s² for 5 s. Distance travelled?",
     "options": ["25 m", "50 m", "100 m", "20 m"],
     "correctIndex": 1,
     "explanation": "s = ut + 1/2 at² = 0 + 1/2 × 2 × 25 = 25 m",
     "topperTimeSec": 22
   }
   ```

   Update/delete: `PATCH /api/v1/admin/tests/:testId/questions/:questionId` (can also move to another section via `sectionId`), `DELETE /api/v1/admin/tests/:testId/questions/:questionId`.

6. **Add solved-paper questions (PYQ papers)** — `POST /api/v1/admin/tests/:testId/solved-questions`

   Required: `section`, `marks` (`1..1000`), `question`, `answer`. Optional: `steps[]` (max 100), `displayOrder`.

   Update/delete: `PATCH /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId`, `DELETE /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId`.

7. **Publish the test** — `PATCH /api/v1/admin/tests/:testId`

   If created with `"status": "DRAFT"`, send `{ "status": "PUBLISHED" }`. `PUT /api/v1/admin/tests/:testId` replaces the core test fields (same body contract as create) while keeping existing sections and questions. `DELETE /api/v1/admin/tests/:testId` soft-deletes the test and cascades soft deletion to its sections, questions and solved-paper questions.

8. **Verify the test bundle** — `GET /api/v1/admin/tests/:testId` returns test metadata, sections with question counts, all questions with correct answers/explanations, solved-paper questions and `attemptsCount`.

9. **Manage user attempts** — all require `test:manage`:

   - `GET /api/v1/admin/test-attempts?testId=&userId=&page=&limit=` — list attempts across users with filters.
   - `GET /api/v1/admin/test-attempts/:attemptId` — get one attempt (includes `userId` and all score fields).
   - `DELETE /api/v1/admin/test-attempts/:attemptId` — soft-delete an attempt record.

### Admin endpoint reference

All paths below are relative to `/api/v1/admin` and require permission `test:manage`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/tests` | List tests in all statuses |
| `GET` | `/tests/:testId` | Get full test bundle |
| `POST` | `/tests` | Create test container |
| `PATCH` | `/tests/:testId` | Partially update test (including status) |
| `PUT` | `/tests/:testId` | Replace core test fields (keeps sections/questions) |
| `DELETE` | `/tests/:testId` | Soft-delete test + sections + questions + solved questions |
| `POST` | `/tests/:testId/sections` | Create section |
| `PATCH` | `/tests/:testId/sections/:sectionId` | Rename/reorder section |
| `DELETE` | `/tests/:testId/sections/:sectionId` | Soft-delete section + its questions |
| `POST` | `/tests/:testId/questions` | Create MCQ question |
| `PATCH` | `/tests/:testId/questions/:questionId` | Update/move question |
| `DELETE` | `/tests/:testId/questions/:questionId` | Soft-delete question |
| `POST` | `/tests/:testId/solved-questions` | Create solved-paper question |
| `PATCH` | `/tests/:testId/solved-questions/:solvedQuestionId` | Update solved-paper question |
| `DELETE` | `/tests/:testId/solved-questions/:solvedQuestionId` | Soft-delete solved-paper question |
| `GET` | `/test-attempts` | List attempts across users |
| `GET` | `/test-attempts/:attemptId` | Get one attempt |
| `DELETE` | `/test-attempts/:attemptId` | Soft-delete attempt |

---

## User Flow — Browse, Attempt, Review & Bookmark

### API call order (summary)

```text
1.  GET    /api/v1/test/tests
              └─ public list; optional user Bearer token adds attempted + lastAttempt
2.  GET    /api/v1/test/tests/:testIdOrSlug
              └─ public details: instructions, sections, questions[], solvedPaperQuestions[]
                 (use question UUIDs from questions[] for the attempt)
3.  POST   /api/v1/auth/login/email
              └─ returns user accessToken (new user: POST /auth/signup/email → POST /auth/verify/email)
4.  POST   /api/v1/test/tests/:testIdOrSlug/attempts        [Bearer user]
              └─ submit answers; server scores; returns 201 attemptId + scorecard
5.  GET    /api/v1/test/attempts?testId=&page=&limit=       [Bearer user]
              └─ attempt history (newest first)
6.  GET    /api/v1/test/attempts/:attemptId                 [Bearer user]
              └─ scorecard + related test summary
7.  GET    /api/v1/test/attempts/:attemptId/solutions       [Bearer user]
              └─ attempted test with correctIndex, explanations, solvedPaperQuestions
8.  GET    /api/v1/test/bookmarks                           [Bearer user]
              └─ { questionIds[] }
    POST   /api/v1/test/questions/:questionId/bookmark      [Bearer user]
              └─ toggle bookmark (true/false)
    DELETE /api/v1/test/questions/:questionId/bookmark      [Bearer user]
              └─ idempotently remove bookmark
9.  GET    /api/v1/test/stats                               [Bearer user]
```

### User sequence diagram

```mermaid
sequenceDiagram
    participant U as User App
    participant API as Backend API

    U->>API: GET /api/v1/test/tests (optional Bearer)
    API-->>U: published tests + attempted/lastAttempt
    U->>API: GET /api/v1/test/tests/:testIdOrSlug (optional Bearer)
    API-->>U: instructions, sections, questions[], solvedPaperQuestions[]
    U->>API: POST /api/v1/auth/login/email
    API-->>U: user accessToken
    U->>API: POST /api/v1/test/tests/:testIdOrSlug/attempts (Bearer)
    API-->>U: 201 attempt scorecard + attemptId
    U->>API: GET /api/v1/test/attempts (Bearer)
    API-->>U: attempt history + pagination
    U->>API: GET /api/v1/test/attempts/:attemptId (Bearer)
    API-->>U: scorecard + test summary
    U->>API: GET /api/v1/test/attempts/:attemptId/solutions (Bearer)
    API-->>U: answers + explanations
    U->>API: POST/DELETE /api/v1/test/questions/:questionId/bookmark (Bearer)
    U->>API: GET /api/v1/test/bookmarks (Bearer)
    U->>API: GET /api/v1/test/stats (Bearer)
```

### Step-by-step details

1. **List published tests (no login required)** — `GET /api/v1/test/tests`

   Query: `search` (title, subject, description, chapter, badge), `type` (`tests` | `quiz` | `pyq`), `subject`, `year`, `highlighted` (boolean), `page` (default 1, max 10000), `limit` (default 20, max 50). Returns `{ tests[], pagination }`. When a valid user Bearer token is provided, each test also includes `attempted` and `lastAttempt` (`id`, `score`, `totalMarks`, `accuracyPercent`, `submittedAt`). Invalid optional tokens are ignored as unauthenticated.

2. **Get test details** — `GET /api/v1/test/tests/:testIdOrSlug`

   Accepts test UUID or slug. Returns list fields plus `questions[]` (each with `id`, `sectionId`, `section`, `question`, `options`, `correctIndex`, `explanation`, `topperTimeSec`), `solvedPaperQuestions[]` for PYQ papers, and `lastAttempt` when authenticated. `questions[].id` values are the keys expected in the attempt `answers` map. Only `PUBLISHED` tests are returned (`404` otherwise).

3. **Authenticate** — `POST /api/v1/auth/login/email` (verified accounts get tokens directly). Send `Authorization: Bearer <accessToken>` for all attempt/bookmark/stats endpoints. Admin tokens are rejected (`401`).

4. **Submit an attempt** — `POST /api/v1/test/tests/:testIdOrSlug/attempts` (Bearer user)

   ```json
   {
     "answers": {
       "<question-uuid-1>": 1,
       "<question-uuid-2>": 0
     },
     "reviewIds": ["<question-uuid-1>"],
     "timeTakenSec": 1234
   }
   ```

   - `answers` maps `questionId -> chosen option index (0..3)`. Questions omitted from `answers` are counted as skipped.
   - `reviewIds` is optional; every ID must belong to the test.
   - `timeTakenSec` optional integer `0..86400`.
   - Unknown question IDs in `answers` or `reviewIds` return `400`. A test with no questions returns `400`. Non-published/non-existent test returns `404`.
   - Server scoring:
     - raw `correctCount`, `wrongCount`, `skippedCount`
     - `score = correctCount × positiveMarks − wrongCount × negativeMarks` (can be negative)
     - `accuracyPercent = round(correct / (correct + wrong) × 100)` (0 if nothing attempted)
     - `subjectBreakdown` grouped by section name in section order
     - `totalMarks = questionCount × positiveMarks`
   - Returns `201` with the attempt scorecard (`id` = `attemptId`, `testId`, `title`, `type`, `score`, `totalMarks`, counts, `accuracyPercent`, `timeTakenSec`, `submittedAt`, `answers`, `reviewIds`, `subjectBreakdown`).

5. **Attempt history** — `GET /api/v1/test/attempts?testId=&page=&limit=` (Bearer user)

   Returns the authenticated user's attempts, newest first, with `{ attempts[], pagination }`. `limit` max 50. Optional `testId` filters to one test.

6. **Get one attempt** — `GET /api/v1/test/attempts/:attemptId` (Bearer user)

   Returns `{ attempt, test }` (test summary may be `null`). Only the owner's attempt is accessible; otherwise `404`.

7. **Get solutions** — `GET /api/v1/test/attempts/:attemptId/solutions` (Bearer user)

   Returns `{ attempt, test }` where `test` is the full test detail including `questions[].correctIndex`, `explanation` and `solvedPaperQuestions[]` for review mode. Owner-only (`404` otherwise).

8. **Bookmarks** (Bearer user)

   - `GET /api/v1/test/bookmarks` → `{ "questionIds": ["<uuid>", ...] }`, newest first; soft-deleted questions excluded.
   - `POST /api/v1/test/questions/:questionId/bookmark` → toggles bookmark. Returns `{ "questionId", "bookmarked": true | false }`. The question must belong to a published test (`404` otherwise).
   - `DELETE /api/v1/test/questions/:questionId/bookmark` → idempotently removes bookmark. Returns `{ "questionId", "bookmarked": false }`.

9. **Practice stats** — `GET /api/v1/test/stats` (Bearer user)

   Returns:

   ```json
   {
     "totalAttempts": 12,
     "quizStreakDays": 3,
     "totalXp": 150,
     "quizzesCompleted": 3,
     "bookmarkedQuestionsCount": 5
   }
   ```

   - `totalXp`: sum of each distinct completed quiz test's `xpReward` (falls back to `50` when null).
   - `quizStreakDays`: consecutive UTC days with at least one quiz attempt, allowing today or yesterday as the anchor.
   - `quizzesCompleted`: distinct `quiz`-type tests attempted.
   - `bookmarkedQuestionsCount`: active bookmarks on non-deleted questions.

### User endpoint reference

All paths below are relative to `/api/v1/test`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/tests` | Optional user Bearer | List published tests/quizzes/PYQs |
| `GET` | `/tests/:testIdOrSlug` | Optional user Bearer | Get test instructions, questions and solutions data |
| `POST` | `/tests/:testIdOrSlug/attempts` | User Bearer | Submit and server-score an attempt (`201`) |
| `GET` | `/attempts` | User Bearer | List my attempt history |
| `GET` | `/attempts/:attemptId` | User Bearer | Get one attempt scorecard |
| `GET` | `/attempts/:attemptId/solutions` | User Bearer | Get attempt with correct answers/explanations |
| `GET` | `/bookmarks` | User Bearer | List my bookmarked question IDs |
| `POST` | `/questions/:questionId/bookmark` | User Bearer | Toggle a question bookmark |
| `DELETE` | `/questions/:questionId/bookmark` | User Bearer | Remove a question bookmark |
| `GET` | `/stats` | User Bearer | Get practice stats (attempts, streak, XP, bookmarks) |

### Access rules and errors for user test APIs

- Public tests/detail endpoints accept a valid user token optionally; admin tokens and invalid/expired tokens are treated as unauthenticated.
- Attempts/bookmarks/stats require a valid active user session; missing/invalid tokens return `401`.
- Unknown/out-of-range IDs return `400` or `404`; schema validation errors return `422`.
- Only `PUBLISHED` tests are visible and attemptable by users; `DRAFT`/`ARCHIVED` tests return `404` on public/user routes.
- Attempts, solutions and admin attempt deletion only find non-deleted records; deleted attempts return `404`.
