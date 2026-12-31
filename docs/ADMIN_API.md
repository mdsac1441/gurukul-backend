# Course Admin API Documentation

Base path: `/api/v1/admin`

Admin authentication is separate from mobile user auth. Obtain admin-scoped tokens from `POST /api/v1/admin/auth/login` and send the admin access token as `Authorization: Bearer <adminAccessToken>` on admin routes. Regular user JWTs are rejected on admin routes, and admin tokens are rejected on normal user protected routes. Admin login/refresh/routes require an active user whose `auths.role` is `ADMIN` or `SUPER_ADMIN`. Responses use the standard envelope:

```json
{
  "success": true,
  "code": 200,
  "msg": "Human readable message",
  "data": {}
}
```

Errors use the same envelope without `data`:

```json
{
  "success": false,
  "code": 403,
  "msg": "Missing permission: payment:manage"
}
```

- `201` for creates, `200` for reads/updates/deletes.
- Validation errors return `422`; malformed JSON returns `400`.
- Money amounts in request/response payloads are in **INR** (decimal, up to 2 places). The database stores integer paise; conversion is handled internally.
- `PUT` replaces the resource's mutable fields using the same body contract as `POST` unless noted otherwise. `PATCH` accepts any subset of the create fields and requires at least one field.
- `DELETE` soft-deletes records (and cascades soft-deletes/mappings where documented below).

## Admin Authentication

Admin login supports two modes:

1. **Environment admin (default/dev):** set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` (defaults are in `.env.example`: `admin@example.com` / `Admin@1234`). This works without a database admin account and is always `SUPER_ADMIN`.
2. **Database admin:** an existing active account with `auths.role` set to `ADMIN` or `SUPER_ADMIN`.

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/admin/auth/login` | Public | Login with admin email/password and receive admin tokens |
| `POST` | `/admin/auth/refresh` | Admin refresh token (Bearer) | Rotate and receive a new admin token pair |
| `GET` | `/admin/auth/me` | Admin access token | Current admin profile, role and permissions |
| `POST` | `/admin/auth/change-password` | Admin access token | Change the logged-in admin's password |

### Login

`POST /api/v1/admin/auth/login`

```json
{
  "email": "admin@example.com",
  "password": "Admin@1234"
}
```

Response `data`:

```json
{
  "admin": {
    "userId": "uuid",
    "authId": "uuid",
    "email": "admin@example.com",
    "role": "SUPER_ADMIN",
    "permissions": [
      "course:manage",
      "faculty:manage",
      "timetable:manage",
      "material:manage",
      "batch:manage",
      "pricing:manage",
      "enrollment:manage",
      "payment:manage",
      "test:manage"
    ]
  },
  "accessToken": "<admin-scoped JWT>",
  "refreshToken": "<admin-scoped refresh JWT>",
  "tokenType": "Bearer",
  "accessExpiresIn": "150m",
  "refreshExpiresIn": "11d"
}
```

- Wrong email/password returns `401`.
- Valid credentials for a `USER` role or inactive account returns `403`.

### Refresh

`POST /api/v1/admin/auth/refresh` with header `Authorization: Bearer <adminRefreshToken>` (no body). Returns the same `data` shape as login with a new access/refresh pair. An admin access token or normal user refresh token is rejected with `401`.

### Me

`GET /api/v1/admin/auth/me` with the admin access token. Returns the `admin` profile object shown above.

### Change Password

`POST /api/v1/admin/auth/change-password`

```json
{
  "currentPassword": "Admin@1234",
  "newPassword": "Admin@5678"
}
```

The new password must be at least 8 characters and include uppercase, lowercase, number and symbol. Returns `{ "authId": "uuid", "passwordChangedAt": "ISO date" }`. This endpoint applies to database-backed admins; for the environment admin, update `ADMIN_PASSWORD` in `.env` instead.

## Image Uploads (Cloudflare R2 with Database Fallback)

Course banners, thumbnails, faculty avatars, subject icons and other images are uploaded to Cloudflare R2 using Bun's native `S3Client` (no AWS SDK). Configure these environment variables:

```env
R2_ACCOUNT_ID=
R2_BUCKET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
# Optional override; defaults to https://<account-id>.r2.cloudflarestorage.com
R2_ENDPOINT=
# Public bucket base URL (custom domain or https://pub-xxxxx.r2.dev), no trailing slash
R2_PUBLIC_URL=
# Optional max image size in MB (defaults to 10)
R2_MAX_IMAGE_MB=10
# Optional public base URL for database-fallback image URLs
PUBLIC_BASE_URL=
```

**Database fallback:** when `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_ENDPOINT` are all empty, uploads are saved to the `stored_images` table in Postgres instead of failing. The response `url` then points to the public `GET /api/v1/uploads/images/:imageId` endpoint. `PUBLIC_BASE_URL` controls the scheme/host of that URL; when empty, the request host (or `x-forwarded-proto` / `x-forwarded-host`) is used. If only some R2 fields are set, the upload fails with `503` so partial configuration is caught early.

Run the database migration before enabling the fallback:

```bash
psql "$DATABASE_URL" -f drizzle/20261231174000_stored_images/migration.sql
```

`POST /api/v1/admin/uploads/image` (Admin access token required)

Send `multipart/form-data`:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `file` | file | yes | JPEG, PNG, WebP, GIF or AVIF image up to `R2_MAX_IMAGE_MB` |
| `folder` | string | no | `banners` (default), `thumbnails`, `avatars`, `icons` or `misc` |

Response `data`:

```json
{
  "key": "banners/2026/12/uuid.png",
  "url": "https://cdn.example.com/banners/2026/12/uuid.png",
  "contentType": "image/png",
  "size": 12345,
  "storage": "r2"
}
```

With database fallback, `storage` is `"database"` and `url` looks like `https://api.example.com/api/v1/uploads/images/<image-uuid>`.

Use the returned `url` in course `bannerUrl` / `thumbnailUrl`, faculty `avatarUrl`, subject `iconUrl`, etc. R2 uploads are streamed in parts using Bun's `S3File.writer()`; database fallback stores the validated image bytes in `stored_images` and serves them publicly with the original `Content-Type`.

## Authorization and Permissions

### Roles

`auths.role` is an enum with values `USER` (default), `TEACHER`, `ADMIN`, `SUPER_ADMIN`.

| Role | Permissions |
| --- | --- |
| `USER` | No admin access (`403`) |
| `TEACHER` | No admin access (`403`) |
| `ADMIN` | `course:manage`, `faculty:manage`, `timetable:manage`, `material:manage`, `batch:manage`, `pricing:manage`, `test:manage` |
| `SUPER_ADMIN` | All permissions, including `enrollment:manage`, `payment:manage` and `test:manage` |

Environment credentials from `ADMIN_EMAIL` / `ADMIN_PASSWORD` are checked first. For database-backed admins, the account `status` must be `ACTIVE`, and the admin must have an existing `auths` record with a password (sign up normally or insert one, then promote the user). Promote an existing account directly in Postgres, for example:

```sql
UPDATE auths
SET role = 'SUPER_ADMIN'
WHERE email = 'admin@example.com';
```

After promotion, log in through `POST /api/v1/admin/auth/login`. Changing `role` is reflected on the next admin token verification/refresh; demoted or suspended admins lose access. Admin JWT expiry can be configured with `ADMIN_JWT_EXPIRY` and `ADMIN_JWT_REFRESH_EXPIRY` (defaults to `JWT_EXPIRY` / `JWT_REFRESH_EXPIRY`).

### Permission to resource mapping

| Permission | Resources |
| --- | --- |
| `course:manage` | courses, subjects, chapters, lectures, admin course list/bundle |
| `material:manage` | materials (PDF, DPP, slides, maps) |
| `faculty:manage` | faculties, course-faculty assignments |
| `timetable:manage` | timetable sessions |
| `pricing:manage` | coupons (course pricing/discounts/validity are set on the course) |
| `batch:manage` | batches, batch-course links |
| `enrollment:manage` | course enrollments |
| `payment:manage` | payment orders and manual verification |
| `test:manage` | practice tests, sections, MCQs, solved PYQ questions, test attempts |

## Endpoint Reference

| Method | Endpoint | Permission |
| --- | --- | --- |
| `POST` | `/auth/login` | Public |
| `POST` | `/auth/refresh` | Admin refresh token |
| `GET` | `/auth/me` | Admin access token |
| `POST` | `/auth/change-password` | Admin access token |
| `POST` | `/uploads/image` | Admin access token |
| `GET` | `/courses` | `course:manage` |
| `GET` | `/courses/:courseId` | `course:manage` |
| `POST` | `/courses` | `course:manage` |
| `PATCH` | `/courses/:courseId` | `course:manage` |
| `PUT` | `/courses/:courseId` | `course:manage` |
| `DELETE` | `/courses/:courseId` | `course:manage` |
| `POST` | `/courses/:courseId/subjects` | `course:manage` |
| `PATCH` | `/subjects/:subjectId` | `course:manage` |
| `PUT` | `/subjects/:subjectId` | `course:manage` |
| `DELETE` | `/subjects/:subjectId` | `course:manage` |
| `POST` | `/subjects/:subjectId/chapters` | `course:manage` |
| `PATCH` | `/chapters/:chapterId` | `course:manage` |
| `PUT` | `/chapters/:chapterId` | `course:manage` |
| `DELETE` | `/chapters/:chapterId` | `course:manage` |
| `POST` | `/chapters/:chapterId/lectures` | `course:manage` |
| `PATCH` | `/lectures/:lectureId` | `course:manage` |
| `PUT` | `/lectures/:lectureId` | `course:manage` |
| `DELETE` | `/lectures/:lectureId` | `course:manage` |
| `POST` | `/courses/:courseId/materials` | `material:manage` |
| `PATCH` | `/materials/:materialId` | `material:manage` |
| `PUT` | `/materials/:materialId` | `material:manage` |
| `DELETE` | `/materials/:materialId` | `material:manage` |
| `GET` | `/faculties` | `faculty:manage` |
| `POST` | `/faculties` | `faculty:manage` |
| `PATCH` | `/faculties/:facultyId` | `faculty:manage` |
| `PUT` | `/faculties/:facultyId` | `faculty:manage` |
| `DELETE` | `/faculties/:facultyId` | `faculty:manage` |
| `POST` | `/courses/:courseId/faculties` | `faculty:manage` |
| `PATCH` | `/course-faculties/:assignmentId` | `faculty:manage` |
| `PUT` | `/course-faculties/:assignmentId` | `faculty:manage` |
| `DELETE` | `/course-faculties/:assignmentId` | `faculty:manage` |
| `POST` | `/courses/:courseId/timetable` | `timetable:manage` |
| `PATCH` | `/timetable/:sessionId` | `timetable:manage` |
| `PUT` | `/timetable/:sessionId` | `timetable:manage` |
| `DELETE` | `/timetable/:sessionId` | `timetable:manage` |
| `GET` | `/coupons` | `pricing:manage` |
| `GET` | `/coupons/:couponId` | `pricing:manage` |
| `POST` | `/coupons` | `pricing:manage` |
| `PATCH` | `/coupons/:couponId` | `pricing:manage` |
| `PUT` | `/coupons/:couponId` | `pricing:manage` |
| `DELETE` | `/coupons/:couponId` | `pricing:manage` |
| `GET` | `/batches` | `batch:manage` |
| `POST` | `/batches` | `batch:manage` |
| `PATCH` | `/batches/:batchId` | `batch:manage` |
| `PUT` | `/batches/:batchId` | `batch:manage` |
| `DELETE` | `/batches/:batchId` | `batch:manage` |
| `POST` | `/batches/:batchId/courses` | `batch:manage` |
| `PATCH` | `/batch-courses/:batchCourseId` | `batch:manage` |
| `PUT` | `/batch-courses/:batchCourseId` | `batch:manage` |
| `DELETE` | `/batch-courses/:batchCourseId` | `batch:manage` |
| `GET` | `/enrollments` | `enrollment:manage` |
| `POST` | `/enrollments` | `enrollment:manage` |
| `PATCH` | `/enrollments/:enrollmentId` | `enrollment:manage` |
| `PUT` | `/enrollments/:enrollmentId` | `enrollment:manage` |
| `DELETE` | `/enrollments/:enrollmentId` | `enrollment:manage` |
| `GET` | `/tests` | `test:manage` |
| `GET` | `/tests/:testId` | `test:manage` |
| `POST` | `/tests` | `test:manage` |
| `PATCH` | `/tests/:testId` | `test:manage` |
| `PUT` | `/tests/:testId` | `test:manage` |
| `DELETE` | `/tests/:testId` | `test:manage` |
| `POST` | `/tests/:testId/sections` | `test:manage` |
| `PATCH` | `/tests/:testId/sections/:sectionId` | `test:manage` |
| `DELETE` | `/tests/:testId/sections/:sectionId` | `test:manage` |
| `POST` | `/tests/:testId/questions` | `test:manage` |
| `PATCH` | `/tests/:testId/questions/:questionId` | `test:manage` |
| `DELETE` | `/tests/:testId/questions/:questionId` | `test:manage` |
| `POST` | `/tests/:testId/solved-questions` | `test:manage` |
| `PATCH` | `/tests/:testId/solved-questions/:solvedQuestionId` | `test:manage` |
| `DELETE` | `/tests/:testId/solved-questions/:solvedQuestionId` | `test:manage` |
| `GET` | `/test-attempts` | `test:manage` |
| `GET` | `/test-attempts/:attemptId` | `test:manage` |
| `DELETE` | `/test-attempts/:attemptId` | `test:manage` |
| `GET` | `/payment-orders` | `payment:manage` |
| `POST` | `/payment-orders` | `payment:manage` |
| `PATCH` | `/payment-orders/:orderId` | `payment:manage` |
| `PUT` | `/payment-orders/:orderId` | `payment:manage` |
| `POST` | `/payment-orders/:orderId/verify` | `payment:manage` |
| `DELETE` | `/payment-orders/:orderId` | `payment:manage` |

## Request Bodies and Responses

### Courses

`POST /courses` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `slug` | string | yes | Lowercase letters, numbers, `-` or `_`; max 160; unique |
| `title` | string | yes | Max 255 |
| `subtitle` | string | no | Max 500 |
| `overview` | string | no | Stored as `courses.description` |
| `thumbnailUrl`, `bannerUrl` | string | no | URL strings, max 500 |
| `category` | string | yes | Max 100 |
| `classLevel` | string | yes | Max 80 |
| `board` | string | no | Defaults to `"All Boards"` |
| `language` | string | no | Defaults to `"Hinglish"` |
| `mediums` | string[] | no | Non-empty, max 20; defaults to `[language]` |
| `inclusions` | string[] | no | Max 50; defaults to `[]` |
| `syllabus` | `{ title, description?, topics: string[] }[]` | no | Max 100 units; defaults to `[]` |
| `originalPrice` | number (INR) | yes | >= 0 |
| `price` | number (INR) | yes | >= 0, `<= originalPrice`; forced to 0 when `isFree` |
| `currency` | string | no | 3-letter code, default `INR` |
| `isFree` | boolean | no | Default `false` |
| `validityDays` | integer | no | 1..36500, default 365 |
| `validUntil` | ISO date \| null | no | Course validity end |
| `startDate`, `endDate` | ISO date \| null | no | Enrollment window; `startDate <= endDate` |
| `isPopular` | boolean | no | Default `false` |
| `status` | `DRAFT` \| `PUBLISHED` \| `ARCHIVED` | no | Default `PUBLISHED` |
| `rating` | number | no | 0..5, default 0 |
| `enrolledCount` | integer | no | >= 0, default 0 |

`PATCH` accepts any fields above. `PUT` uses the full `POST` body (preserving `enrolledCount` when omitted).

Response `data` (`formatCourse`):

```json
{
  "id": "uuid",
  "slug": "neet-physics-pro",
  "title": "NEET Physics Pro",
  "subtitle": "",
  "overview": "Full syllabus coverage",
  "thumbnailUrl": "",
  "bannerUrl": "",
  "category": "NEET",
  "classLevel": "Class 12",
  "board": "CBSE",
  "language": "Hinglish",
  "mediums": ["Hinglish", "English"],
  "inclusions": ["Live Classes"],
  "syllabus": [{ "title": "Mechanics", "description": "Basics", "topics": ["Kinematics"] }],
  "originalPrice": 1999,
  "price": 999,
  "discountPercent": 50,
  "currency": "INR",
  "isFree": false,
  "validityDays": 180,
  "validUntil": null,
  "startDate": null,
  "endDate": null,
  "isPopular": true,
  "status": "PUBLISHED",
  "totalLecturesCount": 1,
  "totalDurationSec": 720,
  "rating": 4.5,
  "enrolledCount": 0,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

- `GET /courses?search=&status=&page=1&limit=20` returns `{ courses: Course[], pagination: { page, limit, total, totalPages, hasNext, hasPrev } }`. `limit` max 100.
- `GET /courses/:courseId` returns the full admin bundle:
  `{ course, subjects, chapters, lectures, materials, timetable, facultyAssignments, coupons, batchLinks }`, where related rows are ordered as consumed by the mobile GET APIs and include their joined `faculty`/`batch` data.
- `DELETE /courses/:courseId` soft-deletes the course and its subjects/chapters/lectures/materials/timetable/coupons, and removes course-faculty and batch-course mappings.

### Subjects

`POST /courses/:courseId/subjects` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | string | yes | Max 180 |
| `slug` | string | no | Auto-slugified from title; unique per course |
| `description` | string | no | Max 10000 |
| `iconUrl` | string | no | Max 500 |
| `colorHex` | string | no | Max 20, default `#2563EB` |
| `facultyId` | uuid \| null | no | Must reference an active faculty |
| `displayOrder` | integer | no | >= 0, default 0 |

`PATCH /subjects/:subjectId` accepts any subset. `PUT` uses the full body. Response is the subject row (`id`, `courseId`, `facultyId`, `title`, `slug`, `description`, `iconUrl`, `colorHex`, `displayOrder`, timestamps). `DELETE` soft-deletes the subject plus its chapters, lectures and materials.

### Chapters

`POST /subjects/:subjectId/chapters` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `chapterNumber` | integer | yes | >= 1; unique per subject |
| `title` | string | yes | Max 255 |
| `description` | string | no | Max 10000 |
| `category` | string | no | Max 100, default `Core` |
| `isLocked` | boolean | no | Default `false` |
| `isFreePreview` | boolean | no | Default `false` |
| `displayOrder` | integer | no | >= 0, default 0 |

`PATCH /chapters/:chapterId`, `PUT /chapters/:chapterId`, `DELETE /chapters/:chapterId`: same pattern as subjects. Response is the chapter row (`id`, `courseId`, `subjectId`, `chapterNumber`, `title`, `description`, `category`, `isLocked`, `isFreePreview`, `displayOrder`, timestamps). Delete cascades to lecture and chapter-scoped materials.

### Lectures

`POST /chapters/:chapterId/lectures` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `lectureNumber` | integer | yes | >= 1; unique per chapter |
| `title` | string | yes | Max 255 |
| `description` | string | no | Max 10000 |
| `lessonType` | `VIDEO` \| `LIVE` \| `RECORDED` | no | Default `VIDEO` |
| `videoUrl` | string | yes | Max 1000 |
| `thumbnailUrl` | string | no | Max 500 |
| `durationSec` | integer | no | >= 0, default 0; course total duration is recalculated |
| `facultyId` | uuid \| null | no | Defaults to the subject's faculty |
| `slidePdfUrl` | string \| null | no | Max 1000 |
| `slidePdfTitle` | string \| null | no | Max 255 |
| `slidePdfPages` | integer \| null | no | >= 0 |
| `slidePdfSizeBytes` | integer \| null | no | >= 0 |
| `isFreePreview` | boolean | no | Default `false` |
| `publishedAt` | ISO date \| null | no | Defaults to now |
| `displayOrder` | integer | no | >= 0, default 0 |

`PATCH`/`PUT /lectures/:lectureId` update the same mutable fields. `DELETE` soft-deletes the lecture and lesson-scoped materials. Response is the lecture row (including `courseId`, `subjectId`, `sectionId`, video, duration, slide PDF metadata and timestamps).

### Materials / PDFs / DPPs / Slides / Maps

`POST /courses/:courseId/materials` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | string | yes | Max 255 |
| `category` | string | yes | Max 100. Use `DPP` for DPPs; other values (e.g. `PDF`, `NOTES`, `SLIDES`, `MAP`) are returned as PDFs/study materials |
| `scope` | `BATCH` \| `SUBJECT` \| `CHAPTER` \| `LESSON` | no | Defaults to `CHAPTER` (including when category is `DPP`) |
| `fileUrl` | string | yes | Max 1000 |
| `subjectId` | uuid \| null | no | Required for `scope = SUBJECT`; validated against course hierarchy |
| `sectionId` | uuid \| null | no | Required for `scope = CHAPTER`; validated against course |
| `lessonId` | uuid \| null | no | Required for `scope = LESSON`; validated against course |
| `pageCount` | integer | no | >= 0, default 0 |
| `fileSizeBytes` | integer | no | >= 0, default 0 |
| `isFreePreview` | boolean | no | Default `false` |
| `displayOrder` | integer | no | >= 0, default 0 |

Hierarchy rules: a lesson derives its chapter/subject; a chapter derives its subject; mismatches return `400`. `BATCH` scope clears the hierarchy links. `PATCH`/`PUT /materials/:materialId` support the same fields. Response is the material row. `DELETE` soft-deletes the material.

### Faculties

`POST /faculties` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | yes | Max 150 |
| `title` | string | no | Max 150 |
| `bio` | string | no | Max 20000 |
| `avatarUrl` | string | no | Max 500 |
| `qualification` | string | no | Max 255 |
| `experienceYears` | integer | no | >= 0, default 0 |
| `subjects` | string[] | no | Max 50, max 120 chars each |

`GET /faculties` returns all active faculties ordered by name. `PATCH`/`PUT /faculties/:facultyId` support the same fields. `DELETE` soft-deletes the faculty and clears references from subjects, lectures, timetable sessions and course-faculty assignments.

### Course-Faculty Assignments

`POST /courses/:courseId/faculties` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `facultyId` | uuid | yes | Must exist; one assignment per course+faculty |
| `role` | string | no | Max 100, default `Faculty` |
| `displayOrder` | integer | no | >= 0, default 0 |

`PATCH`/`PUT /course-faculties/:assignmentId` accept `{ role?, displayOrder? }`. `DELETE` removes the assignment. Response is the assignment row.

### Timetable / Sessions

`POST /courses/:courseId/timetable` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `title` | string | yes | Max 255 |
| `dayOfWeek` | string | no | Max 20; empty becomes null |
| `sessionDate` | ISO date \| null | no | |
| `startTime` | string | yes | Max 20 (e.g. `10:00`) |
| `endTime` | string | yes | Max 20 |
| `sessionType` | string | no | Max 50, default `LIVE` |
| `meetingUrl` | string \| null | no | Max 1000 |
| `subjectId` | uuid \| null | no | Must belong to the course |
| `facultyId` | uuid \| null | no | Must exist |
| `displayOrder` | integer | no | >= 0, default 0 |

`PATCH`/`PUT /timetable/:sessionId` support the same fields. Response is the timetable row. `DELETE` soft-deletes the session.

### Coupons / Discounts

`GET /coupons` lists all non-deleted coupons (global and course-specific), ordered newest first. Optional query `courseId` filters by course; invalid UUID returns `400` and a non-existent course returns `404`. Response `data` is an array of formatted coupons (amounts in INR).

`GET /coupons/:couponId` returns one non-deleted coupon in the same format; missing/deleted returns `404 "Coupon not found"`.

`POST /coupons` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `code` | string | yes | Max 50, uppercased; unique |
| `courseId` | uuid \| null | no | Null = global coupon |
| `description` | string | no | Max 255 |
| `discountType` | `PERCENTAGE` \| `FIXED` | yes | |
| `discountValue` | number | yes | Integer 1..100 for `PERCENTAGE`; INR amount > 0 for `FIXED` |
| `maxDiscount` | number (INR) \| null | no | Cap for percentage coupons |
| `minOrderAmount` | number (INR) | no | >= 0, default 0 |
| `maxUses` | integer \| null | no | >= 0 |
| `usedCount` | integer | no | >= 0, default 0 |
| `isPublic` | boolean | no | Default `true` |
| `isActive` | boolean | no | Default `true` |
| `startsAt` | ISO date \| null | no | Must be `<= expiresAt` |
| `expiresAt` | ISO date \| null | no | |

`PATCH /coupons/:couponId` accepts any subset; changing `discountType` requires `discountValue` in the same request. `PUT` uses the full create body. Response (`formatCoupon`) returns amounts in INR and includes `id`, `code`, `courseId`, `discountType`, `discountValue`, `maxDiscount`, `minOrderAmount`, `maxUses`, `usedCount`, `isPublic`, `isActive`, `startsAt`, `expiresAt`, timestamps. `DELETE` soft-deletes the coupon.

### Batches and Batch-Course Links

`POST /batches` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | yes | Max 180 |
| `code` | string | no | Uppercase letters/numbers/`_`/`-`; auto-generated from name; unique |
| `description` | string | no | Max 10000 |
| `startDate` | ISO date \| null | no | Must be `<= endDate` |
| `endDate` | ISO date \| null | no | |
| `status` | `DRAFT` \| `UPCOMING` \| `ACTIVE` \| `COMPLETED` \| `ARCHIVED` | no | Default `DRAFT` |
| `isActive` | boolean | no | Default `true` |

`GET /batches` returns batches with nested `courses` (joined batch-course links and course summaries). `PATCH`/`PUT /batches/:batchId` support the same fields. `DELETE /batches/:batchId` soft-deletes the batch, removes batch-course links and clears `batchId` on enrollments.

`POST /batches/:batchId/courses` body: `{ "courseId": "uuid", "displayOrder": 0 }` (`courseId` required, `displayOrder` optional). `PATCH`/`PUT /batch-courses/:batchCourseId` accept `{ displayOrder? }`. `DELETE` removes the link.

### Enrollments

`POST /enrollments` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `userId` | uuid | yes | Active user |
| `courseId` | uuid | yes | One non-deleted enrollment per user+course |
| `paymentOrderId` | uuid \| null | no | Must belong to the same user and course |
| `batchId` | uuid \| null | no | Must be linked to the course |
| `medium` | string | no | Must match the course `mediums` (falls back to course `language`) |
| `status` | `ACTIVE` \| `EXPIRED` \| `CANCELLED` \| `PENDING` | no | Default `ACTIVE` |
| `enrolledAt` | ISO date \| null | no | Default now |
| `validFrom` | ISO date \| null | no | Default now; must be `<= validUntil` |
| `validUntil` | ISO date \| null | no | Defaults from course `validUntil`/`validityDays` |
| `completedLecturesCount` | integer | no | Default 0 |
| `totalLecturesCount` | integer | no | Default active lecture count |
| `progressPercent` | integer | no | 0..100 |
| `lastWatchedLessonId` | uuid \| null | no | Must belong to the course |
| `lastWatchedAt` | ISO date \| null | no | |

Creating an active enrollment increments the course `enrolledCount`. `GET /enrollments?userId=&courseId=&batchId=` lists enrollments. `PATCH`/`PUT /enrollments/:enrollmentId` update mutable fields (`paymentOrderId`, `batchId`, `medium`, `status`, dates, progress, last-watched fields); `userId`/`courseId` cannot change. Active↔inactive transitions adjust `enrolledCount`. `DELETE` soft-deletes and adjusts `enrolledCount`. Response is the enrollment row (enums and dates as stored).

### Tests & Practice

Practice tests power the mobile `Practice & Tests` area (mock tests, daily quiz and PYQ papers). `GET /tests?search=&type=&status=&subject=&year=&page=&limit=` lists tests in every status. `GET /tests/:testId` returns the full bundle: `{ test, questions, solvedPaperQuestions, attemptsCount }`.

`POST /tests` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `slug` | string | no | Derived from `title` when omitted; unique |
| `type` | `tests` \| `quiz` \| `pyq` | yes | Matches frontend practice category |
| `title` | string | yes | Max 255 |
| `subject` | string | yes | Max 100 |
| `description` | string | no | Max 20000 |
| `durationMinutes` | integer | yes | 1..1440 |
| `positiveMarks` | integer | no | Default 4 |
| `negativeMarks` | integer | no | Default 1 |
| `year`, `chapter` | string \| null | no | Used by PYQ papers |
| `xpReward` | integer \| null | no | Used by daily quizzes |
| `badgeLabel` | string | no | Max 80 |
| `isHighlighted` | boolean | no | Default false |
| `instructions` | string[] | no | At most 50 items |
| `status` | `DRAFT` \| `PUBLISHED` \| `ARCHIVED` | no | Default `PUBLISHED` |
| `displayOrder` | integer | no | Default 0 |

`totalMarks` and `questionsCount` are derived (`questionsCount * positiveMarks` and live MCQ count). `PATCH /tests/:testId` accepts any subset; `PUT` replaces the mutable fields while keeping sections/questions. `DELETE /tests/:testId` soft-deletes the test and cascades soft deletion to its sections, questions and solved-paper questions.

`POST /tests/:testId/sections` body: `{ "name": "Physics", "displayOrder": 0 }` (`name` required, unique among active sections of the test). `PATCH` accepts `{ name?, displayOrder? }`. Deleting a section also soft-deletes its questions.

`POST /tests/:testId/questions` body:

```json
{
  "sectionId": "uuid",
  "question": "A particle starts from rest ...",
  "options": ["25 m", "50 m", "100 m", "20 m"],
  "correctIndex": 1,
  "explanation": "Using s = ut + 1/2 at^2 ...",
  "topperTimeSec": 22,
  "displayOrder": 0
}
```

`options` must contain exactly 4 items; `correctIndex` is `0..3`; `sectionId` must belong to the same test. `PATCH` accepts any subset, including moving a question to another section. `DELETE` soft-deletes the question.

`POST /tests/:testId/solved-questions` body:

```json
{
  "section": "Sec A: 1M MCQ",
  "marks": 1,
  "question": "Which phenomenon always results in a cooling effect?",
  "answer": "(b) Evaporation",
  "steps": ["Surface molecules absorb latent heat ...", "This heat loss lowers the temperature ..."],
  "displayOrder": 0
}
```

`PATCH`/`DELETE` work by `solvedQuestionId` scoped to the test.

`GET /test-attempts?testId=&userId=&page=&limit=` lists attempt scorecards. `GET /test-attempts/:attemptId` returns one attempt with `answers`, `reviewIds`, `subjectBreakdown` and score counts. `DELETE /test-attempts/:attemptId` soft-deletes the attempt.

### Payment Orders

`POST /payment-orders` body:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `orderNumber` | string | no | Auto-generated; unique |
| `userId` | uuid | yes | |
| `courseId` | uuid | yes | |
| `couponId` | uuid \| null | no | Must exist and apply to course |
| `couponCode` | string | no | Uppercased; resolves couponId if found |
| `medium` | string | no | Must match course mediums |
| `paymentMethod` | `upi_gpay` \| `upi_phonepe` \| `card` \| `netbanking` \| `wallet` | yes | |
| `provider` | string | no | Max 50, default `manual` |
| `providerOrderId`, `providerPaymentId`, `providerSignature` | string \| null | no | Max 128/128/255 |
| `currency` | string | no | Default course currency |
| `baseAmount` | number (INR) | no | Defaults to max(course original, course price) |
| `courseDiscount` | number (INR) | no | Defaults to base minus course price |
| `couponDiscount` | number (INR) | no | Default 0 |
| `finalAmount` | number (INR) | no | Must equal `baseAmount - courseDiscount - couponDiscount` |
| `expectedTotalAmount` | number (INR) \| null | no | Informational |
| `status` | `CREATED` \| `PENDING` \| `SUCCESS` \| `FAILED` \| `REFUNDED` \| `CANCELLED` | no | Default `PENDING` |
| `receiptNumber` | string \| null | no | Auto-generated when status is `SUCCESS` |
| `failureReason` | string \| null | no | Max 500 |
| `paidAt` | ISO date \| null | no | Defaults to now for `SUCCESS` |
| `gatewayResponse`, `metadata` | object | no | JSON |

Response `data`: `{ "order": PaymentOrder, "enrollment": Enrollment | null }`. A `SUCCESS` order is immediately finalized (increments coupon usage, sets receipt/paidAt, and activates/enrolls the user) and returns the enrollment. If the user is already actively enrolled the finalization returns `409`.

`GET /payment-orders?userId=&courseId=&status=` lists formatted orders. `PATCH`/`PUT /payment-orders/:orderId` update mutable fields. Successful orders cannot be moved to another status and their amounts cannot be changed. Setting an order to `SUCCESS` runs the same finalization flow and returns `{ order, enrollment }`.

`POST /payment-orders/:orderId/verify` body (all optional):

```json
{
  "providerOrderId": "cf_order_id",
  "providerPaymentId": "cf_payment_id",
  "providerSignature": "signature",
  "receiptNumber": "RCPT-...",
  "gatewayResponse": {},
  "metadata": {}
}
```

Marks a `CREATED`/`PENDING`/`FAILED` order as `SUCCESS`, activates the enrollment, and returns `{ order, enrollment }`. Re-verifying an already successful order returns the existing order and enrollment (`200`). `DELETE /payment-orders/:orderId` soft-deletes the order without revoking an existing enrollment.

`PaymentOrder` response fields:

```json
{
  "orderId": "uuid",
  "orderNumber": "ORD-...",
  "userId": "uuid",
  "courseId": "uuid",
  "couponId": null,
  "couponCode": null,
  "receiptNumber": "RCPT-...",
  "medium": "Hinglish",
  "paymentMethod": "upi_gpay",
  "provider": "manual",
  "providerOrderId": null,
  "providerPaymentId": null,
  "currency": "INR",
  "originalAmount": 1999,
  "courseDiscountAmount": 1200,
  "couponDiscountAmount": 0,
  "totalPaidAmount": 799,
  "expectedTotalAmount": null,
  "status": "PENDING",
  "failureReason": null,
  "paidAt": null,
  "metadata": null,
  "createdAt": "2026-01-01T00:00:00.000Z",
  "updatedAt": "2026-01-01T00:00:00.000Z"
}
```

## GET-to-Write Mapping

The existing mobile Course GET APIs read from the tables written by the admin endpoints. No GET response field requires an unsupported write field.

| Mobile GET endpoint | Data source | Admin write endpoints |
| --- | --- | --- |
| `GET /api/v1/course/courses` | `courses` + `course_subjects` + lecture counts + enrollments | `POST/PATCH/PUT /admin/courses`, `/admin/courses/:courseId/subjects`, `/admin/chapters/:chapterId/lectures`, `/admin/enrollments` |
| `GET /api/v1/course/courses/:courseIdOrSlug` | course pricing/validity/inclusions/syllabus, subjects, chapters, lectures, timetable, faculties, coupons | `/admin/courses*`, `/admin/subjects*`, `/admin/chapters*`, `/admin/lectures*`, `/admin/courses/:courseId/faculties`, `/admin/courses/:courseId/timetable`, `/admin/coupons` |
| `GET /api/v1/course/my-enrollments` | active/expired enrollments, course summary, continue-learning context | `/admin/enrollments*`, `/admin/courses*` |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId` | enrollment/batch overview, subject video/PDF/DPP counts, batch-level resources | `/admin/enrollments*`, `/admin/courses/:courseId/materials` with `scope = BATCH` |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters` | subject + chapters with counts/progress | `/admin/subjects*`, `/admin/chapters*` |
| `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials` | study materials filtered by subject/chapter/category/scope | `/admin/courses/:courseId/materials*` |
| `GET /api/v1/course/chapters/:chapterId` | chapter metadata, lectures (video + slide PDF metadata + faculty), DPPs and PDFs | `/admin/lectures*`, `/admin/materials*` (`category = DPP` for DPPs) |
| `GET /api/v1/course/lectures/:lectureId/playback` | lecture video/slide PDF/faculty/up-next | `/admin/lectures*`, `/admin/courses/:courseId/faculties` |
| `GET /api/v1/course/continue-learning` | most recently watched lecture across enrollments | `/admin/enrollments*` (`lastWatchedLessonId`, `lastWatchedAt`) |

Field mapping highlights:

| GET field | Written by |
| --- | --- |
| `overview`, `inclusions`, `syllabus`, `pricing.*`, `validity.*`, `mediums`, `rating`, `enrolledCount` | Course create/update body (`overview`, `originalPrice`, `price`, `validityDays`, `validUntil`, `startDate`, `endDate`, etc.) |
| `subjects[].chapters[].pdfsCount` / `dppsCount` | Material `category` (`DPP` vs non-DPP) with `sectionId`/`scope = CHAPTER` |
| `timetable[]` subject/faculty joins | Timetable `subjectId`/`facultyId` |
| `faculties[]` role | Course-faculty assignment `role` |
| `coupons[]` | Coupon `discountType`/`discountValue`/`maxDiscount`/`minOrderAmount`/`expiresAt` |
| Enrollment status/validity/batch/medium | Admin enrollment `status`, `validFrom`, `validUntil`, `batchId`, `medium` |
| Payment verification state | Payment order `status = SUCCESS` or `/admin/payment-orders/:orderId/verify` |
