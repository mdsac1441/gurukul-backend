# Gurukulcc Backend — Complete API & End-to-End Flow (User + Admin)

This is the single combined reference for **every API that is actually mounted in the backend**, including:

- User authentication, OTP, refresh, logout, profile and referrals
- Admin authentication, refresh and role/permission system
- Course catalog, admin course management, enrollment and learning
- Payment purchase, webhook-only activation, verification status checks and admin payment orders
- Practice tests, quizzes, PYQs, attempts, solutions, bookmarks and stats
- System APIs (`/health`, `/api/v1/ping`, `/api/v1/time`, `/swagger`)
- Complete end-to-end journeys showing **which API to call first, what result it returns, and which API to call next**

> Verified against the mounted routes in `src/server.ts`, `src/initX.ts`, the route handlers under `src/x/*`, and the auth/admin/payment middleware.  
> Last verified: 2026-12-25.

---

## Table of Contents

1. [API Surface & Base Rules](#1-api-surface--base-rules)
2. [System / Public APIs](#2-system--public-apis)
3. [User Authentication & Profile](#3-user-authentication--profile)
4. [Admin Authentication & Permissions](#4-admin-authentication--permissions)
5. [Admin Course Module — Full Flow & All 55 APIs](#5-admin-course-module--full-flow--all-55-apis)
6. [User Course Module — Full Learning Flow & All 11 APIs](#6-user-course-module--full-learning-flow--all-11-apis)
7. [Payment Module — User, Webhook & Admin Flows](#7-payment-module--user-webhook--admin-flows)
8. [Practice Test Module — Admin & User Flows](#8-practice-test-module--admin--user-flows)
9. [Combined End-to-End Journeys](#9-combined-end-to-end-journeys)
10. [Status Codes, Errors & Quirks](#10-status-codes-errors--quirks)
11. [Unmounted / Empty Stub Modules](#11-unmounted--empty-stub-modules)

---

## 1. API Surface & Base Rules

### Base URLs

| Area | Base path |
| --- | --- |
| Business APIs | `/api/v1` |
| User auth | `/api/v1/auth` |
| User profile | `/api/v1/user` |
| User/public course APIs | `/api/v1/course` |
| User payment + gateway webhooks | `/api/v1/payment` |
| User/public test APIs | `/api/v1/test` |
| Admin auth | `/api/v1/admin/auth` |
| Admin protected APIs | `/api/v1/admin` |
| Health | `/health` |
| Swagger UI | `/swagger` |

**Mounted API count:** 121 routes under `/api/v1` plus `GET /health` = **122 implemented API routes**. `GET /swagger` is the API documentation UI.

### Standard response envelope

Almost every business API returns:

```json
{
  "success": true,
  "code": 200,
  "msg": "Human readable message",
  "data": {}
}
```

Errors normally return the same shape without `data`:

```json
{
  "success": false,
  "code": 404,
  "msg": "Resource not found"
}
```

Important exceptions:

- `GET /health`, `GET /api/v1/ping`, `GET /api/v1/time` have small custom response shapes (documented in Section 2).
- `POST /api/v1/auth/refresh` returns `{ "success": true, "msg": "...", "data": { "accessToken": "..." } }` without a `code` field.
- User auth/profile handlers mostly catch service errors and return **HTTP 200** with `success: false, code: 500` (or a specific message). Auth middleware and request validation can still return HTTP `401`/`422`.
- `GET /api/v1/user/referrals` uses the standard error envelope with HTTP status codes (`401`, `422`, `400`, `500`).
- Admin, course, test and payment modules use standard HTTP status codes and the common error envelope via `formatRouteError`.
- `GET /api/v1/user/profile/me` error branch has a known quirk: HTTP `404` with body `code: 402` and message `"No User Found"`.

### Tokens and authentication types

| Token | Obtained from | How to send | Used on |
| --- | --- | --- | --- |
| User access token | `POST /api/v1/auth/login/email` or `POST /api/v1/auth/verify/email` | `Authorization: Bearer <accessToken>` | Protected user APIs |
| User refresh token | Same login/verify response | `Authorization: Bearer <refreshToken>` | Only `POST /api/v1/auth/refresh` |
| Admin access token | `POST /api/v1/admin/auth/login` | `Authorization: Bearer <adminAccessToken>` | Admin protected APIs |
| Admin refresh token | Same admin login response | `Authorization: Bearer <refreshToken>` | Only `POST /api/v1/admin/auth/refresh` |
| Optional user token | Same user access token | `Authorization: Bearer <accessToken>` | Public course/test routes that add personalized state |
| Webhook signature | Payment gateway | Provider-specific headers | `POST /api/v1/payment/webhook/:provider` |

Token rules:

- User and admin JWTs are separate scopes. A user token is rejected on admin routes and an admin token is rejected on protected user routes.
- `POST /api/v1/auth/refresh` always expects the **refresh token** in the Bearer header (not the access token), and validates both the refresh JWT and the active Redis session.
- Refresh tokens issued by the user flow carry a `sid` (session ID). Refresh validates both the JWT and that `sid` against the active Redis session.
- Public course/test routes use optional auth: a missing, malformed, expired or admin token is simply treated as unauthenticated.
- Default token lifetimes are environment-configurable: user access `JWT_EXPIRY` (default `5m`), user refresh `JWT_REFRESH_EXPIRY` (default `11d`), admin access `ADMIN_JWT_EXPIRY`/`JWT_EXPIRY` (default `15m`), admin refresh `ADMIN_JWT_REFRESH_EXPIRY`/`JWT_REFRESH_EXPIRY` (default `11d`).

### One active user session rule

- Redis key: `auth:active-session:<authId>` stores exactly one `sessionId`.
- Every successful user login / email verification calls `generateTokens`, which overwrites that key with the new `sessionId`.
- Therefore logging in on a new device immediately invalidates the old device's access **and** refresh tokens (`401`).
- `POST /api/v1/auth/refresh` keeps the same session ID and only issues a new access token.
- `POST /api/v1/auth/logout` compare-and-deletes the current `sessionId`, so an old device cannot accidentally delete a newer device's active session.
- Admin tokens do **not** use this Redis single-session store. Admin refresh issues a fresh token pair; admin middleware re-checks the DB admin account on each request (or env credentials for env admin).

### IDs, money and soft deletes

- Primary IDs are UUIDs; course/test lookups also accept slugs where documented.
- Money in request/response bodies is **INR** (decimal, up to 2 places). The database stores integer paise.
- Admin `PATCH` accepts a partial body and requires at least one field. Admin `PUT` replaces the resource's mutable fields using the create body contract. `DELETE` is a soft delete unless noted otherwise.
- Admin list `page` defaults to `1`; `limit` defaults to `20` (max `100`) for admin lists, `12` (max `50`) for the public course catalog, and `20` (max `50`) for public tests.
- Request validation failures on standard modules return `422`; malformed JSON returns `400`.

### Admin roles and permissions

| Permission | Resources |
| --- | --- |
| `course:manage` | courses, subjects, chapters, lectures |
| `material:manage` | study materials, PDFs, DPPs |
| `faculty:manage` | faculties and course-faculty assignments |
| `timetable:manage` | timetable sessions |
| `pricing:manage` | coupons |
| `batch:manage` | batches and batch-course links |
| `enrollment:manage` | manual course enrollments |
| `payment:manage` | admin payment orders and manual verification |
| `test:manage` | tests, sections, questions, solved questions and attempts |

Role mapping:

- `ADMIN`: `course:manage`, `faculty:manage`, `timetable:manage`, `material:manage`, `batch:manage`, `pricing:manage`, `test:manage`.
- `SUPER_ADMIN`: all permissions, including `enrollment:manage` and `payment:manage`.
- Environment admin (`ADMIN_EMAIL` + `ADMIN_PASSWORD`) is treated as `SUPER_ADMIN`.
- Missing permission returns `403 "Missing permission: <permission>"`.

---

## 2. System / Public APIs

| Method & full path | Auth | What it does | Result / what happens next |
| --- | --- | --- | --- |
| `GET /health` | Public | Server health check. | `200 { "success": true, "message": "Gurukulcc Backend API Server is Healthy" }`. No DB operation; just verifies process is reachable. |
| `GET /api/v1/ping` | Public | Lightweight server ping. | `200 {}`. Useful for connectivity checks before calling real APIs. |
| `GET /api/v1/time` | Public | Returns server epoch time in milliseconds. | `200 { "serverTime": 179... }`. Client can use it for clock/timer checks; does not change state. |
| `GET /swagger` | Public | Swagger UI for the backend API documentation. | Serves the interactive API docs (not a JSON business endpoint). `cache-control: no-store` is set. |

### Typical start sequence

```text
GET /health
  └─ 200 healthy
GET /api/v1/ping
  └─ 200 {}
GET /api/v1/time
  └─ { serverTime }
Then go to User Auth or Admin Auth flow.
```

---

## 3. User Authentication & Profile

All user auth endpoints are under `/api/v1/auth`.

### 3.1 OTP and password rules

- OTP is 6 digits, stored as a SHA-256 hash in Redis, and is single-use.
- OTP expiry: `MFX_OTP_EXPIRY` seconds (default `600` seconds / 10 minutes).
- OTP purposes stored separately: `EMAIL_VERIFICATION`, `LOGIN`, `PASSWORD_RESET`.
- Per-OTP verification attempts: 3, then a lock is applied.
- Resend cooldown: 60 seconds.
- IP-level attempt tracking/locking is also applied.
- Password policy (`validatePassword`): at least 8 characters, at least one uppercase, one lowercase, one number and one symbol.
- Login reCAPTCHA is enforced only when `MFX_GOOGLE_RECAPTCHA_STATUS=true`; then `recaptcha` is required and verified against Google.

### 3.2 Full auth flows — exact order

#### Flow A: New email user signs up and enters the app

```text
1. POST /api/v1/auth/signup/email
   Body: { email, password, consent, referralCode? }
   Result: HTTP 200 success, data { otpRequired: true, email, expiresIn }
   Effect: auth + user rows created, EMAIL_VERIFICATION OTP emailed, cooldown started.
           If referralCode is provided, it is trimmed/uppercased, matched against an active
           user's referralCode, and a referral record is created for that referrer. Invalid
           code returns HTTP 200 { success:false, code:500, msg:"Invalid referral code" }.
   No session tokens yet.

2. POST /api/v1/auth/verify/email
   Body: { email, otp: "123456" }
   Result: HTTP 200 success, data.cookies { accessToken, refreshToken, csrfToken, sessionId }
   Effect: email marked verified, lastLoginAt set, OTP consumed, active Redis session stored.
   This IS a full login; do NOT call login/email again just to get tokens.

3. GET /api/v1/user/profile/me                         [Bearer user accessToken]
   Result: user + auth profile, including own referralCode.

   Optional referral history:
   GET /api/v1/user/referrals?page=1&limit=20          [Bearer user accessToken]
   Result: own referralCode, totalReferrals and referred users history (newest first).

4. Use accessToken on protected course/payment/test routes.
   When accessToken expires:
   POST /api/v1/auth/refresh                           [Bearer user refreshToken]
   Result: data { accessToken } (same active session).

5. POST /api/v1/auth/logout                            [Bearer user accessToken]
   Result: success message; Redis session cleared; access + refresh tokens become invalid.
```

#### Flow B: Existing verified user logs in

```text
1. POST /api/v1/auth/login/email
   Body: { email, password, recaptcha? }
   Result: HTTP 200 success, data { otpRequired: false, email, cookies: { accessToken, refreshToken, csrfToken, sessionId } }
   Effect: lastLoginAt updated, new active session written (old session invalidated).
   Next: call any protected API with accessToken.
```

#### Flow C: Existing unverified user logs in

```text
1. POST /api/v1/auth/login/email
   Body: { email, password, recaptcha? }
   Result: HTTP 200 success, data { otpRequired: true, email, expiresIn }
   Effect: password verified; LOGIN OTP emailed; no tokens issued.

2. POST /api/v1/auth/verify/email
   Body: { email, otp }
   Result: data.cookies { accessToken, refreshToken, csrfToken, sessionId }
   Effect: email becomes verified and user is logged in. The verify endpoint accepts either
           EMAIL_VERIFICATION or LOGIN OTP.
```

#### Flow D: Forgot password / reset password

```text
1. POST /api/v1/auth/reset
   Body: { email }
   Result: success message "Password reset OTP sent successfully to your email" if account exists;
           otherwise { success:false, code:500, msg:"No account found with this email" }.
   Effect: checks DB for an active account first; sends PASSWORD_RESET OTP only if it exists.

2. POST /api/v1/auth/verify/reset
   Body: { email, otp, newPassword, confirmPassword }
   Result: success message "Password reset successfully! Please login with your new password"
   Effect: password hash and passwordChangedAt updated; LOGIN and EMAIL_VERIFICATION OTPs invalidated;
           the consumed PASSWORD_RESET OTP is also cleared by verifyOTP.

3. POST /api/v1/auth/login/email with the new password
   Result: tokens (if email verified) or login OTP requirement (if still unverified).
```

#### Flow E: Resend an OTP

```text
POST /api/v1/auth/resend
Body (email variants):
  { "type": "EmailVerification", "email": "user@example.com" }
  { "type": "Login", "email": "user@example.com" }
  { "type": "PasswordReset", "email": "user@example.com" }
Body (phone variant, currently not functional):
  { "type": "PhoneVerification", "phone": "+919876543210" }

Effect:
- EmailVerification: sends new EMAIL_VERIFICATION OTP if user exists and is unverified.
  If already verified, returns success message "Email is already verified".
- Login: sends LOGIN OTP if user exists.
- PasswordReset: sends reset OTP if account exists; otherwise returns the same generic message.
- PhoneVerification: throws "Phone OTP service is not configured yet".
```

> Cooldown applies across repeated send attempts for the same auth id + purpose (60 seconds). If called too early the service error is returned as the auth handler's `success:false, code:500` HTTP 200 response.

#### Flow F: Change password while logged in

```text
POST /api/v1/auth/change-password                [Bearer user accessToken]
Body: { oldPassword, newPassword, confirmPassword }
Result: success message "Password changed successfully"
Effect: verifies old password, verifies new password format, rejects same-as-old,
        updates password hash. Current active session is not explicitly cleared.
```

#### Flow G: Referral code and referral history

```text
1. GET /api/v1/user/profile/me                         [Bearer user accessToken]
   Result: includes referralCode.

2. Share that referralCode; a new user submits it while signing up:
   POST /api/v1/auth/signup/email
   Body: { email, password, consent: true, referralCode: "<referrer-code>" }
   Effect: code is trimmed + uppercased and matched to an active user's referralCode;
           a normalized referral record stores referrer, referred user and timestamp
           (no duplicate code column — the code lives only on users.referral_code).
           A referred user can have at most one referral (unique index on referred_user_id,
           first write wins), and self-referral is blocked by a DB check constraint.
           Invalid code: HTTP 200 { success:false, code:500, msg:"Invalid referral code" }
           (no auth/user record is created).

3. GET /api/v1/user/referrals?page=1&limit=20           [Bearer user accessToken]
   Result: data {
     referralCode,
     totalReferrals,
     referrals: [{ referralId, userId, nickName, avatar, maskedEmail,
                   isEmailVerified, referredAt }],
     pagination: { page, limit, total, totalPages, hasNext, hasPrev }
   }
   Effect: read-only history of everyone who signed up with this user's code, newest first.
           maskedEmail hides most of the referred email; isEmailVerified reflects their
           email-verification state.
```

### 3.3 User auth & profile endpoint reference

| Method & full path | Auth | Request body / params | What it does | Result and next effect |
| --- | --- | --- | --- | --- |
| `POST /api/v1/auth/signup/email` | Public | `{ email, password, consent: boolean, referralCode? }` | Validates email/password; creates auth + user records with random nickname and unique referral code; if `referralCode` is provided (case-insensitive) it must match an active user's referral code and creates a referral record for that referrer; sends EMAIL_VERIFICATION OTP. If email exists but unverified, resends verification OTP instead. If verified exists, rejects "Email already in use". | HTTP 200 success with `data { otpRequired, email, expiresIn }`. Next: call `POST /api/v1/auth/verify/email` with the OTP. Errors are normally HTTP 200 `{ success:false, code:500, msg }` (e.g. `"Invalid referral code"`). |
| `POST /api/v1/auth/login/email` | Public | `{ email, password, recaptcha? }` | Checks optional reCAPTCHA, email/password. Verified account: updates `lastLoginAt`, creates active session and tokens. Unverified account: sends LOGIN OTP. | Verified: `data { otpRequired:false, email, cookies:{ accessToken, refreshToken, csrfToken, sessionId } }`. Unverified: `data { otpRequired:true, email, expiresIn }`, no tokens. Next verified: call protected APIs; next unverified: `verify/email`. |
| `POST /api/v1/auth/verify/email` | Public | `{ email, otp }` (6 digits) | Accepts EMAIL_VERIFICATION or LOGIN OTP; verifies OTP; marks email verified; sets `emailVerifiedAt` (if unset) and `lastLoginAt`; invalidates LOGIN OTP; creates a new active session and tokens. | HTTP 200 success, `data.cookies { accessToken, refreshToken, csrfToken, sessionId }`. This is a full login. Next: `GET /api/v1/user/profile/me` or any protected API. |
| `POST /api/v1/auth/reset` | Public | `{ email }` | Checks that an active account exists for the email before sending a PASSWORD_RESET OTP. | Existing account: `{ success:true, code:200, msg:"Password reset OTP sent successfully to your email" }`. Missing account: HTTP 200 `{ success:false, code:500, msg:"No account found with this email" }` with no OTP sent. Next: `POST /api/v1/auth/verify/reset`. |
| `POST /api/v1/auth/verify/reset` | Public | `{ email, otp, newPassword, confirmPassword }` | Validates new password format and match, verifies PASSWORD_RESET OTP, updates password hash, invalidates login/verification OTPs. | Success message "Password reset successfully! Please login with your new password". Password mismatch returns HTTP 200 `{ success:false, code:200, msg:"Passwords do not match" }`. Next: login with new password. |
| `POST /api/v1/auth/resend` | Public | Union: `{ type:"EmailVerification"|"Login"|"PasswordReset", email }` or `{ type:"PhoneVerification", phone }` | Resends the requested OTP for an existing user. Enforces cooldown. Phone type is not implemented. | HTTP 200 `{ success:true, code:200, msg }` (no `data` wrapper from handler). EmailVerification when already verified returns msg "Email is already verified". Phone returns `success:false, code:500` HTTP 200 with "Phone OTP service is not configured yet". |
| `POST /api/v1/auth/change-password` | User access Bearer | `{ oldPassword, newPassword, confirmPassword }` | Validates new password policy + confirmation match; checks old password; rejects new password equal to old; updates password hash. | `{ success:true, code:200, msg:"Password changed successfully" }`. Existing session is not cleared by this service call. |
| `POST /api/v1/auth/refresh` | User refresh Bearer | No body. Bearer must be the **refresh token**. | Middleware verifies refresh JWT + `sid` matches the active Redis session for the auth id. Handler generates a new access token with the same subject + session id. | HTTP 200 `{ success:true, msg:"Tokens refreshed successfully", data:{ accessToken } }` (no `code` field). Refresh token is not rotated. If logged out or another device logged in, returns `401`. Next: retry the failed protected API with the new accessToken. |
| `POST /api/v1/auth/logout` | User access Bearer | No body. | Validates active access session, then clears the Redis active session for that auth id/session using compare-and-delete. | `{ success:true, code:200, msg:"Logged out successfully" }`. Access and refresh tokens for this session stop working immediately (`401`). Next: user must log in again. |
| `GET /api/v1/user/profile/me` | User access Bearer | No params. | Loads the user and joined auth row (lookup by user id or auth id). | Success `{ id, nickName, referralCode, status, createdAt, auth:{ id, email, isEmailVerified, isPhoneVerified, lastLoginAt } }`, msg `"Profle Retrieved Successfully"` (typo in current code). Error branch: HTTP 404 body `{ success:false, code:402, msg:"No User Found", error }`. |
| `GET /api/v1/user/referrals` | User access Bearer | Optional query `page` (1..10000, default 1), `limit` (1..50, default 20). | Returns the authenticated user's own referral code, total referred signup count, and paginated referral history newest-first. Each item contains referred user's id, nickname, avatar, masked email, email-verification state and referral timestamp. | `200` `data { referralCode, totalReferrals, referrals[], pagination }`. Next: share `referralCode`; new signup uses it in `POST /api/v1/auth/signup/email`. Errors use standard envelope: `401` auth required, `422` invalid query, `500` unexpected. |

---

## 4. Admin Authentication & Permissions

All admin auth routes are under `/api/v1/admin/auth`.

### 4.1 Admin login and request flow

```text
1. POST /api/v1/admin/auth/login
   Body: { email, password }
   Result: data { admin:{ userId, authId, email, role, permissions[] },
                  accessToken, refreshToken, tokenType:"Bearer",
                  accessExpiresIn, refreshExpiresIn }
   Effect: env admin is checked first; otherwise DB auth+user must exist with auths.role ADMIN/SUPER_ADMIN,
           active user status, valid password, and (if MFX_VERIFY_EMAIL_STATUS=true) verified email.

2. Send Authorization: Bearer <admin accessToken> on every /api/v1/admin/* business route.

3. Refresh when admin access token expires:
   POST /api/v1/admin/auth/refresh          [Authorization: Bearer <admin refreshToken>]
   Result: a fresh admin profile + new accessToken + new refreshToken + expiry metadata.
   Effect: env admin credentials are re-checked from env; DB admin is re-loaded and re-checked for active role.

4. Check current identity/permissions:
   GET /api/v1/admin/auth/me                [Bearer admin accessToken]

5. Optional password change for DB admins:
   POST /api/v1/admin/auth/change-password  [Bearer admin accessToken]
```

### 4.2 Admin auth endpoint reference

| Method & full path | Auth | Request | What it does | Result / next step |
| --- | --- | --- | --- | --- |
| `POST /api/v1/admin/auth/login` | Public | `{ email, password }` | Authenticates env admin (`ADMIN_EMAIL`/`ADMIN_PASSWORD`, treated as `SUPER_ADMIN`) or DB admin (`auths.role` = `ADMIN`/`SUPER_ADMIN`, active status). | `200 data { admin:{ userId, authId, email, role, permissions }, accessToken, refreshToken, tokenType:"Bearer", accessExpiresIn, refreshExpiresIn }`. Next: use accessToken on admin routes. Wrong credentials `401`, non-admin/inactive `403`. |
| `POST /api/v1/admin/auth/refresh` | Admin refresh Bearer | No body; Bearer is the admin refresh token. | Verifies signed refresh token, re-checks env admin config or DB admin active role, then issues a full new pair. | `200 data { admin, accessToken, refreshToken, tokenType, accessExpiresIn, refreshExpiresIn }`. Next: replace stored admin tokens. Does not use Redis single-session invalidation. |
| `GET /api/v1/admin/auth/me` | Admin access Bearer | None. | Re-validates admin token + current env/DB admin account and returns profile. | `200 data { userId, authId, email, role, permissions[] }`. Use to gate UI or verify permissions. |
| `POST /api/v1/admin/auth/change-password` | Admin access Bearer | `{ currentPassword, newPassword }` | DB admin only. Checks current password, password policy, and that new password differs from old; hashes and saves new password. Env admin returns `400` ("update ADMIN_PASSWORD in .env"). | `200 data { authId, passwordChangedAt }`. Existing admin JWTs are not stored in Redis, but DB admin middleware re-checks account active/role each request. |

### 4.3 Image upload (Cloudflare R2 with database fallback)

`POST /api/v1/admin/uploads/image` requires an admin access token and `multipart/form-data` with `file` (JPEG, PNG, WebP, GIF or AVIF) and optional `folder` (`banners` default, `thumbnails`, `avatars`, `icons`, `misc`). When R2 is configured, the backend streams the file to Cloudflare R2 using Bun's native `S3Client` (no AWS SDK) and returns `data { key, url, contentType, size, storage: "r2" }`. When `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ENDPOINT` are all empty, the image is saved in Postgres `stored_images` and served publicly from `GET /api/v1/uploads/images/:imageId`; the upload returns `storage: "database"` with that URL. Use the returned `url` in course `bannerUrl` / `thumbnailUrl`, faculty `avatarUrl`, subject `iconUrl`, etc. R2 and fallback configuration is documented in `docs/ADMIN_API.md` and `.env.example`.

---

## 5. Admin Course Module — Full Flow & All 55 APIs

Base path for every route in this section: **`/api/v1/admin`**.  
All routes require an admin Bearer token plus the permission shown below.

### 5.1 Admin setup order (what to hit, what it returns, what to do next)

```text
1.  POST   /api/v1/admin/auth/login
               └─ returns admin accessToken

2.  POST   /api/v1/admin/faculties                       [faculty:manage, optional]
               └─ returns faculty.id (used by subjects/lectures/timetable/faculty assignment)

3.  POST   /api/v1/admin/courses                         [course:manage]
               └─ returns course.id + slug
                  Tip: send "status": "DRAFT" while building; default status is PUBLISHED.

4.  POST   /api/v1/admin/courses/:courseId/subjects      [course:manage]
               └─ returns subject.id (use as :subjectId)

5.  POST   /api/v1/admin/subjects/:subjectId/chapters    [course:manage]
               └─ returns chapter.id (also called sectionId in materials)

6.  POST   /api/v1/admin/chapters/:chapterId/lectures    [course:manage]
               └─ returns lecture.id (also called lessonId in materials)

7.  POST   /api/v1/admin/courses/:courseId/materials     [material:manage, optional]
               └─ attach PDF/DPP/slides/maps to batch/subject/chapter/lesson

8.  POST   /api/v1/admin/courses/:courseId/faculties     [faculty:manage, optional]
               └─ assign a faculty to the course

9.  POST   /api/v1/admin/courses/:courseId/timetable     [timetable:manage, optional]
               └─ add live/class schedule sessions

10. POST   /api/v1/admin/coupons                          [pricing:manage, optional]
               └─ create global or course-specific coupon
    GET    /api/v1/admin/coupons?courseId=                [pricing:manage, optional]
               └─ list coupons (optional course filter); GET /coupons/:couponId for one

11. POST   /api/v1/admin/batches                          [batch:manage, optional]
               └─ returns batch.id
    POST   /api/v1/admin/batches/:batchId/courses         [batch:manage, optional]
               └─ link course to batch before using that batchId in enrollment

12. POST   /api/v1/admin/enrollments                      [enrollment:manage = SUPER_ADMIN, optional]
               └─ manually enroll a user (creates ACTIVE enrollment + increments enrolledCount)

13. PATCH  /api/v1/admin/courses/:courseId                [course:manage]
               └─ body { "status": "PUBLISHED" } if course was DRAFT

14. GET    /api/v1/admin/courses/:courseId                [course:manage]
               └─ verify complete bundle: subjects, chapters, lectures, materials,
                  timetable, facultyAssignments, coupons, batchLinks
```

Only `PUBLISHED` courses appear in the user catalog and can be purchased. `ARCHIVED` courses disappear from the public catalog. A non-published course detail is only visible to an authenticated user who already has an enrollment for that course.

### 5.2 Key request contracts for admin course resources

- **Course (`POST /api/v1/admin/courses`)**: required `slug`, `title`, `category`, `classLevel`, `originalPrice`, `price`. Optional/defaults: `subtitle`, `overview`, `thumbnailUrl`, `bannerUrl`, `board: "All Boards"`, `language: "Hinglish"`, `mediums: [language]`, `inclusions`, `syllabus`, `currency: "INR"`, `validityDays: 365`, `validUntil`, `startDate`, `endDate`, `isFree: false`, `isPopular: false`, `status: "PUBLISHED"`, `rating`, `enrolledCount`. `price` cannot exceed `originalPrice`; if `isFree` is true, price becomes `0`.
- **Subject (`POST /api/v1/admin/courses/:courseId/subjects`)**: required `title`; optional `slug` (auto-generated, unique per course), `facultyId` (existing faculty), `description`, `iconUrl`, `colorHex`, `displayOrder`.
- **Chapter (`POST /api/v1/admin/subjects/:subjectId/chapters`)**: required `chapterNumber` (integer >= 1, unique per subject), `title`; optional `description`, `category` (default `"Core"`), `isLocked`, `isFreePreview`, `displayOrder`.
- **Lecture (`POST /api/v1/admin/chapters/:chapterId/lectures`)**: required `lectureNumber` (unique per chapter), `title`, `videoUrl`; optional `description`, `lessonType` (`VIDEO` default, `LIVE`, `RECORDED`), `thumbnailUrl`, `durationSec`, `facultyId` (defaults to subject faculty), slide PDF fields, `isFreePreview`, `publishedAt`, `displayOrder`.
- **Material (`POST /api/v1/admin/courses/:courseId/materials`)**: required `title`, `category`, `fileUrl`; `scope`: `BATCH`, `SUBJECT`, `CHAPTER` (default, forced for `category: "DPP"` when omitted), `LESSON`. Hierarchy rules: `SUBJECT` needs `subjectId`; `CHAPTER` needs `sectionId` (chapter id); `LESSON` needs `lessonId` (lecture id). `BATCH` requires no hierarchy, but submitted hierarchy IDs are validated and preserved. Optional `pageCount`, `fileSizeBytes`, `isFreePreview`, `displayOrder`.
- **Faculty (`POST /api/v1/admin/faculties`)**: required `name`; optional `title`, `bio`, `avatarUrl`, `qualification`, `experienceYears`, `subjects`.
- **Faculty assignment (`POST /api/v1/admin/courses/:courseId/faculties`)**: `{ facultyId, role?, displayOrder? }`; same faculty cannot be actively assigned twice (`409`).
- **Timetable (`POST /api/v1/admin/courses/:courseId/timetable`)**: required `title`, `startTime`, `endTime`; optional `dayOfWeek`, `sessionDate`, `sessionType` (default `"LIVE"`), `meetingUrl`, `subjectId` (must belong to course), `facultyId`, `displayOrder`.
- **Coupon (`POST /api/v1/admin/coupons`)**: required `code` (uppercased, unique), `discountType` (`PERCENTAGE` or `FIXED`), `discountValue` (PERCENTAGE integer 1..100; FIXED INR > 0); optional `courseId` (empty/global), `description`, `maxDiscount`, `minOrderAmount`, `maxUses`, `isPublic`, `isActive`, `startsAt`, `expiresAt`. List via `GET /api/v1/admin/coupons` (optional query `courseId`) and fetch one via `GET /api/v1/admin/coupons/:couponId`; both return formatted coupon(s) and require `pricing:manage`.
- **Batch (`POST /api/v1/admin/batches`)**: required `name`; optional `code` (auto-generated), `description`, `startDate`, `endDate`, `status` (default `DRAFT`), `isActive` (default `true`). Link course via `POST /api/v1/admin/batches/:batchId/courses` with `{ courseId, displayOrder? }`.
- **Manual enrollment (`POST /api/v1/admin/enrollments`)**: required `userId`, `courseId`; optional `batchId` (must be linked to course), `paymentOrderId` (must match user + course), `medium` (defaults course language; must be in course `mediums`), `status` (default `ACTIVE`), `enrolledAt`, `validFrom`, `validUntil`, progress fields. Existing non-deleted enrollment for same user+course returns `409`; use update instead. Creating/activating increments course `enrolledCount`.

### 5.3 Every admin course endpoint

| Method & full path | Permission | What it means / what it does | Result → next effect |
| --- | --- | --- | --- |
| `GET /api/v1/admin/courses` | `course:manage` | Lists courses in all statuses. Query: `search`, `status`, `page`, `limit`. | Returns admin course list + pagination. Next: pick a `courseId` for detail/edit/publish. |
| `GET /api/v1/admin/courses/:courseId` | `course:manage` | Loads complete admin course bundle. | Returns course + `subjects`, `chapters`, `lectures`, `materials`, `timetable`, `facultyAssignments`, `coupons`, `batchLinks`. Next: inspect IDs or verify publishing. |
| `POST /api/v1/admin/courses` | `course:manage` | Creates a course with pricing, validity, media, syllabus and status. | `201` new course with `id` + `slug`. Next: create subjects under `id`. |
| `PATCH /api/v1/admin/courses/:courseId` | `course:manage` | Partially updates supplied course fields, including `status`. | `200` updated course. Setting `PUBLISHED` makes it visible/purchasable; `ARCHIVED` hides it. |
| `PUT /api/v1/admin/courses/:courseId` | `course:manage` | Replaces mutable course fields using create contract (preserves `enrolledCount` when omitted). | `200` replaced course. Next: verify with `GET`. |
| `DELETE /api/v1/admin/courses/:courseId` | `course:manage` | Soft-deletes course and cascades soft delete to content, timetable, coupons and batch links. | `200` delete result. Course disappears from user catalog; historical reads no longer find it. |
| `POST /api/v1/admin/courses/:courseId/subjects` | `course:manage` | Creates subject under course with optional faculty and display order. | `201` subject with `id`. Next: create chapters using subject `id`. |
| `PATCH /api/v1/admin/subjects/:subjectId` | `course:manage` | Partially updates subject fields. | `200` updated subject. |
| `PUT /api/v1/admin/subjects/:subjectId` | `course:manage` | Replaces subject fields. | `200` replaced subject. |
| `DELETE /api/v1/admin/subjects/:subjectId` | `course:manage` | Soft-deletes subject, its chapters/lectures/materials, and nulls timetable subject references. | `200` delete result. Subject disappears from course bundle. |
| `POST /api/v1/admin/subjects/:subjectId/chapters` | `course:manage` | Creates chapter under subject with unique chapter number. | `201` chapter with `id`. Next: create lectures or attach CHAPTER materials using chapter `id`. |
| `PATCH /api/v1/admin/chapters/:chapterId` | `course:manage` | Partially updates chapter fields. | `200` updated chapter. |
| `PUT /api/v1/admin/chapters/:chapterId` | `course:manage` | Replaces chapter fields. | `200` replaced chapter. |
| `DELETE /api/v1/admin/chapters/:chapterId` | `course:manage` | Soft-deletes chapter and cascades to its lectures and materials. | `200` delete result. Chapter disappears from learning content. |
| `POST /api/v1/admin/chapters/:chapterId/lectures` | `course:manage` | Creates lecture/video under chapter with unique lecture number. | `201` lecture with `id`. Next: attach LESSON materials or test user playback/progress using lecture `id`. |
| `PATCH /api/v1/admin/lectures/:lectureId` | `course:manage` | Partially updates lecture fields. | `200` updated lecture. |
| `PUT /api/v1/admin/lectures/:lectureId` | `course:manage` | Replaces lecture fields. | `200` replaced lecture. |
| `DELETE /api/v1/admin/lectures/:lectureId` | `course:manage` | Soft-deletes lecture and its lesson-scoped materials. | `200` delete result. Lecture no longer appears in chapter/playback. |
| `POST /api/v1/admin/courses/:courseId/materials` | `material:manage` | Creates study material/PDF/DPP (BATCH/SUBJECT/CHAPTER/LESSON scope). | `201` material with `id`, scope and hierarchy IDs. Next: visible to enrolled users in materials/chapter details. |
| `PATCH /api/v1/admin/materials/:materialId` | `material:manage` | Partially updates material metadata/file/hierarchy. | `200` updated material. |
| `PUT /api/v1/admin/materials/:materialId` | `material:manage` | Replaces material fields. | `200` replaced material. |
| `DELETE /api/v1/admin/materials/:materialId` | `material:manage` | Soft-deletes material. | `200` delete result. Material removed from user resources. |
| `GET /api/v1/admin/faculties` | `faculty:manage` | Lists faculties. | Returns faculties list. Next: pick `faculty.id` for subject/lecture/timetable/assignment. |
| `POST /api/v1/admin/faculties` | `faculty:manage` | Creates faculty profile. | `201` faculty with `id`. Next: use `id` in course-faculty assignment or content. |
| `PATCH /api/v1/admin/faculties/:facultyId` | `faculty:manage` | Partially updates faculty. | `200` updated faculty. |
| `PUT /api/v1/admin/faculties/:facultyId` | `faculty:manage` | Replaces faculty fields. | `200` replaced faculty. |
| `DELETE /api/v1/admin/faculties/:facultyId` | `faculty:manage` | Soft-deletes faculty and clears references. | `200` delete result. Faculty removed from subjects/lectures/timetable/assignments. |
| `POST /api/v1/admin/courses/:courseId/faculties` | `faculty:manage` | Assigns an existing faculty to a course with role/display order. | `201` assignment with `assignmentId`. Duplicate active assignment returns `409`. Next: appears in course `faculties`. |
| `PATCH /api/v1/admin/course-faculties/:assignmentId` | `faculty:manage` | Partially updates assignment role/order. | `200` updated assignment. |
| `PUT /api/v1/admin/course-faculties/:assignmentId` | `faculty:manage` | Replaces assignment role/order. | `200` replaced assignment. |
| `DELETE /api/v1/admin/course-faculties/:assignmentId` | `faculty:manage` | Removes course-faculty assignment. | `200` delete result. Course detail no longer lists that assignment. |
| `POST /api/v1/admin/courses/:courseId/timetable` | `timetable:manage` | Creates a timetable/live session for the course. | `201` session with `id`. Next: visible in public course detail and enrolled batch resources. |
| `PATCH /api/v1/admin/timetable/:sessionId` | `timetable:manage` | Partially updates session. | `200` updated session. |
| `PUT /api/v1/admin/timetable/:sessionId` | `timetable:manage` | Replaces session fields. | `200` replaced session. |
| `DELETE /api/v1/admin/timetable/:sessionId` | `timetable:manage` | Soft-deletes timetable session. | `200` delete result. Session removed from schedule. |
| `GET /api/v1/admin/coupons` | `pricing:manage` | Lists all non-deleted coupons (global + course-specific). Optional query `courseId` filters by course (must exist). | `200` coupons[] with amounts in INR. Next: pick `id` or `code`. |
| `GET /api/v1/admin/coupons/:couponId` | `pricing:manage` | Fetches one non-deleted coupon. | `200` coupon; `404` if not found. |
| `POST /api/v1/admin/coupons` | `pricing:manage` | Creates global or course-specific coupon. | `201` coupon with `id`/`code`. Next: user can send `couponCode` in payment purchase or admin can reference `couponId`. |
| `PATCH /api/v1/admin/coupons/:couponId` | `pricing:manage` | Partially updates coupon, dates, limits or active state. | `200` updated coupon. Changes affect future purchase calculations. |
| `PUT /api/v1/admin/coupons/:couponId` | `pricing:manage` | Replaces coupon fields. | `200` replaced coupon. |
| `DELETE /api/v1/admin/coupons/:couponId` | `pricing:manage` | Soft-deletes coupon. | `200` delete result. Coupon can no longer be applied. |
| `GET /api/v1/admin/batches` | `batch:manage` | Lists batches with linked courses. | Returns batches. Next: pick `batchId` for linking or enrollment. |
| `POST /api/v1/admin/batches` | `batch:manage` | Creates batch (default status `DRAFT`, active true). | `201` batch with `id`. Next: link courses via `/batches/:batchId/courses`. |
| `PATCH /api/v1/admin/batches/:batchId` | `batch:manage` | Partially updates batch. | `200` updated batch. |
| `PUT /api/v1/admin/batches/:batchId` | `batch:manage` | Replaces batch fields. | `200` replaced batch. |
| `DELETE /api/v1/admin/batches/:batchId` | `batch:manage` | Soft-deletes batch, its links and enrollment references. | `200` delete result. Batch cannot be used for new enrollments. |
| `POST /api/v1/admin/batches/:batchId/courses` | `batch:manage` | Links a course to batch with display order. | `201` link with `id` (`batchCourseId`). Next: batchId usable in manual enrollment for that course. |
| `PATCH /api/v1/admin/batch-courses/:batchCourseId` | `batch:manage` | Partially updates link (display order). | `200` updated link. |
| `PUT /api/v1/admin/batch-courses/:batchCourseId` | `batch:manage` | Replaces link display order. | `200` replaced link. |
| `DELETE /api/v1/admin/batch-courses/:batchCourseId` | `batch:manage` | Removes course from batch. | `200` delete result. Existing enrollments keep history; batch no longer valid for that course. |
| `GET /api/v1/admin/enrollments` | `enrollment:manage` | Lists enrollments with optional `userId`, `courseId`, `batchId` filters. | Returns enrollments list. Next: manage status/validity or verify active enrollment. |
| `POST /api/v1/admin/enrollments` | `enrollment:manage` | Creates or restores a manual enrollment; validates batch/payment order/medium. | `201` enrollment. Active enrollment increments course `enrolledCount`; duplicate non-deleted returns `409`. Next: user immediately sees course in `/course/my-enrollments`. |
| `PATCH /api/v1/admin/enrollments/:enrollmentId` | `enrollment:manage` | Partially updates enrollment status, validity, medium, batch/payment link, progress. | `200` updated enrollment. Status/active changes affect user access. |
| `PUT /api/v1/admin/enrollments/:enrollmentId` | `enrollment:manage` | Replaces enrollment state fields. | `200` replaced enrollment. |
| `DELETE /api/v1/admin/enrollments/:enrollmentId` | `enrollment:manage` | Soft-deletes enrollment; active enrollment decrements course `enrolledCount`. | `200` delete result. User loses access to enrolled course APIs. |

---

## 6. User Course Module — Full Learning Flow & All 11 APIs

Base path for every route in this section: **`/api/v1/course`**.

### 6.1 Full user learning flow — exact order

```text
0.  Admin must have created and PUBLISHED the course with curriculum content.

1.  GET    /api/v1/course/courses                                   [public / optional user Bearer]
               └─ returns published catalog + pagination
                  With valid user token: each course has isEnrolled, enrollmentStatus, enrollmentId.

2.  GET    /api/v1/course/courses/:courseIdOrSlug                   [public / optional user Bearer]
               └─ returns details: overview, subjects → chapters → lectures,
                  timetable, faculties, pricing, coupons, validity, enrollment state.
                  Use pricing before purchase; the server picks the default medium.

3.  POST   /api/v1/auth/login/email                                 [public -> tokens]
               (or signup + verify email)
               └─ returns user accessToken

4.  POST   /api/v1/payment/purchase                                 [Bearer user]
               ├─ free / 100% coupon → 201, order SUCCESS + enrollment ACTIVE immediately
               └─ paid → 202, order PENDING + gatewayCheckout (Cashfree/Razorpay); no enrollment yet

5.  Complete gateway checkout on the selected Cashfree/Razorpay checkout.

6.  POST   /api/v1/payment/webhook/:provider                        [gateway → server, signature only]
               └─ signed webhook verifies provider/order/references/amount/currency and
                  finalizes order SUCCESS + activates enrollment (idempotent) or marks FAILED

7.  POST   /api/v1/payment/verify or GET /api/v1/payment/orders/:orderNumber/status [Bearer user]
               └─ read-only webhook-confirmed check: 200 SUCCESS / 202 awaiting webhook / 402 FAILED

8.  GET    /api/v1/course/my-enrollments                            [Bearer user]
               └─ returns enrollments with enrollmentId, courseId, slug, progress, validity

7.  GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId      [Bearer user]
               └─ accepts enrollmentId, courseId or slug
               └─ returns resources, subjects[] (save subject IDs), validity, overallProgress

8.  GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters
               [Bearer user]
               └─ returns subject + categories + chapters[] (save chapter IDs, status/progress)

9.  GET    /api/v1/course/chapters/:chapterId                       [Bearer user]
               └─ returns chapter, lectures[], dpps[], pdfs[] (save lecture/material IDs)

10. GET    /api/v1/course/lectures/:lectureId/playback              [Bearer user]
               └─ returns video URL, faculty, saved progress, slidePdf, upNext[]

11. PATCH  /api/v1/course/lectures/:lectureId/progress              [Bearer user]
               Body: { currentTimeSec?, durationSec?, watchedPercent?, isCompleted? }
               └─ saves progress, updates enrollment last-watched/progress counters

12. GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials [Bearer user]
               └─ lists batch/subject/chapter/lesson materials with filters

13. PATCH  /api/v1/course/materials/:materialId/completion          [Bearer user]
               Body: { isCompleted: boolean }
               └─ marks PDF/DPP complete/incomplete for that enrollment

14. GET    /api/v1/course/continue-learning                         [Bearer user]
               └─ returns most recently watched lecture across active enrollments (or data:null)
```

### 6.2 Every user course endpoint

| Method & full path | Auth | Input | What it does | Result → next effect |
| --- | --- | --- | --- | --- |
| `GET /api/v1/course/courses` | Optional user Bearer | Query: `search`, `category`, `classLevel`, `board`, `language`, `popular`, `isFree`, `sortBy` (`popular`/`price_asc`/`price_desc`/`newest`), `page`, `limit` (max 50). | Returns only `PUBLISHED` courses in paginated catalog form. Valid optional token adds `isEnrolled`, `enrollmentStatus`, `enrollmentId`; invalid/admin token is ignored. | `200` `{ courses[], pagination }`. Next: use course UUID or slug in detail/purchase. |
| `GET /api/v1/course/courses/:courseIdOrSlug` | Optional user Bearer | Path: course UUID or slug. | Returns published course detail: overview, counts, `subjects[].chapters[]`, timetable, faculties, pricing, coupons, validity and enrollment state. Non-published course only returned if authenticated user already has enrollment; otherwise `404`. | `200` course detail. Next: confirm pricing and call `POST /api/v1/payment/purchase` (server picks default medium); or if already enrolled, open my-enrollments. |
| `GET /api/v1/course/my-enrollments` | User access Bearer | None. | Lists authenticated user's enrollments with enrollmentId, courseId, slug, title, thumbnail, pricing, progress counters, validity and last-watched info. | `200` enrollment list. Save `enrollmentId`/`courseId` for next call. |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId` | User access Bearer | Path: enrollment UUID, course UUID or course slug. | Requires active non-expired enrollment (`403` if not enrolled/expired). Returns batch/course summary, `overallProgress`, `resources` (counts + batch PDFs), `subjects[]` with IDs/faculty/chapter-lecture counts/progress, `validity`. | `200` enrolled batch details. Save `subjects[].id` for next call. |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters` | User access Bearer | Path: enrollment/course ref + subject UUID. Optional query: `category`, `search`. | Lists chapters of that subject with id, number, title, category, status (`LOCKED`/`NOT_STARTED`/`IN_PROGRESS`/`COMPLETED`), video/pdf/dpp counts, completed lectures and progress. | `200` `{ subject, categories, chapters[] }`. Save `chapters[].id` for chapter detail. |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials` | User access Bearer | Path ref; optional query `subjectId`, `chapterId`, `category`, `scope` (`BATCH`/`SUBJECT`/`CHAPTER`/`LESSON`), `search`. | Lists materials/DPPs available for the enrolled course, including completion state. | `200` `{ courseId, enrollmentId, materials[], filters:{ subjects, categories } }`. Use material `id` for completion API, `fileUrl` to open PDF. |
| `GET /api/v1/course/chapters/:chapterId` | User access Bearer | Path: chapter UUID. | Verifies active enrollment; returns chapter, ordered `lectures[]` (id, number, title, type, duration, videoUrl, status/progress fields, slidePdf), `dpps[]`, `pdfs[]`. | `200` chapter content. Save lecture IDs for playback/progress; material IDs for completion. |
| `GET /api/v1/course/lectures/:lectureId/playback` | User access Bearer | Path: lecture UUID. | Verifies active enrollment; returns `enrollmentId`, lecture details + videoUrl, faculty, saved `progress`, `slidePdf`, and `upNext[]` remaining lectures in the subject. | `200` playback data. Next: play video and send progress updates via `PATCH .../progress`. |
| `GET /api/v1/course/continue-learning` | User access Bearer | None. | Finds most recently watched lecture across active enrollments. | `200` course/subject/chapter/lecture + progress info. If none: `data: null` with message `"No learning progress found"`. Next: continue playback. |
| `PATCH /api/v1/course/lectures/:lectureId/progress` | User access Bearer | Body: at least one of `currentTimeSec`, `durationSec`, `watchedPercent` (integer 0..100), `isCompleted` (boolean); optional `enrollmentId`/`batchId`. | Verifies enrollment/course match, updates lecture progress (creating it if needed), enrollment last-watched lecture and progress counters. | `200` updated progress result. Later `continue-learning` and enrollment progress reflect it. |
| `PATCH /api/v1/course/materials/:materialId/completion` | User access Bearer | Body: `{ isCompleted: boolean }`; path material UUID. | Verifies material belongs to an active enrolled course; sets completion state. | `200` `{ materialId, enrollmentId, isCompleted, completedAt }`. Next: material list/detail shows completion state. |

### 6.3 User course access rules

- Public catalog/detail have optional auth; all other course routes require a valid active user access session.
- Protected routes return `401` for missing/invalid/admin/expired-session tokens.
- Enrollment checks return `403` for not enrolled or inactive/expired enrollment.
- `ACTIVE` enrollment with `validUntil` in the past is treated as expired even if stored status is still `ACTIVE`.
- Invalid UUIDs return `400`; not found `404`; duplicates `409`; validation `422`.

---

## 7. Payment Module — User, Webhook & Admin Flows

Base paths:

- User payment APIs + webhooks: **`/api/v1/payment`**
- Admin payment APIs: **`/api/v1/admin`**

### 7.1 Provider configuration and dynamic selection

Environment variables:

```dotenv
PAYMENT_PROVIDER=auto

# Cashfree
CASHFREE_CLIENT_ID=
CASHFREE_CLIENT_SECRET=
CASHFREE_WEBHOOK_SECRET=      # optional override; leave empty (Cashfree signs with CASHFREE_CLIENT_SECRET)
CASHFREE_WEBHOOK_TOLERANCE_SECONDS=300  # Cashfree signed timestamp freshness window
CASHFREE_ENV=sandbox          # sandbox | production
CASHFREE_API_VERSION=2023-08-01
CASHFREE_RETURN_URL=https://<frontend-domain>/payment/result?order_id={order_id}
                              # hosted checkout redirect-back page; HTTPS in production

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=      # required; must match Razorpay Dashboard webhook secret
# RAZORPAY_API_BASE=          # optional; defaults to https://api.razorpay.com/v1
```

`CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` are accepted aliases for Cashfree client ID/secret.

Selection rules:

1. **New purchase**:
   - `PAYMENT_PROVIDER=cashfree` or `razorpay`: use that provider if configured; otherwise fall through to auto-detect.
   - `auto` or empty: auto-detect configured credentials. If both configured, Cashfree is preferred.
   - Neither configured: order is created `PENDING` with `provider: "unconfigured"`, purchase returns `202` with `gatewayCheckout.requiresGatewayConfiguration = true`.
2. **Webhook**:
   - Uses `:provider` from URL and must match the order's stored provider (`cashfree` or `razorpay`). Never switches gateways.
   - Requires valid raw-body signature; Cashfree additionally requires a fresh `x-webhook-timestamp` within ±`CASHFREE_WEBHOOK_TOLERANCE_SECONDS` (default 300s). Missing credentials/secrets fail closed (`401`).
3. **`/verify` status check**:
   - Read-only; never calls the gateway and never mutates the order. Reports webhook-confirmed order status from the local DB only.

Stored provider values on orders: `cashfree`, `razorpay`, `free_checkout`, `unconfigured` (plus `manual` possible for admin-created orders). Money fields are INR in API payloads; DB stores paise.

### 7.2 User purchase flow — exact order

```text
1. GET  /api/v1/course/courses/:courseIdOrSlug       [optional public/Bearer]
          └─ confirm course is PUBLISHED, price, mediums, enrollment window

2. POST /api/v1/auth/login/email                     [public]
          └─ get user accessToken (or signup → verify email)

2a. (Optional) POST /api/v1/payment/coupons/validate [Bearer user]
          Body: { courseId, couponCode }
          └─ verifies coupon exists/active/not expired/applicable and returns
             pricing breakdown without creating an order or consuming a use

3. POST /api/v1/payment/purchase                     [Bearer user]
          Body: { courseId, paymentMethod, couponCode? }
          (server automatically selects the course's default medium)
          ├─ Free course or 100% coupon → 201:
          │     data { enrollmentActivated:true, requiresPaymentConfirmation:false,
          │            order(SUCCESS, provider free_checkout), receipt, enrollment,
          │            gatewayCheckout:null }
          │     No gateway needed; go to step 8.
          └─ Paid → 202:
                data { enrollmentActivated:false, requiresPaymentConfirmation:true,
                       order(PENDING), gatewayCheckout(cashfree|razorpay),
                       receipt:null, enrollment:null }
                Next: complete checkout using gatewayCheckout.
                Gateway init failure → 502 (local order FAILED).
                Unconfigured gateway → 202 with requiresGatewayConfiguration:true.
                Client cannot activate paid enrollment via purchase body.

4. Complete checkout on the selected gateway:
   - Cashfree hosted checkout (no SDK): redirect browser to `gatewayCheckout.checkoutUrl`.
     Cashfree redirects back to `CASHFREE_RETURN_URL`; then poll status (step 7).
   - Razorpay: Checkout JS using `gatewayCheckout.key` + `gatewayCheckout.razorpayOrderId`.

5. Server-to-server signed webhook (the ONLY paid activation path):
   POST /api/v1/payment/webhook/cashfree             [signature headers, no Bearer]
   POST /api/v1/payment/webhook/razorpay             [signature header, no Bearer]
          └─ authenticated+processed: 200 data { handled:true, status:"SUCCESS"|"FAILED", orderNumber }
             authenticated but ignored/mismatched/unknown event: 200 data { handled:false, reason }
             invalid/missing/stale signature: 401
             malformed JSON: 400; > 10,000 bytes: 413; unsupported provider: 404

6. After webhook processing, check status (read-only; never contacts gateway):
   POST /api/v1/payment/verify                       [Bearer user]
          Body: { orderNumber, providerOrderId? } (legacy providerPaymentId/providerSignature ignored)
          ├─ 200 → order already SUCCESS via webhook + enrollment ACTIVE
          ├─ 202 → awaiting signed webhook confirmation
          └─ 402 → order FAILED/REFUNDED/CANCELLED

7. If still pending, poll:
   GET /api/v1/payment/orders/:orderNumber/status     [Bearer user]
          └─ { order, receipt, enrollment }
             receipt and enrollment are non-null only when order.status === "SUCCESS".
             Repeat until SUCCESS, or stop on FAILED.

8. GET /api/v1/course/my-enrollments                  [Bearer user]
          └─ enrollment is now visible; proceed with learning flow.
```

#### Purchase request fields

| Field | Type | Required | Meaning |
| --- | --- | --- | --- |
| `courseId` | UUID | Yes | Published course to buy; must be within `startDate`/`endDate` window. |
| `paymentMethod` | enum | Yes | `upi_gpay`, `upi_phonepe`, `card`, `netbanking`, `wallet`. |
| `couponCode` | string (max 50) | No | Validated server-side: active, date window, course scope, maxUses, minOrderAmount. |

Purchase checks: course exists/published (`404`), enrollment window open (`400`), no active non-expired enrollment (`409`). `medium` and `expectedTotalAmount` are not read from the request; server chooses the default course medium (`language` if in `mediums`, else first medium, fallback `Hinglish`). `couponCode` is ignored for free courses so it is never consumed. Server computes base price, course discount, coupon discount and final amount in paise. Free/full-discount path finalizes transaction + enrollment immediately. Paid path always creates the local order in `PENDING` and never activates enrollment; legacy `paymentVerification` input is not accepted.

Gateway checkout payload key fields:

- Cashfree: `provider:"cashfree"`, `orderId`/`orderNumber`/`providerOrderId` (merchant `ORD-...`), `cfOrderId`, `paymentSessionId`, `checkoutUrl` (hosted checkout URL), `returnUrl`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`.
- Razorpay: `provider:"razorpay"`, `orderId`/`providerOrderId`/`razorpayOrderId` (`order_...`), `razorpayKeyId`/`key`, `orderNumber`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`, `notes` (`order_number`, `course_id`, `user_id`, `payment_method`), `prefill`.

#### `/verify` behavior (read-only status check)

- Finds local order by `orderNumber` + authenticated user (`404` if missing/not owner).
- If order has `providerOrderId` and request sends a different one → `400`.
- If already `SUCCESS` → idempotent `200` with existing order/receipt/enrollment.
- If `FAILED`/`REFUNDED`/`CANCELLED` → `402` with stored failure reason.
- Otherwise → `202` "Awaiting signed payment webhook confirmation".
- Never calls Cashfree/Razorpay and never modifies order/enrollment. `providerPaymentId`/`providerSignature` fields in the legacy schema are ignored.

#### Webhook behavior (secure paid activation for both providers)

| Provider | URL | Required headers | Signature |
| --- | --- | --- | --- |
| Cashfree | `POST /api/v1/payment/webhook/cashfree` | `x-webhook-signature`, `x-webhook-timestamp` | `Base64(HMAC_SHA256(timestamp + rawBody, CASHFREE_WEBHOOK_SECRET || CASHFREE_CLIENT_SECRET))` |
| Razorpay | `POST /api/v1/payment/webhook/razorpay` | `x-razorpay-signature` | `Hex(HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET))` |

- Raw body preserved (`parse: "none"`), signature compared timing-safely, capped at 10,000 bytes (`413`).
- Cashfree timestamp: Unix seconds or milliseconds; must be within ±`CASHFREE_WEBHOOK_TOLERANCE_SECONDS` (default 300s) of server time, else `401` (replay protection). Cashfree normally signs with `CASHFREE_CLIENT_SECRET`; leave `CASHFREE_WEBHOOK_SECRET` empty unless using a different signing secret.
- Razorpay requires `RAZORPAY_WEBHOOK_SECRET` matching Dashboard → Webhooks; missing/wrong secret → `401`.
- Cashfree success events: `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_SUCCESS`; failure events: `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_FAILED`, `PAYMENT_USER_DROPPED_WEBHOOK`, `PAYMENT_USER_DROPPED`. Success requires matching order/payment IDs, `payment_status SUCCESS`, captured, valid payment ID, and matching order/payment amount+currency.
- Razorpay success events: `payment.captured`, `order.paid`; failure event: `payment.failed`. Success requires captured payment, non-empty payment ID, consistent order/payment order IDs, and consistent order/payment amount+currency when order entity present.
- Handler finds local order by provider order ID, requires `order.provider === :provider`, validates any order/course/user references present, and requires event amount (paise) + currency to exactly match the local order. Mismatch → `200 handled:false`.
- Success → row-locked transaction finalizes order `SUCCESS`, creates/reactivates/restores an `ACTIVE` enrollment, writes receipt/provider IDs; already `SUCCESS` returns existing order/enrollment with `alreadyProcessed:true` (idempotent; no duplicate enrollment/coupon usage); `REFUNDED`/`CANCELLED` ignored. Webhook finalization re-checks provider/order ID/amount/currency under the row lock and rejects concurrent changes (`handled:false`). A paid order still finalizes if the user already has an active enrollment (reusing it) or if a coupon's limit/validity changed after checkout (coupon usage is then not incremented); zero-amount coupon orders still fail closed when the coupon is no longer usable.
- Failure → marks order `FAILED` only when not `SUCCESS`/`REFUNDED`/`CANCELLED`; late failure never regresses `SUCCESS`.
- Duplicate/retried/concurrent events are safe due order-state idempotency, conditional updates and row locking.
- Authenticated ignored/mismatched/unknown events return `200 handled:false` so gateway does not retry endlessly.

#### Finalization transaction

`finalizeOrderSuccessAndEnrollTx`:

1. Locks order (`FOR UPDATE`); if already `SUCCESS`, returns existing order + enrollment (`alreadyProcessed: true`). Rejects `REFUNDED`/`CANCELLED` (`409`). Webhook finalization also re-checks provider, provider order ID, amount and currency under the lock (`409` if changed).
2. Rejects a `providerOrderId` already attached to another non-deleted order (`409`).
3. Locks the user row to serialize concurrent finalizations; ensures course still exists and is not soft-deleted (`404` otherwise; unpublished/archived after checkout is allowed).
4. Finds `(userId, courseId)` enrollment including soft-deleted rows: reuses an active non-expired enrollment (paid order still finalizes) or restores/reactivates an existing inactive/expired/soft-deleted row; otherwise inserts a new enrollment.
5. If a coupon discount was applied (`couponDiscountPaise > 0`), increments `usedCount` atomically only while still active/in-window/under `maxUses`. Zero-amount orders fail closed (`400`) when the coupon is no longer usable; paid orders log a warning and still finalize at the captured amount without incrementing.
6. Marks order `SUCCESS`, writes receipt number, provider IDs, gateway response, clears failure reason, sets `paidAt`.
7. Computes validity from future course `validUntil`, else `now + validityDays` (default 365 days); sets enrollment `ACTIVE` with fresh dates/medium (preserving progress fields on reactivation) and increments `enrolledCount`.

### 7.3 User/webhook payment endpoints

| Method & full path | Auth | Input | What it does | Result → next effect |
| --- | --- | --- | --- | --- |
| `POST /api/v1/payment/coupons/validate` | User access Bearer | `{ courseId, couponCode }` | Validates coupon existence, active state, course applicability, start/expiry window, usage limit, minimum order amount and returns calculated discount/final price. Never consumes a use or creates an order. Same rules as purchase. | `200` `{ valid:true, couponCode, discountType, discountValue, maxDiscount, minOrderAmount, startsAt, expiresAt, pricing:{ originalAmount, courseDiscountAmount, couponDiscountAmount, finalAmount, currency } }`; `400` invalid/inactive/expired/not-started/wrong-course/usage-limit/min-order/free-course; `401` auth; `422` body validation. Next: optionally show discount, then purchase with same `couponCode`. |
| `POST /api/v1/payment/purchase` | User access Bearer | `{ courseId, paymentMethod, couponCode? }` | Computes pricing server-side with course default medium, validates course/coupon/enrollment; free/full discount finalizes immediately; paid creates provider order in `PENDING` without enrollment. Legacy `paymentVerification` is not accepted. | `201` free success with order+receipt+enrollment; `202` paid PENDING + gatewayCheckout; `502` gateway init failure. Next: gateway checkout → signed webhook → verify/status. |
| `POST /api/v1/payment/verify` | User access Bearer | `{ orderNumber, providerOrderId? }` (legacy `providerPaymentId?`, `providerSignature?` accepted but ignored) | Read-only check of own order's webhook-confirmed status; never calls gateway or mutates order/enrollment. Validates stored `providerOrderId` mismatch (`400`). | `200` already SUCCESS + receipt + enrollment; `202` awaiting signed webhook; `402` FAILED/REFUNDED/CANCELLED. Next: poll status or access course on 200. |
| `GET /api/v1/payment/orders/:orderNumber/status` | User access Bearer | Path order number. | Returns authenticated user's own order details, receipt (if SUCCESS) and active enrollment (if SUCCESS). | `200 { order, receipt, enrollment }`; `404` if missing/not owned. Next: if SUCCESS open course; if PENDING wait for webhook. |
| `POST /api/v1/payment/webhook/:provider` | Provider signature only | Raw provider JSON + signature headers; `:provider` = `cashfree` or `razorpay`. | Verifies timing-safe raw-body signature (Cashfree also timestamp freshness), matches local order/provider/references/amount/currency, finalizes success + enrollment idempotently or marks failure without regressing SUCCESS. | Authenticated request: `200 { handled:true, status, orderNumber, alreadyProcessed? }` or `200 { handled:false, reason }`. Invalid/missing/stale signature `401`, unsupported provider `404`, malformed JSON `400`, too large `413`. Next: user status becomes SUCCESS/FAILED. |

### 7.4 Admin payment flow & all 6 endpoints

Admin payment routes require permission `payment:manage` — only `SUPER_ADMIN` and env admin have it. Regular `ADMIN` receives `403`.

```text
1. POST /api/v1/admin/auth/login
      └─ admin token must belong to SUPER_ADMIN

2. GET  /api/v1/admin/payment-orders?userId=&courseId=&status=
      └─ inspect existing orders

3. POST /api/v1/admin/payment-orders
      └─ create manual/backfill order
         ├─ status SUCCESS → immediately finalizes order + activates enrollment
         └─ other status → returns order + enrollment:null

4. PATCH/PUT /api/v1/admin/payment-orders/:orderId
      └─ update non-success order; setting status SUCCESS finalizes + enrolls

5. POST /api/v1/admin/payment-orders/:orderId/verify
      └─ manual override (does NOT call Cashfree/Razorpay):
         CREATED/PENDING/FAILED → SUCCESS + enrollment
         already SUCCESS → idempotent existing order/enrollment
         REFUNDED/CANCELLED → 409

6. DELETE /api/v1/admin/payment-orders/:orderId
      └─ soft-delete order only; existing enrollment is NOT revoked
```

| Method & full path | Permission | Input | What it does | Result → next effect |
| --- | --- | --- | --- | --- |
| `GET /api/v1/admin/payment-orders` | `payment:manage` | Optional query `userId`, `courseId`, `status` (`CREATED`/`PENDING`/`SUCCESS`/`FAILED`/`REFUNDED`/`CANCELLED`). | Lists all orders with formatted amounts in INR, provider IDs, receipt, status, metadata. | `200` orders[] (formatted with `orderId` UUID). Next: inspect or update a specific order. |
| `POST /api/v1/admin/payment-orders` | `payment:manage` | Required `userId`, `courseId`, `paymentMethod`; optional `orderNumber`, `medium`, `couponId`/`couponCode`, `provider`, provider IDs/signature, `currency`, amounts, `expectedTotalAmount`, `status` (default `PENDING`), `receiptNumber`, `paidAt`, `failureReason`, `gatewayResponse`, `metadata`. | Creates manual/backfill order; validates user/course/medium/coupon/amount equation `finalAmount = baseAmount - courseDiscount - couponDiscount`. `SUCCESS` auto-generates receipt/paidAt and runs finalize+enroll transaction. | `201` `{ order, enrollment }` (enrollment non-null for SUCCESS, null otherwise). Next: if PENDING, verify override or update; enrollment immediately lets user access course when SUCCESS. |
| `PATCH /api/v1/admin/payment-orders/:orderId` | `payment:manage` | Any subset of patch fields; at least one. | Updates order details. For existing SUCCESS, cannot change status away from SUCCESS (`409`) or change amounts (`409`). Non-success → `status:"SUCCESS"` triggers finalization+enrollment and applies other supplied fields; REFUNDED/CANCELLED → SUCCESS is `409`; FAILED/CANCELLED clears `paidAt`. | `200` `{ order, enrollment }` (enrollment for newly finalized SUCCESS, else null). |
| `PUT /api/v1/admin/payment-orders/:orderId` | `payment:manage` | Replace semantics for order fields (same patch schema but replace mode). | Replaces mutable order details, preserving required consistency. Setting SUCCESS triggers finalization+enrollment; REFUNDED/CANCELLED → SUCCESS is `409`. | `200` updated/replaced order + enrollment when SUCCESS. |
| `POST /api/v1/admin/payment-orders/:orderId/verify` | `payment:manage` | Optional `{ providerOrderId?, providerPaymentId?, providerSignature?, receiptNumber?, gatewayResponse?, metadata? }`. | Manual override: does not contact gateway. For not-SUCCESS orders only CREATED/PENDING/FAILED allowed; generates receipt if omitted; runs finalize+enroll; optionally updates metadata. | `200` `{ order, enrollment }`. Already SUCCESS idempotently returns current order + enrollment. REFUNDED/CANCELLED `409`. Next: user enrollment active. |
| `DELETE /api/v1/admin/payment-orders/:orderId` | `payment:manage` | Path order UUID. | Soft-deletes payment order. | `200 { id, deleted:true }`. Does not revoke an existing enrollment. |

### 7.5 Secure Webhook Payment Test — Cashfree & Razorpay

Paid enrollment activates **only** after a validly signed gateway webhook is processed. `POST /api/v1/payment/verify` is read-only and cannot activate enrollment. Because providers cannot reach `localhost`, configure a public HTTPS tunnel/reverse proxy for the test port and register the dashboard webhook URL:

- Cashfree: `https://<public-domain>/api/v1/payment/webhook/cashfree`
- Razorpay: `https://<public-domain>/api/v1/payment/webhook/razorpay`

#### A. Cashfree sandbox — local end-to-end test

Prerequisites:

```dotenv
PAYMENT_PROVIDER=cashfree
CASHFREE_ENV=sandbox
CASHFREE_CLIENT_ID=<sandbox client id>
CASHFREE_CLIENT_SECRET=<sandbox secret>
# Leave empty normally; Cashfree signs webhooks with CASHFREE_CLIENT_SECRET.
CASHFREE_WEBHOOK_SECRET=
CASHFREE_WEBHOOK_TOLERANCE_SECONDS=300
```

Checks:

1. Start the server on its configured port (current local `.env` uses `PORT=5001`; macOS AirPlay can occupy `5000`): `bun run src/server.ts`.
2. `curl http://localhost:5001/health` must return healthy.
3. At least one **PUBLISHED paid course** must exist (`isFree: false`, `price > 0`, valid `mediums`). If `GET /api/v1/course/courses` is empty, publish one via admin `PATCH /api/v1/admin/courses/:courseId { "status": "PUBLISHED" }`.
4. Use a verified user's access token (from `POST /api/v1/auth/login/email`), not an admin token.
5. For real webhook delivery, expose port `5001` over public HTTPS and configure the Cashfree sandbox dashboard webhook URL above. Do not put a separate value in `CASHFREE_WEBHOOK_SECRET` unless you intentionally sign with one — Cashfree uses your client secret.

Step 1 — Get a published paid course:

```bash
BASE=http://localhost:5001
curl -sS "$BASE/api/v1/course/courses?limit=50" | jq
# If empty: admin login -> GET /api/v1/admin/courses -> PATCH /api/v1/admin/courses/<courseId>
# with Authorization: Bearer <adminToken> and { "status": "PUBLISHED" }
```

Note the course `id`, `price` and `isFree`.

Step 2 — Login as a verified user:

```bash
curl -sS -X POST "$BASE/api/v1/auth/login/email" \
  -H 'Content-Type: application/json' \
  -d '{"email":"<verified-user-email>","password":"<password>"}' | jq
export USER_ACCESS='<data.cookies.accessToken>'
```

If unverified, complete login OTP → `POST /api/v1/auth/verify/email` (or signup then verify).

Step 3 — Create the Cashfree purchase order:

```bash
curl -sS -X POST "$BASE/api/v1/payment/purchase" \
  -H "Authorization: Bearer $USER_ACCESS" \
  -H 'Content-Type: application/json' \
  -d '{
    "courseId": "<published-course-uuid>",
    "paymentMethod": "upi_gpay"
  }' | jq
```

Expected for a paid course:

- HTTP `202`
- `data.order.status === "PENDING"`, `data.order.provider === "cashfree"`
- `data.order.orderNumber` looks like `ORD-...`
- `data.receipt === null`, `data.enrollment === null`, `data.enrollmentActivated === false`
- `data.gatewayCheckout.provider === "cashfree"` with `checkoutUrl` present (and `paymentSessionId` present) and matching `amount`/`amountPaise`

```bash
export ORDER_NUMBER='<data.order.orderNumber>'
export PROVIDER_ORDER_ID='<data.gatewayCheckout.providerOrderId>'
export CHECKOUT_URL='<data.gatewayCheckout.checkoutUrl>'
```

`checkoutUrl` is `https://payments-test.cashfree.com/order/#<paymentSessionId>` in sandbox and `https://payments.cashfree.com/order/#<paymentSessionId>` in production. If you get `202` with `requiresGatewayConfiguration: true` / `provider:"unconfigured"`, Cashfree credentials are missing. `400`/`409` means paid+published course missing or user already actively enrolled.

Step 4 — Complete the Cashfree sandbox payment (hosted checkout, no browser SDK):

- Redirect the browser to `checkoutUrl` (or simply open `https://payments-test.cashfree.com/order/#<PAYMENT_SESSION_ID>` manually for testing).
- After payment/failure/cancel, Cashfree redirects the browser to `returnUrl` (from `CASHFREE_RETURN_URL`, with `order_id` query param). That redirect is display-only; poll the status API to confirm.

Use Cashfree sandbox instruments: UPI VPA `testsuccess@gocash` for success (`testfailure@gocash` / `testinvalid@gocash` for failure). For sandbox cards use the official Cashfree test-card table (fixed metadata expiry `03/2028`, CVV `123`, cardholder name `Test`, OTP `111000`). Never use real cards in sandbox.

Step 5 — Confirm the signed webhook was processed:

- Expose the server via HTTPS tunnel (e.g. `https://<public-domain>`) and set the Cashfree sandbox webhook URL to `https://<public-domain>/api/v1/payment/webhook/cashfree`.
- On successful checkout, Cashfree sends `PAYMENT_SUCCESS_WEBHOOK` (or `PAYMENT_FAILED_WEBHOOK` on failure) with `x-webhook-signature` + `x-webhook-timestamp`. The backend verifies `Base64(HMAC-SHA256(timestamp + rawBody, CASHFREE_CLIENT_SECRET))`, timestamp freshness (±300s), order/provider, references, amount and currency, then atomically marks the order `SUCCESS` and activates enrollment.
- Server log should show `Payment webhook finalized order` with `alreadyProcessed:false`. A duplicate delivery is safe and logs `alreadyProcessed:true`.
- A late failure webhook after success is ignored and never regresses the order.
- **Without a public webhook delivery, the order correctly stays `PENDING` and no enrollment is created.**

Step 6 — Read-only verification and status checks:

```bash
curl -sS -X POST "$BASE/api/v1/payment/verify" \
  -H "Authorization: Bearer $USER_ACCESS" \
  -H 'Content-Type: application/json' \
  -d "{
    \"orderNumber\": \"$ORDER_NUMBER\",
    \"providerOrderId\": \"$PROVIDER_ORDER_ID\"
  }" | jq

curl -sS "$BASE/api/v1/payment/orders/$ORDER_NUMBER/status" \
  -H "Authorization: Bearer $USER_ACCESS" | jq
```

| Response | Meaning |
| --- | --- |
| HTTP `200`, `data.order.status === "SUCCESS"`, `data.enrollment.status === "ACTIVE"`, `data.receipt` present | Signed webhook confirmed payment and activated enrollment |
| HTTP `202`, `data.order.status === "PENDING"`, `receipt: null`, `enrollment: null` | Webhook not received/processed yet; finish checkout or check webhook tunnel/dashboard/logs |
| HTTP `402`, `data.order.status === "FAILED"` | Signed failure webhook marked order failed (or order REFUNDED/CANCELLED) |
| HTTP `400` | Request `providerOrderId` differs from stored order's `providerOrderId` |
| HTTP `404` | Order not found for this user (check token/order number) |

`/verify` never calls Cashfree and never activates enrollment; it only reports the stored webhook-confirmed state. `receipt` and `enrollment` appear only after `order.status === "SUCCESS"`.

Step 7 — Confirm the course was actually purchased:

```bash
curl -sS "$BASE/api/v1/course/my-enrollments" \
  -H "Authorization: Bearer $USER_ACCESS" | jq

curl -sS "$BASE/api/v1/course/my-enrollments/<courseId-or-enrollmentId>" \
  -H "Authorization: Bearer $USER_ACCESS" | jq
```

All must be true: status endpoint shows `SUCCESS` + non-null `receipt`; `enrollment.status === "ACTIVE"` with matching `courseId`/`userId`; `/course/my-enrollments` includes the course with matching `medium`/validity; enrolled course detail returns subjects/chapters/lectures; course `enrolledCount` incremented and a repeat purchase returns `409`.

#### B. Razorpay test — webhook setup and flow

```dotenv
PAYMENT_PROVIDER=razorpay        # set explicitly if Cashfree creds are also present
RAZORPAY_KEY_ID=<test key id>
RAZORPAY_KEY_SECRET=<test key secret>
RAZORPAY_WEBHOOK_SECRET=<secret set on Razorpay Dashboard -> Webhooks>
```

1. In Razorpay Dashboard (Test mode) → Webhooks, create a webhook URL `https://<public-domain>/api/v1/payment/webhook/razorpay` and enable `payment.captured`, `order.paid`, `payment.failed` events (or your required payment events). Copy the shown webhook secret into `RAZORPAY_WEBHOOK_SECRET`; without it all Razorpay webhooks return `401`.
2. `POST /api/v1/payment/purchase` returns `202` with `order.provider === "razorpay"`, `order.status === "PENDING"`, `gatewayCheckout.key` (`rzp_test_...`) and `gatewayCheckout.razorpayOrderId` (`order_...`). No enrollment is created.
3. Complete checkout in Razorpay Test mode using your test payment method; Razorpay posts signed `payment.captured` or `order.paid` with `x-razorpay-signature = Hex(HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET))`. Backend verifies signature, captured payment, order/payment ID consistency, references, amount (paise) and currency, then finalizes `SUCCESS` + enrollment idempotently.
4. `POST /api/v1/payment/verify` then returns `200` with `receipt` and active `enrollment`; before webhook it returns `202`. `payment.failed` marks the order `FAILED` (checkout failure) but never overwrites an already-`SUCCESS` order.
5. Use a public tunnel for local webhook delivery. `localhost` alone cannot receive Razorpay webhooks, and `/verify` cannot substitute for webhook activation.

#### C. Webhook security regression checks (both providers)

- Missing/invalid signature or missing Cashfree timestamp → `401`.
- Cashfree timestamp older/newer than `CASHFREE_WEBHOOK_TOLERANCE_SECONDS` → `401` (replay protection).
- Unsupported provider path → `404`; malformed JSON → `400`; raw body >10,000 bytes → `413`.
- Signed event for wrong provider, mismatched order/course/user reference, amount or currency → `200 handled:false` and order unchanged.
- Duplicate success webhook → `200 handled:true`, `alreadyProcessed:true`, exactly one enrollment/receipt/coupon usage.
- Late `FAILED` event after `SUCCESS` → `200 handled:false`, order stays `SUCCESS` and enrollment stays `ACTIVE`.

---

## 8. Practice Test Module — Admin & User Flows

Base paths:

- User/public tests: **`/api/v1/test`**
- Admin tests/attempts: **`/api/v1/admin`** with permission `test:manage` (both `ADMIN` and `SUPER_ADMIN` have it).

Only `PUBLISHED` tests are visible/attemptable by users. `DRAFT` and `ARCHIVED` tests are admin-only.

### 8.1 Admin test creation flow — exact order

```text
1.  POST /api/v1/admin/auth/login
        └─ returns admin accessToken

2.  GET  /api/v1/admin/tests                                  [optional list; test:manage]
        Query: search, type (tests|quiz|pyq), status (DRAFT|PUBLISHED|ARCHIVED),
               subject, year, page, limit

3.  POST /api/v1/admin/tests                                  [test:manage]
        Body: required type, title, subject, durationMinutes;
              optional slug, description, positiveMarks, negativeMarks,
              year, chapter, xpReward, badgeLabel, isHighlighted, instructions,
              status (default PUBLISHED; use DRAFT to build first), displayOrder
        Result: test with id + slug
        └─ save test.id as :testId

4.  POST /api/v1/admin/tests/:testId/sections                 [test:manage]
        Body: { name, displayOrder? }
        Result: section.id
        └─ save section.id for questions

5.  POST /api/v1/admin/tests/:testId/questions                [test:manage]
        Body: { sectionId, question, options[4 strings], correctIndex (0..3),
                explanation?, topperTimeSec?, displayOrder? }
        Result: question.id

6.  POST /api/v1/admin/tests/:testId/solved-questions         [test:manage, PYQ]
        Body: { section, marks (1..1000), question, answer, steps[]?, displayOrder? }

7.  PATCH /api/v1/admin/tests/:testId                         [test:manage]
        Body: { "status": "PUBLISHED" } if created as DRAFT

8.  GET  /api/v1/admin/tests/:testId                          [test:manage]
        └─ verify full bundle: test, sections, questions, solvedPaperQuestions, attemptsCount

9.  GET  /api/v1/admin/test-attempts?testId=&userId=&page=&limit=
    GET  /api/v1/admin/test-attempts/:attemptId
    DELETE /api/v1/admin/test-attempts/:attemptId
```

Test create defaults: `positiveMarks: 4`, `negativeMarks: 1`, `status: "PUBLISHED"`, `isHighlighted: false`, `instructions: []`, `durationMinutes` 1..1440. `slug` auto-generated from title when omitted and must be unique. Section `name` is unique within the test. Each question requires exactly 4 options and `correctIndex` 0..3.

### 8.2 Every admin test endpoint

All routes below require `test:manage`.

| Method & full path | What it means / what it does | Result → next effect |
| --- | --- | --- |
| `GET /api/v1/admin/tests` | Lists tests in all statuses. Query: `search`, `type`, `status`, `subject`, `year`, `page`, `limit`. | `200` admin tests list with sections, question counts, total marks, attempt counts. Next: pick `testId`. |
| `GET /api/v1/admin/tests/:testId` | Loads full test bundle. | `200` `{ test, questions[], solvedPaperQuestions[], attemptsCount }`. Next: verify content before publishing or editing. |
| `POST /api/v1/admin/tests` | Creates test/quiz/PYQ container with title, subject, type, duration, marking scheme, etc. | `201` test with `id` + slug. Next: add sections. |
| `PATCH /api/v1/admin/tests/:testId` | Partially updates test fields, including `status`. | `200` updated test. Setting `PUBLISHED` exposes it to users; `DRAFT`/`ARCHIVED` hides from user APIs. |
| `PUT /api/v1/admin/tests/:testId` | Replaces core test fields using create contract, keeping existing sections/questions. | `200` replaced test. |
| `DELETE /api/v1/admin/tests/:testId` | Soft-deletes test and cascades soft delete to sections, questions and solved-paper questions. | `200` delete result. Test disappears from admin/user queries. |
| `POST /api/v1/admin/tests/:testId/sections` | Creates section inside test with unique name. | `201` section with `id`. Next: create questions with this `sectionId`. |
| `PATCH /api/v1/admin/tests/:testId/sections/:sectionId` | Updates section name/order. | `200` updated section. |
| `DELETE /api/v1/admin/tests/:testId/sections/:sectionId` | Soft-deletes section and its questions. | `200` delete result. Section/questions removed from test bundle. |
| `POST /api/v1/admin/tests/:testId/questions` | Creates MCQ with 4 options, correct index, optional explanation/topper time. | `201` question with `id`. Next: user detail/attempt uses this question ID. |
| `PATCH /api/v1/admin/tests/:testId/questions/:questionId` | Updates question fields; can move question to another section via `sectionId`. | `200` updated question. |
| `DELETE /api/v1/admin/tests/:testId/questions/:questionId` | Soft-deletes question. | `200` delete result. Question excluded from attempts/bookmarks/details. |
| `POST /api/v1/admin/tests/:testId/solved-questions` | Adds subjective solved-paper question (section, marks, question, answer, steps). | `201` solved question with `id`. Next: shown in PYQ detail/solutions. |
| `PATCH /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId` | Updates solved-paper question. | `200` updated solved question. |
| `DELETE /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId` | Soft-deletes solved-paper question. | `200` delete result. Removed from PYQ detail. |
| `GET /api/v1/admin/test-attempts` | Lists attempts across users. Optional query `testId`, `userId`, `page`, `limit`. | `200` attempts list + pagination. Next: inspect attempt or delete. |
| `GET /api/v1/admin/test-attempts/:attemptId` | Gets one attempt including user ID and score fields. | `200` attempt details; `404` if missing/deleted. |
| `DELETE /api/v1/admin/test-attempts/:attemptId` | Soft-deletes an attempt. | `200` delete result. User attempt APIs no longer return it. |

### 8.3 User test flow — exact order

```text
1. GET  /api/v1/test/tests                                    [public / optional user Bearer]
        Query: search, type, subject, year, highlighted, page, limit (max 50)
        └─ returns published tests + pagination
           With valid user Bearer, each test has attempted + lastAttempt.

2. GET  /api/v1/test/tests/:testIdOrSlug                      [public / optional user Bearer]
        └─ returns details, instructions, sections, questions[] (IDs, options,
           correctIndex, explanation), solvedPaperQuestions[], lastAttempt.
           Use questions[].id as keys in the attempt answers map.

3. POST /api/v1/auth/login/email                              [public]
        └─ returns user accessToken (new users: signup → verify email)

4. POST /api/v1/test/tests/:testIdOrSlug/attempts             [Bearer user]
        Body: { answers: { questionId: optionIndex }, reviewIds?, timeTakenSec? }
        └─ server validates question IDs, scores answers, returns 201 attempt
           with attemptId (`id`), scorecard, answers, reviewIds, subjectBreakdown.

5. GET  /api/v1/test/attempts?testId=&page=&limit=            [Bearer user]
        └─ own attempt history, newest first + pagination

6. GET  /api/v1/test/attempts/:attemptId                      [Bearer user]
        └─ { attempt, test summary | null }

7. GET  /api/v1/test/attempts/:attemptId/solutions            [Bearer user]
        └─ { attempt, test full detail with correctIndex, explanation, solvedPaperQuestions }

8. GET  /api/v1/test/bookmarks                                [Bearer user]
        └─ { questionIds[] }
   POST /api/v1/test/questions/:questionId/bookmark           [Bearer user]
        └─ toggles bookmark; returns { questionId, bookmarked: true|false }
   DELETE /api/v1/test/questions/:questionId/bookmark         [Bearer user]
        └─ idempotently removes bookmark; returns { questionId, bookmarked:false }

9. GET  /api/v1/test/stats                                    [Bearer user]
        └─ totalAttempts, quizStreakDays, totalXp, quizzesCompleted,
           bookmarkedQuestionsCount
```

#### Attempt scoring and request rules

- `answers`: map of `questionId -> chosen option index (0..3)`; omitted questions count as skipped.
- `reviewIds`: optional question UUIDs that must belong to the test.
- `timeTakenSec`: optional integer 0..86400.
- Unknown question IDs in `answers`/`reviewIds` return `400`; test with no questions returns `400`; non-published/non-existent test returns `404`.
- Server scoring:
  - `correctCount`, `wrongCount`, `skippedCount`
  - `score = correctCount × positiveMarks − wrongCount × negativeMarks` (may be negative)
  - `accuracyPercent = round(correct / (correct + wrong) × 100)`; `0` if none attempted
  - `subjectBreakdown` grouped by section name in section order
  - `totalMarks = questionCount × positiveMarks`
- Attempt response `201` includes `id` (use as `attemptId`), `testId`, `title`, `type`, `score`, `totalMarks`, counts, `accuracyPercent`, `timeTakenSec`, `submittedAt`, `answers`, `reviewIds`, `subjectBreakdown`.

#### Stats calculation

- `totalAttempts`: count of user's non-deleted attempts.
- `totalXp`: sum of each distinct completed quiz test's `xpReward` (fallback 50 when null).
- `quizStreakDays`: consecutive UTC days with at least one quiz attempt, allowing today or yesterday as the anchor.
- `quizzesCompleted`: distinct `quiz`-type tests attempted.
- `bookmarkedQuestionsCount`: active bookmarks on non-deleted questions.

### 8.4 Every user test endpoint

| Method & full path | Auth | Input | What it does | Result → next effect |
| --- | --- | --- | --- | --- |
| `GET /api/v1/test/tests` | Optional user Bearer | Query: `search`, `type` (`tests`/`quiz`/`pyq`), `subject`, `year`, `highlighted`, `page`, `limit` (max 50). | Lists published tests/quizzes/PYQs with sections, marks, attempt summary. Optional valid token adds per-test `attempted` + `lastAttempt`; invalid/admin token ignored. | `200 { tests[], pagination }`. Next: open test detail. |
| `GET /api/v1/test/tests/:testIdOrSlug` | Optional user Bearer | Path UUID or slug. | Returns published test detail with instructions, sections, ordered questions (including correctIndex/explanation), solvedPaperQuestions for PYQs, and `lastAttempt` if authenticated. | `200` detail; `404` for draft/archived/deleted/unknown. Next: submit attempt using question IDs. |
| `POST /api/v1/test/tests/:testIdOrSlug/attempts` | User access Bearer | `{ answers:{ [questionId]: 0..3 }, reviewIds?, timeTakenSec? }` | Validates test is published and all question IDs belong to it; computes score/accuracy/section breakdown; stores attempt. | `201` attempt scorecard (attempt `id`). Next: view result/solutions or history. |
| `GET /api/v1/test/attempts` | User access Bearer | Optional query `testId`, `page`, `limit` (max 50). | Lists authenticated user's attempts, newest first. | `200 { attempts[], pagination }`. Next: open a specific attempt. |
| `GET /api/v1/test/attempts/:attemptId` | User access Bearer | Path attempt UUID. | Returns owner-only attempt and related test summary. Other users/missing/deleted → `404`. | `200 { attempt, test }`. Next: solutions or retake test. |
| `GET /api/v1/test/attempts/:attemptId/solutions` | User access Bearer | Path attempt UUID. | Returns owner-only attempt plus full test detail containing `questions[].correctIndex`, explanations and `solvedPaperQuestions[]`. | `200 { attempt, test }`. Next: review answers/explanations in UI. |
| `GET /api/v1/test/bookmarks` | User access Bearer | None. | Lists user's bookmarked question IDs (soft-deleted questions excluded), newest first. | `200 { questionIds[] }`. Next: fetch test detail or toggle bookmark. |
| `POST /api/v1/test/questions/:questionId/bookmark` | User access Bearer | Path question UUID. | Toggles bookmark for a question belonging to a published test (`404` otherwise). | `200 { questionId, bookmarked: true|false }`. Next: `GET /api/v1/test/bookmarks` reflects it. |
| `DELETE /api/v1/test/questions/:questionId/bookmark` | User access Bearer | Path question UUID. | Idempotently removes bookmark. | `200 { questionId, bookmarked:false }`. |
| `GET /api/v1/test/stats` | User access Bearer | None. | Computes user's practice stats: attempts, quiz streak, XP, distinct quizzes completed, bookmark count. | `200 { totalAttempts, quizStreakDays, totalXp, quizzesCompleted, bookmarkedQuestionsCount }`. |

---

## 9. Combined End-to-End Journeys

### Journey A — Admin creates everything from scratch

```text
1. POST /api/v1/admin/auth/login
   └─ admin accessToken (SUPER_ADMIN if env admin or DB super admin)

2. Optional faculty:
   POST /api/v1/admin/faculties
   └─ facultyId

3. Course shell:
   POST /api/v1/admin/courses { slug, title, category, classLevel,
                                originalPrice, price, status:"DRAFT" }
   └─ courseId

4. Curriculum:
   POST /api/v1/admin/courses/:courseId/subjects
   └─ subjectId
   POST /api/v1/admin/subjects/:subjectId/chapters
   └─ chapterId
   POST /api/v1/admin/chapters/:chapterId/lectures
   └─ lectureId

5. Learning resources:
   POST /api/v1/admin/courses/:courseId/materials
   (scope BATCH → hierarchy optional (submitted IDs preserved);
    SUBJECT → subjectId; CHAPTER → sectionId=chapterId;
    LESSON → lessonId=lectureId)

6. Optional scheduling/social proof:
   POST /api/v1/admin/courses/:courseId/faculties { facultyId, role? }
   POST /api/v1/admin/courses/:courseId/timetable { title, startTime, endTime, ... }

7. Optional pricing/batches:
   POST /api/v1/admin/coupons { code, discountType, discountValue, courseId? }
   POST /api/v1/admin/batches { name }
   POST /api/v1/admin/batches/:batchId/courses { courseId }

8. Publish course:
   PATCH /api/v1/admin/courses/:courseId { "status": "PUBLISHED" }
   GET   /api/v1/admin/courses/:courseId   ← verify full bundle

9. Optional tests:
   POST /api/v1/admin/tests { type, title, subject, durationMinutes, status:"DRAFT" }
   └─ testId
   POST /api/v1/admin/tests/:testId/sections
   └─ sectionId
   POST /api/v1/admin/tests/:testId/questions { sectionId, question, options, correctIndex }
   POST /api/v1/admin/tests/:testId/solved-questions (PYQ)
   PATCH /api/v1/admin/tests/:testId { "status": "PUBLISHED" }
```

### Journey B — Student discovers, buys and learns a course

```text
1. GET  /api/v1/course/courses
   └─ browse published courses

2. GET  /api/v1/course/courses/:courseIdOrSlug
   └─ inspect subjects/pricing/mediums/validity/coupons

3. New user:
   POST /api/v1/auth/signup/email { email, password, consent:true, referralCode? }
   → POST /api/v1/auth/verify/email { email, otp }
   Existing verified user:
   POST /api/v1/auth/login/email { email, password }
   └─ both return user cookies/accessToken; store tokens securely

4. GET  /api/v1/user/profile/me
   └─ verify profile, own referral code and email verification state
   (optional: GET /api/v1/user/referrals for referral history)

5. POST /api/v1/payment/purchase
   { courseId, paymentMethod, couponCode? }
   ├─ Free/100% coupon: 201 enrollment ACTIVE → jump to 10
   └─ Paid: 202 order PENDING + gatewayCheckout

6. Complete gateway checkout: for Cashfree redirect the browser to `gatewayCheckout.checkoutUrl` (hosted checkout, no browser SDK) and let Cashfree return to `CASHFREE_RETURN_URL`; for Razorpay use Checkout JS with `gatewayCheckout.key` + `gatewayCheckout.razorpayOrderId`. Browser/redirect success does NOT activate enrollment.

7. Gateway → server signed webhook (required for paid activation):
   POST /api/v1/payment/webhook/cashfree or /razorpay
   └─ verified webhook finalizes order SUCCESS + enrollment ACTIVE
      (failure webhook marks order FAILED; mismatched events ignored)

8. POST /api/v1/payment/verify { orderNumber, providerOrderId? }   [Bearer]
   ├─ 200 SUCCESS → enrollment ACTIVE; jump to 10
   ├─ 202 awaiting webhook → poll GET /api/v1/payment/orders/:orderNumber/status
   └─ 402 failed → show failure; retry purchase per UX

9. Wait for signed webhook if not yet processed (see step 7).

10. GET  /api/v1/course/my-enrollments
   └─ see enrollmentId + course progress/validity

11. GET  /api/v1/course/my-enrollments/:enrollmentId
    └─ get subjects[].id and batch resources

12. GET  /api/v1/course/my-enrollments/:enrollmentId/subjects/:subjectId/chapters
    └─ get chapters[].id

13. GET  /api/v1/course/chapters/:chapterId
    └─ get lectures[], dpps[], pdfs[]

14. GET  /api/v1/course/lectures/:lectureId/playback
    └─ play video; get saved progress + upNext

15. PATCH /api/v1/course/lectures/:lectureId/progress
    { currentTimeSec, durationSec, watchedPercent, isCompleted }

16. GET  /api/v1/course/my-enrollments/:enrollmentId/materials
    PATCH /api/v1/course/materials/:materialId/completion { isCompleted:true }

17. GET  /api/v1/course/continue-learning
    └─ resume most recent lecture

18. When user access token expires:
    POST /api/v1/auth/refresh             [Bearer refreshToken]
    └─ new accessToken with same session

19. When done:
    POST /api/v1/auth/logout              [Bearer accessToken]
    └─ active session cleared; access/refresh invalid
```

### Journey C — Student practices tests

```text
1. GET  /api/v1/test/tests                            [optional Bearer for attempted state]
2. GET  /api/v1/test/tests/:testIdOrSlug              [questions[].id + correctIndex]
3. POST /api/v1/test/tests/:testIdOrSlug/attempts     [Bearer]
   └─ 201 attempt { id, score, totalMarks, counts, accuracyPercent, subjectBreakdown }
4. GET  /api/v1/test/attempts                         [Bearer]
   └─ history newest first
5. GET  /api/v1/test/attempts/:attemptId              [Bearer]
   └─ scorecard + test summary
6. GET  /api/v1/test/attempts/:attemptId/solutions    [Bearer]
   └─ questions with answers/explanations + solved paper
7. POST /api/v1/test/questions/:questionId/bookmark   [Bearer]
   └─ bookmark true/false; GET /api/v1/test/bookmarks lists IDs
8. GET  /api/v1/test/stats                            [Bearer]
   └─ attempts, quiz streak, XP, quizzes completed, bookmark count
```

### Journey D — Admin manual enrollment / offline payment

```text
Option 1 — Direct manual enrollment:
1. POST /api/v1/admin/auth/login (SUPER_ADMIN for enrollment:manage)
2. GET  /api/v1/course/courses/:courseIdOrSlug (or admin course bundle) to get userId/courseId/batchId
3. POST /api/v1/admin/enrollments { userId, courseId, batchId?, paymentOrderId?, status:"ACTIVE" }
   └─ 201 enrollment; course.enrolledCount increments
4. Student logs in → GET /api/v1/course/my-enrollments → access content

Option 2 — Manual/backfill payment order:
1. POST /api/v1/admin/payment-orders { userId, courseId, paymentMethod, status:"PENDING" }
   └─ order created, enrollment:null
2. POST /api/v1/admin/payment-orders/:orderId/verify { receiptNumber?, ... }
   └─ manual override marks SUCCESS + activates enrollment in one transaction
3. Student GET /api/v1/payment/orders/:orderNumber/status → receipt + enrollment
4. Student GET /api/v1/course/my-enrollments → access content

Note: DELETE /api/v1/admin/payment-orders/:orderId only soft-deletes the order, and
      moving an order to REFUNDED/CANCELLED does not revoke an enrollment that was
      already activated. Use PATCH /api/v1/admin/enrollments/:enrollmentId (status
      EXPIRED/CANCELLED or validUntil) or DELETE /api/v1/admin/enrollments/:enrollmentId
      when access must be removed (e.g. after a refund/chargeback).
```

### Journey E — Forgot password recovery

```text
1. POST /api/v1/auth/reset { email }
   └─ verifies email exists in DB; sends reset OTP on success, error if not found
2. POST /api/v1/auth/verify/reset { email, otp, newPassword, confirmPassword }
   └─ success message; password updated
3. POST /api/v1/auth/login/email { email, password: newPassword }
   └─ returns cookies (new active session invalidates old sessions)
```

---

## 10. Status Codes, Errors & Quirks

### Common HTTP statuses

| Status | Meaning in this API |
| --- | --- |
| `200` | Read/update success; auth handler successes; idempotent operations; read-only `/verify` for webhook-confirmed SUCCESS order; authenticated webhook handled/ignored |
| `201` | Admin creates; user test attempt; free/full-discount purchase |
| `202` | Paid checkout created PENDING; `/verify` awaiting signed webhook; unconfigured gateway purchase |
| `400` | Bad request/domain rule failure (invalid course window, coupon, order mismatch, malformed webhook JSON etc.) |
| `401` | Missing/invalid/expired tokens; inactive user session (new login elsewhere/logout); webhook invalid/missing/stale signature; wrong admin login |
| `402` | Payment failed (webhook marked FAILED) or `/verify` reports FAILED/REFUNDED/CANCELLED order; also the profile error body quirk uses `code:402` with HTTP `404` |
| `403` | User not enrolled/enrollment expired; admin missing permission; admin account inactive/non-admin; role check failure |
| `404` | Resource/order/course/test/attempt not found, wrong owner; unsupported webhook provider; admin env account not configured |
| `409` | Duplicate resource/active enrollment; editing a successful order's status/amounts; cannot verify REFUNDED/CANCELLED order |
| `413` | Webhook raw body > 10,000 bytes |
| `422` | Request schema validation failure (standard modules; message lists field errors) |
| `500` | Unexpected server/service error; auth handlers often wrap service errors as HTTP 200 body `{success:false, code:500, msg}` |
| `502` | Payment gateway order initialization failed (purchase) |

### Validation and error behavior by module

- **Admin/course/test/payment**: common envelope with HTTP status; `422` includes `Validation failed: field: reason` details; malformed JSON `400`.
- **User auth/profile**: handler catch blocks generally return HTTP `200` with `success:false, code:500, msg` (except password mismatch in verify/reset or change-password can return `success:false, code:200`). Middleware token errors set `401`; request schema validation can return `422`. `GET /api/v1/user/referrals` uses standard HTTP-status error responses via `formatRouteError`.
- **Protected auth middleware**: requires user access Bearer, rejects `scope: "admin"`, verifies active Redis session `sid`; missing/invalid/expired/inactive session → `401`.
- **Optional auth middleware**: any invalid/admin/expired token is silently ignored and endpoint runs unauthenticated.
- **Admin middleware**: requires admin access token (`scope=admin`, token type `admin_access`), checks env admin or DB active `ADMIN`/`SUPER_ADMIN` account. Missing/invalid → `401`; DB user no longer admin/inactive → `403`.
- **Admin refresh middleware**: admin refresh token must be Bearer; verifies token type `admin_refresh`; no Redis session lookup.
- **Webhook**: raw body signature verification is timing-safe; mismatched/ignored authenticated events return `200 handled:false` so the gateway does not endlessly retry.

### Token/session gotchas

- Calling `/api/v1/auth/login/email` (or `/verify/email`) always creates a new session; previous device's access **and** refresh tokens immediately return `401`.
- `/api/v1/auth/refresh` only returns a new access token and only works with the **refresh token** as Bearer; do not send the access token there.
- `/api/v1/auth/logout` needs the current access token; after logout both tokens are invalid.
- Admin tokens are scope-separated from user tokens and have no Redis single-session invalidation.
- Webhook endpoints do not accept a user Bearer token; they require provider signature headers.

---

## 11. Unmounted / Empty Stub Modules

These exist as files in the repository but are **not mounted or not implemented** as working APIs in `src/initX.ts` / handlers:

- **AI module** (`src/x/ai`, `/tx`): handler index is empty and adapter is not mounted.
- **Setting module** (`src/x/setting`, `/setting`): handler index is empty and adapter is not mounted.
- **Phone auth routes**: `signup/phone`, `login/phone`, `verify/phone` handlers/services/types are empty; `/api/v1/auth/resend` with `type:"PhoneVerification"` exists in schema but throws `"Phone OTP service is not configured yet"`.
- **User stub routes**: profile `modify`, profile `otp`, `apiKeys/*` and `support/*` have empty handlers and are not registered; only `GET /api/v1/user/profile/me` and `GET /api/v1/user/referrals` are live under `/api/v1/user`.

Do not rely on those routes until they are implemented and mounted.

---

## Quick API Index (All Mounted Routes)

### System

- `GET /health`
- `GET /api/v1/ping`
- `GET /api/v1/time`
- `GET /swagger` (docs UI)

### User auth + profile (9 + 2)

- `POST /api/v1/auth/signup/email`
- `POST /api/v1/auth/login/email`
- `POST /api/v1/auth/verify/email`
- `POST /api/v1/auth/verify/reset`
- `POST /api/v1/auth/reset`
- `POST /api/v1/auth/resend`
- `POST /api/v1/auth/change-password`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET /api/v1/user/profile/me`
- `GET /api/v1/user/referrals`

### Admin auth (4)

- `POST /api/v1/admin/auth/login`
- `POST /api/v1/admin/auth/refresh`
- `GET /api/v1/admin/auth/me`
- `POST /api/v1/admin/auth/change-password`

### User course (11)

- `GET /api/v1/course/courses`
- `GET /api/v1/course/courses/:courseIdOrSlug`
- `GET /api/v1/course/my-enrollments`
- `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId`
- `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters`
- `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials`
- `GET /api/v1/course/chapters/:chapterId`
- `GET /api/v1/course/lectures/:lectureId/playback`
- `GET /api/v1/course/continue-learning`
- `PATCH /api/v1/course/materials/:materialId/completion`
- `PATCH /api/v1/course/lectures/:lectureId/progress`

### Payment user + webhook (5)

- `POST /api/v1/payment/coupons/validate`
- `POST /api/v1/payment/purchase`
- `POST /api/v1/payment/verify`
- `GET /api/v1/payment/orders/:orderNumber/status`
- `POST /api/v1/payment/webhook/:provider`

### User test (10)

- `GET /api/v1/test/tests`
- `GET /api/v1/test/tests/:testIdOrSlug`
- `POST /api/v1/test/tests/:testIdOrSlug/attempts`
- `GET /api/v1/test/attempts`
- `GET /api/v1/test/attempts/:attemptId`
- `GET /api/v1/test/attempts/:attemptId/solutions`
- `GET /api/v1/test/bookmarks`
- `POST /api/v1/test/questions/:questionId/bookmark`
- `DELETE /api/v1/test/questions/:questionId/bookmark`
- `GET /api/v1/test/stats`

### Admin course (55)

- `GET /api/v1/admin/courses`
- `GET /api/v1/admin/courses/:courseId`
- `POST /api/v1/admin/courses`
- `PATCH /api/v1/admin/courses/:courseId`
- `PUT /api/v1/admin/courses/:courseId`
- `DELETE /api/v1/admin/courses/:courseId`
- `POST /api/v1/admin/courses/:courseId/subjects`
- `PATCH /api/v1/admin/subjects/:subjectId`
- `PUT /api/v1/admin/subjects/:subjectId`
- `DELETE /api/v1/admin/subjects/:subjectId`
- `POST /api/v1/admin/subjects/:subjectId/chapters`
- `PATCH /api/v1/admin/chapters/:chapterId`
- `PUT /api/v1/admin/chapters/:chapterId`
- `DELETE /api/v1/admin/chapters/:chapterId`
- `POST /api/v1/admin/chapters/:chapterId/lectures`
- `PATCH /api/v1/admin/lectures/:lectureId`
- `PUT /api/v1/admin/lectures/:lectureId`
- `DELETE /api/v1/admin/lectures/:lectureId`
- `POST /api/v1/admin/courses/:courseId/materials`
- `PATCH /api/v1/admin/materials/:materialId`
- `PUT /api/v1/admin/materials/:materialId`
- `DELETE /api/v1/admin/materials/:materialId`
- `GET /api/v1/admin/faculties`
- `POST /api/v1/admin/faculties`
- `PATCH /api/v1/admin/faculties/:facultyId`
- `PUT /api/v1/admin/faculties/:facultyId`
- `DELETE /api/v1/admin/faculties/:facultyId`
- `POST /api/v1/admin/courses/:courseId/faculties`
- `PATCH /api/v1/admin/course-faculties/:assignmentId`
- `PUT /api/v1/admin/course-faculties/:assignmentId`
- `DELETE /api/v1/admin/course-faculties/:assignmentId`
- `POST /api/v1/admin/courses/:courseId/timetable`
- `PATCH /api/v1/admin/timetable/:sessionId`
- `PUT /api/v1/admin/timetable/:sessionId`
- `DELETE /api/v1/admin/timetable/:sessionId`
- `GET /api/v1/admin/coupons`
- `GET /api/v1/admin/coupons/:couponId`
- `POST /api/v1/admin/coupons`
- `PATCH /api/v1/admin/coupons/:couponId`
- `PUT /api/v1/admin/coupons/:couponId`
- `DELETE /api/v1/admin/coupons/:couponId`
- `GET /api/v1/admin/batches`
- `POST /api/v1/admin/batches`
- `PATCH /api/v1/admin/batches/:batchId`
- `PUT /api/v1/admin/batches/:batchId`
- `DELETE /api/v1/admin/batches/:batchId`
- `POST /api/v1/admin/batches/:batchId/courses`
- `PATCH /api/v1/admin/batch-courses/:batchCourseId`
- `PUT /api/v1/admin/batch-courses/:batchCourseId`
- `DELETE /api/v1/admin/batch-courses/:batchCourseId`
- `GET /api/v1/admin/enrollments`
- `POST /api/v1/admin/enrollments`
- `PATCH /api/v1/admin/enrollments/:enrollmentId`
- `PUT /api/v1/admin/enrollments/:enrollmentId`
- `DELETE /api/v1/admin/enrollments/:enrollmentId`

### Admin payment (6)

- `GET /api/v1/admin/payment-orders`
- `POST /api/v1/admin/payment-orders`
- `PATCH /api/v1/admin/payment-orders/:orderId`
- `PUT /api/v1/admin/payment-orders/:orderId`
- `POST /api/v1/admin/payment-orders/:orderId/verify`
- `DELETE /api/v1/admin/payment-orders/:orderId`

### Admin test (18)

- `GET /api/v1/admin/tests`
- `GET /api/v1/admin/tests/:testId`
- `POST /api/v1/admin/tests`
- `PATCH /api/v1/admin/tests/:testId`
- `PUT /api/v1/admin/tests/:testId`
- `DELETE /api/v1/admin/tests/:testId`
- `POST /api/v1/admin/tests/:testId/sections`
- `PATCH /api/v1/admin/tests/:testId/sections/:sectionId`
- `DELETE /api/v1/admin/tests/:testId/sections/:sectionId`
- `POST /api/v1/admin/tests/:testId/questions`
- `PATCH /api/v1/admin/tests/:testId/questions/:questionId`
- `DELETE /api/v1/admin/tests/:testId/questions/:questionId`
- `POST /api/v1/admin/tests/:testId/solved-questions`
- `PATCH /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId`
- `DELETE /api/v1/admin/tests/:testId/solved-questions/:solvedQuestionId`
- `GET /api/v1/admin/test-attempts`
- `GET /api/v1/admin/test-attempts/:attemptId`
- `DELETE /api/v1/admin/test-attempts/:attemptId`

---

## Related Detailed References

The module-focused files remain available for deeper request/response examples:

- [AUTH_OTP_API.md](./AUTH_OTP_API.md)
- [ADMIN_API.md](./ADMIN_API.md)
- [TEST_API.md](./TEST_API.md)
- [PAYMENT_API.md](./PAYMENT_API.md)
- [course.md](./course.md)
- [test.md](./test.md)
