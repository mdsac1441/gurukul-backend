# Live Classroom Module — Development & API Guide

> **Module code:** `src/x/live/`  
> **Schema:** `src/databases/postgres/schema/live/`  
> **Migration:** `drizzle/20261227090000_live_module/migration.sql`  
> **Mounted routes:** 84 total — 50 admin, 21 student, 13 faculty  
> **Last verified:** 2026-12-27

This document explains **who calls which API, when to call it, what it does, and the exact step-by-step flows** for the Live Classroom module (YouTube live classes, playback/attendance, chat, doubts, quizzes, feedback and recordings).

---

## Table of Contents

1. [Who Calls What](#1-who-calls-what)
2. [Common API Rules](#2-common-api-rules)
3. [Environment Variables](#3-environment-variables)
4. [YouTube Constraints (Read First)](#4-youtube-constraints-read-first)
5. [Database Tables & Migration](#5-database-tables--migration)
6. [Step-by-Step Flows](#6-step-by-step-flows)
7. [Admin API Reference (50 APIs)](#7-admin-api-reference-50-apis)
8. [Student API Reference (21 APIs)](#8-student-api-reference-21-apis)
9. [Faculty API Reference (13 APIs)](#9-faculty-api-reference-13-apis)
10. [Payload & Response Examples](#10-payload--response-examples)
11. [Attendance, Playback & Quiz Rules](#11-attendance-playback--quiz-rules)
12. [Rate Limits](#12-rate-limits)
13. [Errors & Troubleshooting](#13-errors--troubleshooting)
14. [Developer Commands & Tests](#14-developer-commands--tests)

---

## 1. Who Calls What

| Actor | Base path | Auth header | Access rule |
| --- | --- | --- | --- |
| **Admin** (dashboard/back-office) | `/api/v1/admin/live` | `Authorization: Bearer <adminAccessToken>` | Needs `live:manage`. Both `ADMIN` and `SUPER_ADMIN` have it. |
| **Student** (app/web) | `/api/v1/live` | `Authorization: Bearer <userAccessToken>` | Must have an **active course enrollment** checked on every request. |
| **Faculty** (faculty portal) | `/api/v1/live/faculty` | `Authorization: Bearer <userAccessToken>` | User must be active and linked to an active `live_session_faculty` assignment. Session APIs also require assignment to that specific session. |

### Where to get tokens

| Token | Obtained from |
| --- | --- |
| Admin access token | `POST /api/v1/admin/auth/login` |
| Student / Faculty user access token | Existing user auth flow (e.g. `POST /api/v1/auth/login/email` and email verification/OTP flow) |
| Playback token | Returned by `POST .../playback/authorize` (not the login JWT) |

### Important rules

- **Admin and user tokens are separate scopes.** Admin APIs reject user tokens; student/faculty APIs reject admin tokens.
- There is **no faculty role** in the existing auth schema. Faculty access is derived from `live_session_faculty` rows where `userId` is linked to the authenticated user. An admin must assign `userId` to the session (not only `facultyId`) for API access to work.
- Admin `source === "env"` (the shared environment admin) **cannot link Google or create app-managed YouTube broadcasts** because it has no database-backed user row. Reading live data and all other live admin APIs work.
- Google OAuth browser redirect is handled by the **frontend**. The frontend receives `code` + `state` and forwards them to the appropriate `/live/google/callback` API.

### Typical callers

| Caller | Calls |
| --- | --- |
| Admin dashboard | Session management, broadcast setup, scheduling, faculty assignment, quizzes, doubt/chat moderation, recording approval, attendance/feedback/quiz reports, Google linking |
| Student app/web | Course sessions, playback authorize/join/heartbeat/leave, chat, doubts, quizzes, feedback, course recordings |
| Faculty portal | Assigned sessions, attendance, doubts/replies, Google linking |
| Frontend OAuth callback page | Forwards Google redirect `code` + `state` to admin or faculty `POST /google/callback` |

---

## 2. Common API Rules

### Standard response envelope

Success:

```json
{
  "success": true,
  "code": 200,
  "msg": "Human readable message",
  "data": {}
}
```

Error:

```json
{
  "success": false,
  "code": 404,
  "msg": "What went wrong"
}
```

### Status codes

| Code | Meaning in this module |
| --- | --- |
| `200` | Read/update/action succeeded |
| `201` | Created (session, broadcast, faculty assignment, quiz, question, doubt reply, recording, chat message, doubt, quiz answer) |
| `400` | Invalid UUID/date/body/business value, option out of range, privacy mismatch |
| `401` | Missing/invalid JWT, invalid or expired playback token |
| `403` | Wrong role, inactive/missing enrollment, not assigned faculty, editing/deleting someone else's reply |
| `404` | Resource not found, hidden from this user, or unpublished quiz/session/recording |
| `409` | Invalid state transition, duplicate, already answered, private/non-embeddable video, playback session ended |
| `422` | Request schema validation failed |
| `429` | Rate limit exceeded or heartbeat sent too frequently |
| `503` | Google OAuth/encryption/YouTube credentials not configured |
| `504` | Google/YouTube request timed out |

### IDs, dates and pagination

- IDs are UUIDs. Course routes accept a course UUID **or** slug via `:courseIdOrSlug`.
- All timestamps are ISO-8601 UTC strings. Quiz/session timing is always computed from the **server clock**.
- Admin and faculty list queries accept `page` (default `1`, max `10000`) and `limit` (default `20`, max `100`).
- Soft-deleted resources disappear from student lists and return `404` where applicable.

---

## 3. Environment Variables

Add to `.env` (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `GOOGLE_OAUTH_CLIENT_ID` | Yes for Google linking | Google Cloud OAuth 2.0 client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Yes for Google linking | Google Cloud OAuth 2.0 client secret |
| `GOOGLE_OAUTH_REDIRECT_URI` | Yes for Google linking | Must exactly match an authorized redirect URI in Google Cloud Console. Frontend handles this redirect and forwards `code` + `state` to the callback API. |
| `GOOGLE_YOUTUBE_API_KEY` | Optional | Fallback for reading public/unlisted YouTube metadata when the acting user has no linked Google account. Cannot read private videos. |
| `LIVE_TOKEN_ENCRYPTION_KEY` | Strongly recommended | 32-byte key (64 hex chars or base64) for AES-256-GCM encryption of Google tokens. Falls back to `MFX_SECURE__KEYPAIR_PASSPHRASE` if unset. |
| `LIVE_PLAYBACK_TOKEN_TTL_SEC` | Optional | Playback token lifetime in seconds. Default `7200`; clamped to min `300`, max `86400`. |
| `MFX_SECURE__KEYPAIR_PASSPHRASE` | Existing server key | Used as fallback encryption key when `LIVE_TOKEN_ENCRYPTION_KEY` is unset. Playback/OAuth-state JWTs are signed with the existing Ed25519 `Access` key pair files in `src/configs/{dev,prod}/` (`JWT*Token*.pem`). |

Google OAuth scopes requested:

- `openid`
- `email`
- `profile`
- `https://www.googleapis.com/auth/youtube.force-ssl`

The linked Google account must have a YouTube channel with live streaming enabled.

---

## 4. YouTube Constraints (Read First)

The backend does **not** proxy video. Playback is rendered by the client using the YouTube embed URL. The backend enforces the real YouTube rules and never fakes playback support.

| Situation | Backend behavior |
| --- | --- |
| YouTube video is **PRIVATE** | Cannot be embedded for enrolled students. Saved/updated with `playbackSupported=false` and an explicit `playbackUnavailableReason`. Cannot be scheduled, started, approved as a recording, or played. |
| Video has **embedding disabled** | Same as above — `playbackSupported=false`, playback blocked with reason. |
| Video is **PUBLIC / UNLISTED** and embeddable | Supported. Metadata is verified through YouTube Data API before scheduling, starting, approving or playing. |
| Manual/external YouTube video | Admin attaches an existing video ID. Student playback only works while the session is `LIVE` **and** YouTube reports `liveBroadcastContent == "live"`. Admin must start the broadcast on YouTube/encoder first, then call `/start`. |
| App-managed broadcast | Created only by a database-backed admin with a linked Google/YouTube account. Backend creates `liveStream` + `liveBroadcast`, binds them and stores RTMP ingestion details. Admin must publish the stream with an encoder (OBS etc.). `PRIVATE` broadcasts are rejected at creation. |
| Live stream transition | `/start` transitions the app-managed YouTube broadcast to `live` if needed; `/end` completes it. YouTube may reject transitions if no stream is being received. |
| Recording approval | Every create/verify/approve call re-reads YouTube metadata. `verify` revokes approval if a previously approved video becomes private/non-embeddable and closes active playback sessions. |
| Revoked/expired OAuth | Token refresh is automatic when possible. If Google rejects it, linked account is marked revoked (`needsRelink: true`) and the user must reconnect. |

> **Security note:** App-managed broadcast responses include RTMP ingestion details (`youtubeIngestion`) only on admin endpoints. Never expose them to students/faculty/public clients. Student-facing session/recording responses never include YouTube video IDs, stream keys, or OAuth tokens.

---

## 5. Database Tables & Migration

Schema files: `src/databases/postgres/schema/live/`

| Table | Purpose |
| --- | --- |
| `user_google_accounts` | Linked Google account per user, encrypted access/refresh tokens, scopes, YouTube channel info, revocation state |
| `live_sessions` | Live class metadata, schedule, lifecycle status, YouTube video/broadcast/stream IDs, playback capability fields |
| `live_session_faculty` | Faculty profile and/or user assignment per session, role, primary flag |
| `live_attendance` | Server-computed live attendance: join count, watch seconds, heartbeat count, status |
| `live_chat_messages` | Live chat messages, pin/soft-delete moderation fields |
| `live_doubts` | Student questions with moderation status, pin and note |
| `live_doubt_replies` | Admin/faculty replies to doubts |
| `live_feedback` | One feedback per session/student (upsert), anonymous option |
| `live_quizzes` | Quiz metadata, timing window, lifecycle status |
| `live_quiz_questions` | Questions, options, server-stored correct index, marks, negative marks |
| `live_quiz_attempts` | One accepted answer per student/question/quiz, score, time taken |
| `live_recordings` | Approved/pending/rejected recordings with YouTube verification metadata and availability window |
| `live_playback_sessions` | Issued playback sessions, token hash, watch time, expiry, active/ended state |

Apply the migration before using the module:

```bash
# Apply via your existing PostgreSQL migration process, e.g. psql:
psql "$DATABASE_URL" -f drizzle/20261227090000_live_module/migration.sql

# Or, if your Drizzle migration journal is configured:
make drizzle-migrate
```

The module is registered in `src/initX.ts` (student/faculty routes under `/api/v1/live`) and `src/x/admin/handlers/index.ts` (admin routes under `/api/v1/admin/live`).

---

## 6. Step-by-Step Flows

### Flow A — Google / YouTube Account Linking (Admin or Faculty)

**Admin endpoints:** `/api/v1/admin/live/google`, `/live/google/connect-url`, `/live/google/callback`  
**Faculty endpoints:** `/api/v1/live/faculty/google`, `/live/google/connect-url`, `/live/google/callback`

1. **Check status** — `GET .../google`
   - Returns `{ linked: false }` or linked account info (`email`, `youtubeChannelId`, `needsRelink`, etc.).
   - No OAuth tokens are ever returned.
2. **Generate connect URL** — `POST .../google/connect-url` (no body)
   - Returns `{ authUrl, state, redirectUri, scopes, expiresInSeconds: 600 }`.
   - `state` is a signed JWT bound to `userId + actorType` (`admin` or `faculty`) and expires in 10 minutes.
   - Rate limit: 20/min per user.
3. **Browser consent** — frontend redirects browser to `authUrl`.
   - Google redirects back to `GOOGLE_OAUTH_REDIRECT_URI` with `code` and `state`.
4. **Forward callback** — frontend calls `POST .../google/callback` with the logged-in user's normal Bearer token and body `{ code, state }`.
5. **Backend linking** — validates state (same user + same actor type), exchanges code, verifies Google ID token via Google JWKS, checks verified email, requires YouTube scope, fetches YouTube channel, encrypts tokens (AES-256-GCM with user-bound AAD) and stores/updates `user_google_accounts`.
   - Errors: invalid state `400`, missing YouTube permission `400`, Google account already linked to another user `409`, active DB user required (`409` for env admin).
6. **Use APIs** — subsequent YouTube operations refresh expired access tokens automatically.
7. **Unlink** — `DELETE .../google` revokes Google token(s) when possible and removes the local link. Idempotent.
8. **Re-link** — if status shows `needsRelink: true` or `revokedAt`, repeat from step 2.

> Admin linking requires `live:manage` and a database-backed admin. Faculty linking requires an active faculty assignment for that user.

---

### Flow B — Admin Live Session Setup & Go-Live

**Base path:** `/api/v1/admin` (admin token, `live:manage`)

#### Option 1 — Use an existing YouTube video/live

1. **(Optional) Link Google account** — Flow A. Without a linked owner, public/unlisted metadata can still be read using `GOOGLE_YOUTUBE_API_KEY`.
2. **Create session** — `POST /live/sessions`
   - Required: `courseId`, `title`, `startsAt`
   - Optional: `subjectId`, `description`, `privacyStatus` (`PUBLIC | UNLISTED | PRIVATE`, default `UNLISTED`), `endsAt`, `youtubeVideoId`
   - Creates session in `DRAFT`.
   - If `youtubeVideoId` is supplied, metadata is verified immediately. If the video is private/non-embeddable it is still saved, with `playbackSupported=false` and a reason. If `privacyStatus` is also supplied, it must match YouTube's actual privacy (`400` otherwise).
3. **(Optional) Attach/replace video** — `PUT /live/sessions/:sessionId/youtube-video` body `{ youtubeVideoId }`
   - Allowed only in `DRAFT`/`SCHEDULED`, and not when session has an app-managed broadcast.
   - Re-verifies metadata; if session is `SCHEDULED` and video is not playable → `409`.
4. **Assign faculty** — `POST /live/sessions/:sessionId/faculty`
   - Body: `{ facultyId?, userId?, role?, isPrimary? }` (at least one of `facultyId`/`userId`).
   - First assignment becomes primary automatically.
   - Provide `userId` to grant that user access to faculty APIs for this session.
5. **Schedule** — `POST /live/sessions/:sessionId/schedule` (no body)
   - Re-verifies attached video/broadcast with YouTube; rejects private/non-embeddable or missing video (`409`).
   - Sets status `SCHEDULED`.
6. **Start broadcast on YouTube/encoder** (manual video path)
   - Admin starts the YouTube live stream externally so the video is actually live.
7. **Start session** — `POST /live/sessions/:sessionId/start` (no body)
   - Requires session `SCHEDULED`.
   - Re-verifies video: must be embeddable/non-private and currently live on YouTube (`liveBroadcastContent === "live"`).
   - Marks `LIVE`, records `actualStartedAt`.
8. **Students participate** — see Flow C, D, E, F, H.
9. **End session** — `POST /live/sessions/:sessionId/end` (no body)
   - Requires `LIVE` (if already `ENDED`, returns success with `alreadyEnded: true`).
   - Completes app-managed broadcast if any, marks `ENDED`, records `actualEndedAt`, closes open playback sessions and attendance rows.
10. **Publish recording later** — see Flow G.

#### Option 2 — App-managed YouTube broadcast

1. Complete Flow A as a **database-backed admin** with a channel enabled for live streaming.
2. Create session (`DRAFT`) with `privacyStatus` `PUBLIC` or `UNLISTED` (default `UNLISTED`). `PRIVATE` is rejected for broadcast creation.
3. **Create broadcast** — `POST /live/sessions/:sessionId/youtube-broadcast` (no body)
   - Allowed only in `DRAFT`/`SCHEDULED` and only once per session.
   - Creates YouTube live stream + live broadcast, binds them, stores IDs, sets `youtubeOwnerUserId` and ingestion metadata.
   - Returns `201` with `youtubeBroadcast` and `youtubeIngestion` (RTMP URLs + stream key) — **admin-only secret**.
4. Configure OBS/encoder with ingestion details and start streaming to YouTube.
5. Continue from **Schedule** (step 5) above. Updating session `title`/`description`/`startsAt`/`endsAt` while `DRAFT`/`SCHEDULED` syncs to YouTube broadcast.
6. `/start` transitions the YouTube broadcast to live if not already; `/end` completes it.
7. Deleting a `DRAFT`/`SCHEDULED` session deletes the managed YouTube broadcast and stream first.

#### Session lifecycle

```
DRAFT ──schedule──► SCHEDULED ──start──► LIVE ──end──► ENDED
  │                      │
  └───── update / sync video / assign faculty / create broadcast / delete ─────┘
```

- `PATCH /live/sessions/:sessionId` is allowed only in `DRAFT`/`SCHEDULED`.
- `DELETE /live/sessions/:sessionId` is blocked for `LIVE`/`ENDED`.
- `privacyStatus` cannot be changed by PATCH once a YouTube video/broadcast is attached.

---

### Flow C — Student Joins a Live Session & Attendance

**Base path:** `/api/v1/live` (student user token, active enrollment required on every call)

1. **List course live sessions** — `GET /courses/:courseIdOrSlug/sessions?status=upcoming|live|ended&page&limit`
   - Only `SCHEDULED`, `LIVE`, `ENDED` sessions are visible.
   - `upcoming` returns `SCHEDULED` + `LIVE`; `live` returns `LIVE`; `ended` returns `ENDED`.
2. **Get session detail** — `GET /courses/:courseIdOrSlug/sessions/:sessionId`
   - Returns session fields, course info and assigned faculty (name/title/avatar).
   - Student payload includes `playbackSupported`, `playbackUnavailableReason`, `canJoinNow`.
   - It does **not** include `youtubeVideoId` or RTMP ingestion data.
3. **Authorize playback** — `POST /courses/:courseIdOrSlug/sessions/:sessionId/playback/authorize` (no body)
   - Requires session `LIVE`, `playbackSupported=true`, not `PRIVATE`, active enrollment.
   - Creates a playback session and signed EdDSA token.
   - Returns `playbackToken`, `expiresAt`, `playbackSessionId`, `playback.embedUrl`, `heartbeatIntervalSeconds: 30`, `serverTime`.
4. **Render embed** — client displays `playback.embedUrl` in an iframe/player.
5. **Join** — `POST /courses/:courseIdOrSlug/sessions/:sessionId/playback/join` body `{ playbackToken }`
   - Marks playback joined and creates/updates `live_attendance` status `JOINED`.
   - Returns `{ joined, alreadyJoined, rejoined, attendance, session, playback, serverTime }`.
   - Rejoin updates `joinCount` and clears `leftAt`.
6. **Heartbeat** — `POST /courses/:courseIdOrSlug/sessions/:sessionId/playback/heartbeat` body `{ playbackToken }`
   - Send every ~30 seconds while playing.
   - Minimum gap: 3 seconds (`429` if faster).
   - Server accrues watch time from server timestamps, capped at 90 seconds per delta, using the shared attendance clock.
   - Returns `{ deltaSeconds, totalWatchSeconds, heartbeatCount, attendance, session, playback, serverTime }`.
7. **Leave** — `POST /courses/:courseIdOrSlug/sessions/:sessionId/playback/leave` body `{ playbackToken }`
   - Accrues final watch delta, marks playback ended.
   - Closes attendance (`leftAt`) only when no other open playback sessions exist for that user/session.
   - Idempotent if already ended.
8. **During/after class** — chat (Flow F), doubts (Flow E), quizzes (Flow D), feedback (Flow H), recordings (Flow G).

Invalid/expired token → `401`; inactive enrollment → `403`; session not live or private/non-embeddable → `409`; ended playback on join/heartbeat → `409`.

---

### Flow D — Quiz Lifecycle (Admin + Student)

#### Admin setup

1. **Create quiz** — `POST /api/v1/admin/live/quizzes`
   - Body: `{ sessionId, title, description?, startsAt?, endsAt?, durationSeconds? }`
   - Creates `DRAFT`. `startsAt`/`endsAt` can be set later.
2. **Add questions** — `POST /api/v1/admin/live/quizzes/:quizId/questions`
   - Body: `{ question, options[2..6], correctIndex, explanation?, marks?=1, negativeMarks?=0, displayOrder? }`
   - Options must be non-empty and unique; `correctIndex` must be within options; `negativeMarks <= marks`.
   - Correct answer is stored server-side and never sent to students while quiz is active.
3. **Schedule OR activate**
   - **Schedule** — `POST /live/quizzes/:quizId/schedule`
     - Body: `{ startsAt, endsAt?, durationSeconds? }` with `startsAt` in the future and either `endsAt` or `durationSeconds`.
     - Requires at least one question. Status becomes `SCHEDULED`; quiz becomes effectively `ACTIVE` automatically when server time passes `startsAt`.
   - **Activate now** — `POST /live/quizzes/:quizId/activate` (no body)
     - Requires at least one question and an end time (`endsAt` or `durationSeconds`).
     - Sets `ACTIVE` immediately with `activatedAt=now`.
4. **Edit/delete** — `PATCH`/`DELETE` quiz and question endpoints only work while effective status is `DRAFT` or `SCHEDULED`.
   - Quiz delete: blocked when active or when attempts exist.
   - Cancel: `POST /live/quizzes/:quizId/cancel` only before start and no attempts.
   - End early: `POST /live/quizzes/:quizId/end` only when active (idempotent if already ended).
5. **Reports**
   - `GET /live/quizzes/:quizId/report` or `GET /live/sessions/:sessionId/quiz-report`.
   - Includes quiz, summary (students, average score/percentage, total answers), per-question stats and per-student answers.

#### Student attempt

1. **List quizzes for session** — `GET /api/v1/live/courses/:courseIdOrSlug/sessions/:sessionId/quizzes`
   - Excludes cancelled quizzes. Each item includes `status` (effective), `answeredCount`, `notStarted`.
2. **Fetch quiz** — `GET /api/v1/live/quizzes/:quizId`
   - Requires active enrollment in the quiz's course; draft/cancelled quizzes return `404`.
   - `SCHEDULED`: returns quiz info, `questions: []`, `notStarted: true`.
   - `ACTIVE`: returns questions **without** `correctIndex`/`explanation`; includes `selectedOptionIndex` and `answeredAt` if already answered.
   - `ENDED`: returns result view with correct answers and score.
3. **Submit answer** — `POST /api/v1/live/quizzes/:quizId/answers`
   - Body: `{ questionId, selectedOptionIndex }`
   - Server validates in a transaction that the quiz is currently active, question belongs to quiz, selected option is in range, and no prior answer exists for that question/student.
   - One accepted answer per student per question; changes are rejected `409`.
   - Response `201`: `{ accepted: true, quizId, questionId, selectedOptionIndex, submittedAt, timeTakenSec, remainingSeconds, message }`. Correctness is hidden until the quiz ends.
4. **Result** — `GET /api/v1/live/quizzes/:quizId/result`
   - Before end: `{ resultAvailable: false, answeredCount, totalQuestions }`.
   - After end: `{ resultAvailable: true, result: { totalQuestions, totalMarks, answeredCount, correctCount, wrongCount, skippedCount, score, percentage, submittedAt, questions[] } }` with `correctIndex`, `explanation`, `isCorrect`, `marksAwarded`, `timeTakenSec`.
5. **Timer enforcement** — all timing uses persisted timestamps and server clock. A quiz after its end time is effectively `ENDED`; late answers are rejected `409`.

---

### Flow E — Doubts

1. **Student submits doubt** — `POST /api/v1/live/courses/:courseIdOrSlug/sessions/:sessionId/doubts` body `{ question }` (1–2000 chars)
   - Allowed for `SCHEDULED`, `LIVE`, `ENDED` sessions only.
   - Rate limit: 10/min.
2. **Student lists doubts** — `GET .../sessions/:sessionId/doubts?status=OPEN|ANSWERED|RESOLVED&mine=true&page&limit`
   - Hidden doubts are excluded; includes replies.
3. **Student views one doubt** — `GET .../sessions/:sessionId/doubts/:doubtId`
   - A `HIDDEN` doubt is visible only to its owner, otherwise `404`.
4. **Admin/Faculty moderates** — `GET/PATCH /live/doubts/:doubtId` (admin) or `/live/faculty/sessions/:sessionId/doubts/:doubtId` (faculty)
   - `PATCH` body: `{ status?, isPinned?, moderationNote? }`. Status change/note records moderator and time.
5. **Reply**
   - Admin: `POST /api/v1/admin/live/doubts/:doubtId/replies` or faculty: `POST /api/v1/live/faculty/sessions/:sessionId/doubts/:doubtId/replies` body `{ message }`.
   - Replying to an `OPEN` doubt sets status to `ANSWERED`.
   - Replying to a `HIDDEN` doubt is blocked (`409`) until reopened.
   - Faculty can edit/delete only their own replies. Admin can delete any reply; there is no admin edit-reply route.
6. **Student reply visibility** — students see non-deleted replies; there is currently no student reply endpoint.

---

### Flow F — Chat

1. **Student lists chat** — `GET /api/v1/live/courses/:courseIdOrSlug/sessions/:sessionId/chat?limit&before`
   - Any visible session; newest-page cursor via ISO `before`; returns chronological messages, author nickname, `nextCursor`.
2. **Student sends message** — `POST .../chat` body `{ message }` (1–1000 chars)
   - Only while session is `LIVE`.
   - Returns `201`. Rate limit: 12 messages per 10 seconds.
3. **Admin moderates**
   - `GET /api/v1/admin/live/sessions/:sessionId/chat?limit&before` — includes deleted messages and user info.
   - `PATCH /live/sessions/:sessionId/chat/:messageId` body `{ isPinned: boolean }` — non-deleted only.
   - `DELETE /live/sessions/:sessionId/chat/:messageId` — soft delete (idempotent).

---

### Flow G — Recordings

#### Admin

1. **Submit recording** — `POST /api/v1/admin/live/recordings`
   - Body: `{ sessionId, youtubeVideoId, title?, description?, availableFrom?, availableUntil? }`
   - Verifies video via YouTube; creates `PENDING`.
   - Duplicate same session+video → `409`.
   - Unsupported private/non-embeddable video is still stored with `playbackSupported=false`; response includes `youtubeVerified: true` and `verifyWarning`.
   - `availableUntil` must be after `availableFrom` and in the future when provided.
2. **Update** — `PATCH /live/recordings/:recordingId` — edit title/description/availability window.
   - Changing availability of an approved recording closes open playback sessions.
3. **Re-verify** — `POST /live/recordings/:recordingId/verify`
   - Refreshes metadata from YouTube. If a previously approved recording is no longer playable, approval is revoked to `PENDING` and active playback sessions are closed (`approvalRevoked: true`).
4. **Approve** — `POST /live/recordings/:recordingId/approve`
   - Re-verifies YouTube. Approves only non-private, embeddable videos whose availability window has not ended; otherwise `409` with explicit reason.
5. **Reject** — `POST /live/recordings/:recordingId/reject` body `{ reason }`
   - Sets `REJECTED`, closes active playback sessions.
6. **Delete** — `DELETE /live/recordings/:recordingId`
   - Soft deletes and closes active playback sessions.
7. **List** — `GET /live/recordings?courseId&sessionId&status&page&limit`; detail `GET /live/recordings/:recordingId`.

#### Student

1. **List course recordings** — `GET /api/v1/live/courses/:courseIdOrSlug/recordings?page&limit`
   - Returns only `APPROVED`, embeddable, non-private, within availability window, active enrollment.
2. **Detail** — `GET /api/v1/live/recordings/:recordingId`
   - Returns metadata (no YouTube video ID). Non-approved/invalid window → `404`/`409`.
3. **Authorize playback** — `POST /api/v1/live/recordings/:recordingId/playback/authorize` (no body)
   - Creates playback session (already considered joined) and returns `playbackToken` + `playback.embedUrl`.
   - No separate join endpoint for recordings.
4. **Heartbeat** — `POST /recordings/:recordingId/playback/heartbeat` body `{ playbackToken }` (min 3s gap, send every 30s).
5. **Leave** — `POST /recordings/:recordingId/playback/leave` body `{ playbackToken }` (idempotent).

---

### Flow H — Feedback

1. **Student submits** — `POST /api/v1/live/courses/:courseIdOrSlug/sessions/:sessionId/feedback`
   - Body: `{ rating: 1..5, comment?, isAnonymous? }`
   - Allowed when session is `LIVE` or `ENDED`.
   - One row per student/session; submitting again updates the existing feedback.
   - Rate limit: 30/min.
2. **Admin report** — `GET /api/v1/admin/live/sessions/:sessionId/feedback?page&limit`
   - Returns summary (`totalResponses`, `averageRating`, `ratingDistribution`) plus paginated responses.
   - Anonymous feedback hides user identity (`user: null`).

---

## 7. Admin API Reference (50 APIs)

All paths below are prefixed with `/api/v1/admin` and require `Authorization: Bearer <adminAccessToken>` with `live:manage`. Every endpoint calls `assertAdminPermission(admin, "live:manage")`.

### Sessions

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/live/sessions` | List/filter sessions | Query: `courseId?`, `status?`, `search?`, `from?`, `to?`, `page?`, `limit?` |
| `POST` | `/live/sessions` | Create draft session | `{ courseId, subjectId?, title, description?, privacyStatus?, startsAt, endsAt?, youtubeVideoId? }` |
| `GET` | `/live/sessions/:sessionId` | Session detail + faculty assignments | — |
| `PATCH` | `/live/sessions/:sessionId` | Update draft/scheduled session | `{ subjectId?, title?, description?, privacyStatus?, startsAt?, endsAt? }` |
| `DELETE` | `/live/sessions/:sessionId` | Soft-delete draft/scheduled/cancelled session | — |
| `PUT` | `/live/sessions/:sessionId/youtube-video` | Attach/replace YouTube video and verify | `{ youtubeVideoId }` |
| `POST` | `/live/sessions/:sessionId/youtube-broadcast` | Create app-managed YouTube stream + broadcast | — (no body) |
| `POST` | `/live/sessions/:sessionId/schedule` | Verify YouTube state and move to `SCHEDULED` | — |
| `POST` | `/live/sessions/:sessionId/start` | Verify live/embeddable and move to `LIVE` | — |
| `POST` | `/live/sessions/:sessionId/end` | End session, complete broadcast, close playback/attendance | — |

### Faculty assignment

| Method | Endpoint | Purpose / When | Body |
| --- | --- | --- | --- |
| `GET` | `/live/sessions/:sessionId/faculty` | List assignments | — |
| `POST` | `/live/sessions/:sessionId/faculty` | Assign faculty profile and/or user | `{ facultyId?, userId?, role?, isPrimary? }` |
| `PATCH` | `/live/sessions/:sessionId/faculty/:assignmentId` | Update role / primary flag | `{ role?, isPrimary? }` |
| `DELETE` | `/live/sessions/:sessionId/faculty/:assignmentId` | Remove assignment / revoke faculty access | — |

### Session reports & chat moderation

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/live/sessions/:sessionId/attendance` | Attendance summary + rows | Query: `page?`, `limit?` |
| `GET` | `/live/sessions/:sessionId/feedback` | Feedback summary + responses | Query: `page?`, `limit?` |
| `GET` | `/live/sessions/:sessionId/quiz-report` | All quizzes in session with reports | — |
| `GET` | `/live/sessions/:sessionId/chat` | Chat list (includes deleted), cursor pagination | Query: `limit?`, `before?` |
| `PATCH` | `/live/sessions/:sessionId/chat/:messageId` | Pin/unpin message | `{ isPinned }` |
| `DELETE` | `/live/sessions/:sessionId/chat/:messageId` | Soft-delete message | — |

### Quizzes

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/live/quizzes` | List quizzes | Query: `sessionId?`, `courseId?`, `status?`, `page?`, `limit?` |
| `POST` | `/live/quizzes` | Create draft quiz | `{ sessionId, title, description?, startsAt?, endsAt?, durationSeconds? }` |
| `GET` | `/live/quizzes/:quizId` | Quiz detail with questions + correct answers | — |
| `PATCH` | `/live/quizzes/:quizId` | Update quiz before activation | `{ title?, description?, startsAt?, endsAt?, durationSeconds? }` |
| `DELETE` | `/live/quizzes/:quizId` | Soft-delete non-active quiz with no attempts | — |
| `POST` | `/live/quizzes/:quizId/questions` | Add question | `{ question, options, correctIndex, explanation?, marks?, negativeMarks?, displayOrder? }` |
| `PATCH` | `/live/quizzes/:quizId/questions/:questionId` | Update question before activation | Same fields, all optional |
| `DELETE` | `/live/quizzes/:quizId/questions/:questionId` | Delete question before activation | — |
| `POST` | `/live/quizzes/:quizId/schedule` | Schedule quiz for future window | `{ startsAt, endsAt?, durationSeconds? }` |
| `POST` | `/live/quizzes/:quizId/activate` | Activate draft/scheduled quiz immediately | — |
| `POST` | `/live/quizzes/:quizId/end` | End an active quiz early | — |
| `POST` | `/live/quizzes/:quizId/cancel` | Cancel draft/scheduled quiz before start | — |
| `GET` | `/live/quizzes/:quizId/report` | Quiz stats, question stats, student results | — |

### Doubts

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/live/doubts` | List/filter doubts | Query: `sessionId?`, `courseId?`, `status?`, `page?`, `limit?` |
| `GET` | `/live/doubts/:doubtId` | Doubt detail + replies | — |
| `PATCH` | `/live/doubts/:doubtId` | Moderate: status, pin, note | `{ status?, isPinned?, moderationNote? }` |
| `POST` | `/live/doubts/:doubtId/replies` | Admin reply | `{ message }` |
| `DELETE` | `/live/doubts/:doubtId/replies/:replyId` | Soft-delete any reply | — |

### Recordings

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/live/recordings` | List recordings | Query: `courseId?`, `sessionId?`, `status?`, `page?`, `limit?` |
| `POST` | `/live/recordings` | Submit recording after YouTube verification | `{ sessionId, youtubeVideoId, title?, description?, availableFrom?, availableUntil? }` |
| `GET` | `/live/recordings/:recordingId` | Recording detail | — |
| `PATCH` | `/live/recordings/:recordingId` | Update metadata/availability window | `{ title?, description?, availableFrom?, availableUntil? }` |
| `DELETE` | `/live/recordings/:recordingId` | Soft-delete recording and close playback | — |
| `POST` | `/live/recordings/:recordingId/verify` | Refresh YouTube metadata; revoke approval if unsafe | — |
| `POST` | `/live/recordings/:recordingId/approve` | Re-verify and approve for students | — |
| `POST` | `/live/recordings/:recordingId/reject` | Reject with reason and close playback | `{ reason }` |

### Google / YouTube linking

| Method | Endpoint | Purpose / When | Body |
| --- | --- | --- | --- |
| `GET` | `/live/google` | Linked account status (no tokens) | — |
| `POST` | `/live/google/connect-url` | Start OAuth linking; returns `authUrl` + `state` | — |
| `POST` | `/live/google/callback` | Complete linking with Google `code` + `state` | `{ code, state }` |
| `DELETE` | `/live/google` | Revoke/unlink Google account | — |

---

## 8. Student API Reference (21 APIs)

All paths below are prefixed with `/api/v1/live` and require `Authorization: Bearer <userAccessToken>`. Every request checks active enrollment (except quiz-by-id routes, which check active enrollment in the quiz's course).

### Sessions & live playback

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/courses/:courseIdOrSlug/sessions` | List visible sessions in enrolled course | Query: `status?=upcoming\|live\|ended`, `page?`, `limit?` |
| `GET` | `/courses/:courseIdOrSlug/sessions/:sessionId` | Session detail, faculty and playback capability | — |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/playback/authorize` | Issue signed playback token + embed URL | — |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/playback/join` | Join live class and start attendance | `{ playbackToken }` |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/playback/heartbeat` | Accrue watch time (every ~30s) | `{ playbackToken }` |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/playback/leave` | End playback and finalize attendance | `{ playbackToken }` |

### Chat, doubts, feedback

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/courses/:courseIdOrSlug/sessions/:sessionId/chat` | Chat history (cursor) | Query: `limit?`, `before?` |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/chat` | Send chat message (session must be `LIVE`) | `{ message }` |
| `GET` | `/courses/:courseIdOrSlug/sessions/:sessionId/doubts` | List doubts | Query: `status?`, `mine?`, `page?`, `limit?` |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/doubts` | Submit doubt | `{ question }` |
| `GET` | `/courses/:courseIdOrSlug/sessions/:sessionId/doubts/:doubtId` | Get one doubt + replies | — |
| `POST` | `/courses/:courseIdOrSlug/sessions/:sessionId/feedback` | Submit/update feedback (live/ended session) | `{ rating, comment?, isAnonymous? }` |

### Quizzes

| Method | Endpoint | Purpose / When | Body |
| --- | --- | --- | --- |
| `GET` | `/courses/:courseIdOrSlug/sessions/:sessionId/quizzes` | List non-cancelled quizzes in session | — |
| `GET` | `/quizzes/:quizId` | Get quiz by effective status (scheduled/active/ended) | — |
| `POST` | `/quizzes/:quizId/answers` | Submit one answer per question while active | `{ questionId, selectedOptionIndex }` |
| `GET` | `/quizzes/:quizId/result` | Get result (available after quiz ends) | — |

### Recordings

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/courses/:courseIdOrSlug/recordings` | List approved available recordings | Query: `page?`, `limit?` |
| `GET` | `/recordings/:recordingId` | Recording metadata | — |
| `POST` | `/recordings/:recordingId/playback/authorize` | Issue playback token + embed URL | — |
| `POST` | `/recordings/:recordingId/playback/heartbeat` | Accrue recording watch time | `{ playbackToken }` |
| `POST` | `/recordings/:recordingId/playback/leave` | End recording playback | `{ playbackToken }` |

---

## 9. Faculty API Reference (13 APIs)

All paths below are prefixed with `/api/v1/live/faculty` and require `Authorization: Bearer <userAccessToken>` for an active user linked to an active `live_session_faculty` assignment. Session-specific endpoints also require assignment to that session.

| Method | Endpoint | Purpose / When | Body / Query |
| --- | --- | --- | --- |
| `GET` | `/sessions` | List sessions assigned to this user | Query: `status?`, `page?`, `limit?` |
| `GET` | `/sessions/:sessionId` | Assigned session detail + faculty list | — |
| `GET` | `/sessions/:sessionId/attendance` | Attendance report for assigned session | Query: `page?`, `limit?` |
| `GET` | `/sessions/:sessionId/doubts` | List doubts for assigned session | Query: `status?`, `page?`, `limit?` |
| `GET` | `/sessions/:sessionId/doubts/:doubtId` | Doubt detail + replies | — |
| `PATCH` | `/sessions/:sessionId/doubts/:doubtId` | Moderate doubt status/pin/note | `{ status?, isPinned?, moderationNote? }` |
| `POST` | `/sessions/:sessionId/doubts/:doubtId/replies` | Reply as faculty (sets OPEN → ANSWERED) | `{ message }` |
| `PATCH` | `/sessions/:sessionId/doubts/:doubtId/replies/:replyId` | Edit own reply | `{ message }` |
| `DELETE` | `/sessions/:sessionId/doubts/:doubtId/replies/:replyId` | Delete own reply | — |
| `GET` | `/google` | Google/YouTube linking status | — |
| `POST` | `/google/connect-url` | Start OAuth linking | — |
| `POST` | `/google/callback` | Complete linking with Google `code` + `state` | `{ code, state }` |
| `DELETE` | `/google` | Revoke/unlink Google account | — |

Faculty cannot create/update sessions, quizzes, recordings or assign faculty. Faculty reply ownership is enforced (`403` for editing/deleting another user's reply).

---

## 10. Payload & Response Examples

### Create session

```http
POST /api/v1/admin/live/sessions
Authorization: Bearer <adminAccessToken>
Content-Type: application/json
```

```json
{
  "courseId": "00000000-0000-4000-8000-000000000010",
  "subjectId": null,
  "title": "Class 10 Science — Light Reflection",
  "description": "Chapter 10 live doubt session",
  "privacyStatus": "UNLISTED",
  "startsAt": "2026-12-28T10:00:00.000Z",
  "endsAt": "2026-12-28T11:00:00.000Z",
  "youtubeVideoId": "dQw4w9WgXcQ"
}
```

Response `201` (session fields simplified):

```json
{
  "success": true,
  "code": 201,
  "msg": "Live session created successfully",
  "data": {
    "id": "7e8d4c20-6f4e-4cf8-b0e6-2e4e5f3a9b11",
    "courseId": "00000000-0000-4000-8000-000000000010",
    "title": "Class 10 Science — Light Reflection",
    "status": "DRAFT",
    "privacyStatus": "UNLISTED",
    "youtubeVideoId": "dQw4w9WgXcQ",
    "playbackSupported": true,
    "playbackUnavailableReason": "",
    "playbackEmbedUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&enablejsapi=1",
    "youtubeIngestion": null,
    "startsAt": "2026-12-28T10:00:00.000Z",
    "endsAt": "2026-12-28T11:00:00.000Z"
  }
}
```

If the video is private/non-embeddable: `playbackSupported: false` and `playbackUnavailableReason` explains why. Scheduling/starting then fails with `409`.

### Create app-managed broadcast

```http
POST /api/v1/admin/live/sessions/:sessionId/youtube-broadcast
Authorization: Bearer <adminAccessToken>
```

Response `201` adds:

```json
{
  "youtubeBroadcastId": "abc123broadcast",
  "youtubeStreamId": "abc123stream",
  "youtubeIngestion": {
    "ingestionAddress": "rtmp://a.rtmp.youtube.com/live2",
    "backupIngestionAddress": "rtmp://b.rtmp.youtube.com/live2?backup=1",
    "rtmpsIngestionAddress": "rtmps://a.rtmps.youtube.com/live2",
    "rtmpsBackupIngestionAddress": "rtmps://b.rtmps.youtube.com/live2?backup=1",
    "streamName": "<secret-stream-key>"
  },
  "youtubeBroadcast": {
    "broadcastId": "abc123broadcast",
    "streamId": "abc123stream",
    "lifeCycleStatus": "created",
    "privacyStatus": "UNLISTED",
    "enableEmbed": true
  }
}
```

### Student playback authorize → join → heartbeat → leave

```http
POST /api/v1/live/courses/class-10-science/sessions/:sessionId/playback/authorize
Authorization: Bearer <userAccessToken>
```

Response `data`:

```json
{
  "playbackToken": "<signed-ed25519-jwt>",
  "expiresAt": "2026-12-28T12:00:00.000Z",
  "playbackSessionId": "uuid",
  "session": {
    "id": "uuid",
    "title": "Class 10 Science — Light Reflection",
    "status": "LIVE",
    "playbackSupported": true,
    "playbackUnavailableReason": "",
    "canJoinNow": true
  },
  "playback": {
    "provider": "YOUTUBE",
    "embedUrl": "https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&enablejsapi=1",
    "privacyStatus": "UNLISTED",
    "sessionStatus": "LIVE",
    "heartbeatIntervalSeconds": 30
  },
  "serverTime": "2026-12-28T10:05:00.000Z"
}
```

```json
// POST .../playback/join
{ "playbackToken": "<signed-ed25519-jwt>" }
```

```json
// Response data
{
  "joined": true,
  "alreadyJoined": false,
  "rejoined": false,
  "attendance": {
    "id": "uuid",
    "sessionId": "uuid",
    "userId": "uuid",
    "status": "JOINED",
    "totalWatchSeconds": 0,
    "joinCount": 1,
    "heartbeatCount": 0,
    "firstJoinedAt": "2026-12-28T10:05:02.000Z",
    "lastHeartbeatAt": "2026-12-28T10:05:02.000Z",
    "leftAt": null
  },
  "serverTime": "2026-12-28T10:05:02.000Z"
}
```

Heartbeat returns `deltaSeconds`, `totalWatchSeconds`, `heartbeatCount`, updated `attendance` and `serverTime`. Leave returns `left: true`, `alreadyEnded`, `totalWatchSeconds`, `attendance`.

### Student quiz answer

```http
POST /api/v1/live/quizzes/:quizId/answers
Authorization: Bearer <userAccessToken>
Content-Type: application/json
```

```json
{
  "questionId": "11111111-1111-4111-8111-111111111111",
  "selectedOptionIndex": 2
}
```

Response `201`:

```json
{
  "success": true,
  "code": 201,
  "msg": "Quiz answer submitted successfully",
  "data": {
    "accepted": true,
    "quizId": "uuid",
    "questionId": "11111111-1111-4111-8111-111111111111",
    "selectedOptionIndex": 2,
    "submittedAt": "2026-12-28T10:15:00.000Z",
    "timeTakenSec": 45,
    "remainingSeconds": 315,
    "message": "Answer recorded. Correctness is hidden until the quiz ends."
  }
}
```

The response never reveals `isCorrect` or the correct option while the quiz is active.

### Recording submit & approve

```json
// POST /api/v1/admin/live/recordings
{
  "sessionId": "uuid",
  "youtubeVideoId": "dQw4w9WgXcQ",
  "title": "Light Reflection — Recording",
  "availableFrom": "2026-12-28T12:00:00.000Z",
  "availableUntil": "2027-01-31T12:00:00.000Z"
}
```

Submit returns `PENDING` with `playbackSupported`, `playbackUnavailableReason`, `youtubeVerified: true`, `verifyWarning`. Call `POST /api/v1/admin/live/recordings/:recordingId/approve` to expose it to students.

### Google connect URL & callback

```json
// POST /api/v1/admin/live/google/connect-url
{
  "authUrl": "https://accounts.google.com/o/oauth2/v2/auth?...&state=<signed-state>",
  "state": "<signed-state-jwt>",
  "redirectUri": "http://localhost:3000/auth/google/callback",
  "scopes": [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/youtube.force-ssl"
  ],
  "expiresInSeconds": 600
}
```

```json
// POST /api/v1/admin/live/google/callback (or faculty equivalent)
{
  "code": "<google-authorization-code>",
  "state": "<state-from-connect-url>"
}
```

---

## 11. Attendance, Playback & Quiz Rules

### Playback token & session security

- Playback tokens are signed EdDSA JWTs bound to `userId`, `enrollmentId`, `kind` (`session`/`recording`), `sessionId`/`recordingId`, and `playbackSessionId`.
- Only a SHA-256 hash of the token is stored in `live_playback_sessions`.
- Every join/heartbeat/leave re-verifies the token, playback session, user, active enrollment, expiry and target session/recording.
- Token TTL defaults to `7200` seconds (min `300`, max `86400`).
- Ending a session, revoking a recording approval, rejecting/deleting a recording, or changing an approved recording's window closes relevant open playback sessions.
- A recording authorize call immediately creates a joined playback session; live sessions require the explicit `/join` call before heartbeats.

### Attendance calculation

Attendance rows are created on live `/join` and updated on `/heartbeat` and `/leave`. All timestamps are server-generated.

- Heartbeat minimum interval: `3` seconds; otherwise `429`.
- Recommended client heartbeat: every `30` seconds.
- Watch time delta per heartbeat/leave is capped at `90` seconds and uses the elapsed server time since the attendance row's last heartbeat/join.
- A single attendance clock per student/session is shared across playback tokens, so opening multiple tabs does not multiply attendance time.
- Status rules (`classifyAttendanceStatus`):
  - `JOINED` — watch time is `0`.
  - `ATTENDED` — watch time is at least `30` seconds **and** at least `60%` of expected session duration.
  - `PARTIAL` — any other positive watch time.
- Expected duration uses `actualStartedAt ?? startsAt` to `actualEndedAt ?? endsAt ?? now`, with live sessions measured up to `now` and ended sessions capped by scheduled duration when present.
- `live_sessions` end closes open playback and attendance rows (`leftAt = now`).
- Student leave closes attendance only if the user has no other open playback session for the same session.
- Attendance reports include `enrolledCount` (active course enrollments), `totalAttendees`, status counts, `totalWatchSeconds`, `averageWatchSeconds`, `expectedDurationSeconds`, per-student `watchPercentage`, `serverTime`-independent `generatedAt`.

### Quiz server-side enforcement

- Effective quiz status is derived from persisted status + timestamps on every request:
  - `CANCELLED` stays `CANCELLED`
  - `ENDED` or `endedAt` present → `ENDED`
  - `DRAFT` → `DRAFT`
  - past `endAt` (`endedAt ?? endsAt ?? startAt + durationSeconds`) → `ENDED`
  - `ACTIVE` → `ACTIVE`
  - past `startAt` (`activatedAt ?? startsAt`) → `ACTIVE`
  - otherwise `SCHEDULED`
- Scoring is done server-side inside a transaction using stored question marks/negative marks. `score = marks` if correct, `-negativeMarks` if wrong (or `0` if negativeMarks is 0).
- Unique constraint guarantees one answer per `(quizId, questionId, userId)`. Duplicate attempts return `409`.
- Student responses hide `correctIndex`, `explanation`, `isCorrect` and `marksAwarded` until the quiz is effectively `ENDED`.
- Attempt `timeTakenSec` is computed from the quiz's effective start (server clock) to submission time.

---

## 12. Rate Limits

Implemented with an in-memory fixed-window limiter (`src/x/live/helpers/rateLimit.ts`). It is **per process**; if you run multiple server instances, add a shared limiter (e.g. Redis) for strict global limits.

| Scope | Limit |
| --- | --- |
| Student chat list | 120 / minute |
| Student chat send | 12 / 10 seconds |
| Student doubt create | 10 / minute |
| Student feedback | 30 / minute |
| Student quiz answer | 120 / minute |
| Playback authorize (session + recording) | 30 / minute |
| Playback join | 30 / minute |
| Playback heartbeat | 240 / minute + min 3 seconds between heartbeats per playback session |
| Playback leave | 60 / minute |
| Google connect / link / unlink | 20 / minute per user |

---

## 13. Errors & Troubleshooting

| Message / code | Likely cause | Fix |
| --- | --- | --- |
| `403 Missing permission: live:manage` | Admin token lacks permission or wrong scope | Use admin token with `ADMIN`/`SUPER_ADMIN` role |
| `403 You are not enrolled in this course` / `...enrollment has expired` | No active enrollment for the course | Ensure enrollment is `ACTIVE`, not expired/revoked/future/soft-deleted |
| `403 Faculty access requires an active live session assignment` | User has no active `live_session_faculty` assignment | Admin assigns that user's `userId` to at least one session |
| `403 You are not assigned as faculty for this live session` | Assignment belongs to another session | Assign user to this specific session |
| `409 ...Private YouTube videos can only be viewed by their owner...` | Video privacy is `PRIVATE` | Use a `PUBLIC`/`UNLISTED` embeddable video |
| `409 Embedding is disabled for this YouTube video` | YouTube video disallows embedding | Enable embedding on YouTube or choose another video |
| `409 The attached YouTube video is not currently live. Start the broadcast on YouTube and retry.` | Manual video is not live yet | Start stream on YouTube/encoder, then call `/start` |
| `409 Attach a verified YouTube video or create a YouTube broadcast before scheduling` | Session has no video/broadcast | Attach via `PUT .../youtube-video` or create broadcast |
| `409 Session must be scheduled before it can be started` | Trying `/start` on `DRAFT` | Call `/schedule` first |
| `409 Active quizzes cannot be deleted` / `Quiz has already started or ended...` | Trying to modify/delete started quiz | Use `/end` or manage questions before activation |
| `409 An answer has already been submitted...` | Student answered that question already | One answer per question is final |
| `409 Quiz has ended; answers can no longer be submitted` | Server-side timer elapsed | Expected; show result after quiz ends |
| `401 Invalid or expired playback token` | Token expired or tampered | Re-run playback `/authorize` |
| `409 Playback session has already ended` | Token used after leave/end | Re-authorize / join again if session still live |
| `429 Heartbeat received too frequently` | Heartbeats < 3s apart | Send every 30 seconds; debounce in client |
| `503 Google OAuth is not configured on the server` | Missing `GOOGLE_OAUTH_*` env | Configure all Google OAuth env vars |
| `503 No YouTube credentials are available...` | No linked owner account and no API key | Link Google account or set `GOOGLE_YOUTUBE_API_KEY` |
| `409 This Google account is already linked to another user` | Google account already linked to another user | Unlink from old user or use a different Google account |
| `409 The shared environment admin cannot link Google accounts...` | Logged in as env admin | Use a database-backed admin account |
| `400 YouTube permission was not granted...` | User omitted YouTube scope on consent | Reconnect and allow YouTube permission |
| `400 Google did not return a refresh token...` | Existing consent without refresh token | Remove Gurukul access in Google account permissions and link again |
| `needsRelink: true` in Google status | Refresh token revoked/expired | Re-run Flow A (connect + callback) |

---

## 14. Developer Commands & Tests

```bash
# Type-check
bunx tsc --noEmit

# Run tests (live helper tests currently: 15 tests)
bun test

# Build production binary
bun run build

# Run dev server
bun run dev

# Swagger UI (shows "Live", "Faculty Live", "Admin" tags)
# http://localhost:3000/swagger
```

Helper test file: `src/x/live/helpers/liveHelpers.test.ts`

### Code map

| Path | Responsibility |
| --- | --- |
| `src/x/live/admin/handlers/index.ts` | Admin route definitions, schema bindings, admin middleware |
| `src/x/live/student/handlers/index.ts` | Student routes, user JWT middleware |
| `src/x/live/faculty/handlers/index.ts` | Faculty routes, user JWT middleware + faculty resolution |
| `src/x/live/services/` | Business logic: sessions, quizzes, engagement, playback, recordings, faculty, Google OAuth |
| `src/x/live/helpers/` | Encryption, playback tokens, quiz/attendance helpers, YouTube API client, rate limit, access checks, formatters |
| `src/x/live/repositories/` | Drizzle queries and transactional persistence |
| `src/x/live/types/index.ts` | Elysia validation schemas/models and request types |
| `src/databases/postgres/schema/live/` | Drizzle table/enum definitions |
| `drizzle/20261227090000_live_module/migration.sql` | SQL migration for all 13 live tables |

### Security checklist for frontend integration

- Never expose admin access tokens, RTMP stream keys (`youtubeIngestion`), or playback tokens in public/analytics URLs.
- Always send student/faculty requests with user access token; admin dashboard requests with admin token.
- Call playback `authorize` right before starting playback; send `join` then heartbeats every ~30s; always call `leave` on unmount/logout.
- Do not calculate quiz timing or correctness in the client; always trust server `remainingSeconds`, `status`, and score fields.
- Render YouTube embed URLs only from backend responses; do not construct embed URLs client-side for private/unverified videos.
- Treat hidden doubts/rejected recordings as not found for students; handle `403` enrollment-expired errors by redirecting to course/enrollment UI.
