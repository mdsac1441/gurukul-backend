# Course Module — Admin & User API Flows

This document explains the complete Course module — both **Admin** and **User** flows — including which API is called first, in what order, and which IDs each call returns for the next call.

Related docs:
- [ADMIN_API.md](./ADMIN_API.md) — full request/response bodies for every admin resource.
- [PAYMENT_API.md](./PAYMENT_API.md) — course purchase/payment flow.
- [AUTH_OTP_API.md](./AUTH_OTP_API.md) — user signup, login, OTP and logout.
- [test.md](./test.md) — practice tests module.

## Base Paths & Authentication

| Area | Base path | Authentication |
| --- | --- | --- |
| User/public course APIs | `/api/v1/course` | Public catalog: optional `Authorization: Bearer <userAccessToken>`; enrolled-content APIs: user Bearer token |
| Admin course APIs | `/api/v1/admin` | Admin Bearer token from `POST /api/v1/admin/auth/login` |
| User purchase API (dependency) | `/api/v1/payment` | User Bearer token |
| User auth APIs | `/api/v1/auth` | Public login/signup; Bearer for logout/refresh |

- A **user token** is returned by `POST /api/v1/auth/login/email` (or `POST /api/v1/auth/verify/email` after signup). Only one session is active per user; logging in on a new device invalidates old tokens.
- An **admin token** is returned by `POST /api/v1/admin/auth/login`. Admin tokens cannot be used on user routes and user tokens cannot be used on admin routes.
- All responses use the standard envelope: `{ "success": boolean, "code": number, "msg": string, "data": object }`. Errors omit `data`.
- Validation errors return `422`; invalid JSON returns `400`; invalid/expired tokens return `401`; missing permission or inactive enrollment returns `403`.
- Money fields in request/response bodies are in **INR** (2 decimal places). The database stores integer paise.
- Admin `PATCH` accepts any subset of create fields and requires at least one field. `PUT` replaces mutable fields using the create body contract. `DELETE` soft-deletes.

### Admin permissions used by this module

| Permission | Resources |
| --- | --- |
| `course:manage` | courses, subjects, chapters, lectures |
| `material:manage` | materials and DPPs |
| `faculty:manage` | faculties and course-faculty assignments |
| `timetable:manage` | timetable sessions |
| `pricing:manage` | coupons |
| `batch:manage` | batches and batch-course links |
| `enrollment:manage` | course enrollments |

`ADMIN` role has `course:manage`, `material:manage`, `faculty:manage`, `timetable:manage`, `pricing:manage` and `batch:manage`, but **not** `enrollment:manage` (nor `payment:manage`). `SUPER_ADMIN` has all permissions. A missing permission returns `403 "Missing permission: <permission>"`.

---

## Admin Flow — Create & Publish a Course

### API call order (summary)

```text
1.  POST   /api/v1/admin/auth/login
              └─ returns data.accessToken (use as admin Bearer token)
2.  POST   /api/v1/admin/faculties                       [optional; needs faculty:manage]
              └─ returns faculty.id (needed before subject/lecture/timetable/faculty references)
3.  POST   /api/v1/admin/courses                         [course:manage]
              └─ returns course.id (and slug)
4.  POST   /api/v1/admin/courses/:courseId/subjects      [course:manage]
              └─ returns subject.id
5.  POST   /api/v1/admin/subjects/:subjectId/chapters    [course:manage]
              └─ returns chapter.id (also called sectionId in materials)
6.  POST   /api/v1/admin/chapters/:chapterId/lectures    [course:manage]
              └─ returns lecture.id
7.  POST   /api/v1/admin/courses/:courseId/materials     [material:manage]
              └─ optional file URL/DPP attached to batch/subject/chapter/lecture
8.  POST   /api/v1/admin/courses/:courseId/faculties     [faculty:manage, optional]
9.  POST   /api/v1/admin/courses/:courseId/timetable     [timetable:manage, optional]
10. POST   /api/v1/admin/coupons                          [pricing:manage, optional]
11. POST   /api/v1/admin/batches                          [batch:manage, optional]
    POST   /api/v1/admin/batches/:batchId/courses         [batch:manage, optional]
12. POST   /api/v1/admin/enrollments                      [enrollment:manage, optional manual enrollment]
13. PATCH  /api/v1/admin/courses/:courseId                [course:manage]
              └─ body { "status": "PUBLISHED" } if course was created as DRAFT
14. GET    /api/v1/admin/courses/:courseId                [course:manage]
              └─ verify the complete admin bundle
```

> Note: `POST /api/v1/admin/courses` and `POST /api/v1/admin/tests` default `status` to `PUBLISHED`. For a content-first workflow, create the course with `"status": "DRAFT"`, add curriculum, then publish with `PATCH /courses/:courseId { "status": "PUBLISHED" }`. Only `PUBLISHED` courses appear in the user catalog and can be purchased.

### Admin sequence diagram

```mermaid
sequenceDiagram
    participant Admin as Admin Client
    participant API as Backend API

    Admin->>API: POST /api/v1/admin/auth/login
    API-->>Admin: adminAccessToken
    Admin->>API: POST /api/v1/admin/faculties (optional)
    Admin->>API: POST /api/v1/admin/courses
    API-->>Admin: courseId
    Admin->>API: POST /api/v1/admin/courses/:courseId/subjects
    API-->>Admin: subjectId
    Admin->>API: POST /api/v1/admin/subjects/:subjectId/chapters
    API-->>Admin: chapterId
    Admin->>API: POST /api/v1/admin/chapters/:chapterId/lectures
    API-->>Admin: lectureId
    Admin->>API: POST /api/v1/admin/courses/:courseId/materials
    Admin->>API: POST /api/v1/admin/courses/:courseId/faculties
    Admin->>API: POST /api/v1/admin/courses/:courseId/timetable
    Admin->>API: POST /api/v1/admin/coupons
    Admin->>API: POST /api/v1/admin/batches
    API-->>Admin: batchId
    Admin->>API: POST /api/v1/admin/batches/:batchId/courses
    Admin->>API: POST /api/v1/admin/enrollments (optional)
    Admin->>API: PATCH /api/v1/admin/courses/:courseId {status: PUBLISHED}
    Admin->>API: GET /api/v1/admin/courses/:courseId
    API-->>Admin: course bundle
```

### Step-by-step details

1. **Admin login** — `POST /api/v1/admin/auth/login`

   ```json
   { "email": "admin@example.com", "password": "Admin@1234" }
   ```

   Returns `data.accessToken`, `data.refreshToken` and `data.admin` (role + permissions). Send `Authorization: Bearer <adminAccessToken>` on every admin request below.

2. **Create faculty first (optional)** — `POST /api/v1/admin/faculties`

   Requires `faculty:manage`. Only `name` is required (`title`, `bio`, `avatarUrl`, `qualification`, `experienceYears`, `subjects` are optional). Returns the new faculty record; use its `id` as `facultyId` in subjects, lectures, timetable sessions and course-faculty assignments. List existing faculties with `GET /api/v1/admin/faculties`.

3. **Create the course** — `POST /api/v1/admin/courses`

   Requires `course:manage`. Minimal body:

   ```json
   {
     "slug": "class-10-science",
     "title": "Class 10 Science",
     "category": "Science",
     "classLevel": "Class 10",
     "originalPrice": 999,
     "price": 499,
     "status": "DRAFT"
   }
   ```

   Defaults when omitted: `board: "All Boards"`, `language: "Hinglish"`, `mediums: [language]`, `currency: "INR"`, `validityDays: 365`, `isFree: false`, `isPopular: false`, `status: "PUBLISHED"`. `price` cannot exceed `originalPrice`; if `isFree` is `true`, `price` becomes `0`. Use `GET /api/v1/admin/courses?status=&search=&page=&limit=` to list and `GET /api/v1/admin/courses/:courseId` to view the full bundle (`subjects`, `chapters`, `lectures`, `materials`, `timetable`, `facultyAssignments`, `coupons`, `batchLinks`).

4. **Create subjects under the course** — `POST /api/v1/admin/courses/:courseId/subjects`

   Requires `course:manage`. `title` is required; `slug` is optional (auto-generated from title) and unique per course. Optional `facultyId` must reference an existing faculty. Optional fields: `description`, `iconUrl`, `colorHex`, `displayOrder`. Save the returned subject `id`.

   Update/replace/delete: `PATCH /api/v1/admin/subjects/:subjectId`, `PUT /api/v1/admin/subjects/:subjectId`, `DELETE /api/v1/admin/subjects/:subjectId` (deleting a subject soft-deletes its chapters, lectures and materials and nulls timetable subject references).

5. **Create chapters under the subject** — `POST /api/v1/admin/subjects/:subjectId/chapters`

   Requires `course:manage`. `chapterNumber` (integer >= 1) and `title` are required; `chapterNumber` must be unique within the subject. Optional: `description`, `category` (default `"Core"`), `isLocked`, `isFreePreview`, `displayOrder`. Save the returned chapter `id` (this is the `sectionId`/`chapterId` used later).

   Update/replace/delete: `PATCH/PUT/DELETE /api/v1/admin/chapters/:chapterId` (delete cascades to its lectures and materials).

6. **Create lectures under the chapter** — `POST /api/v1/admin/chapters/:chapterId/lectures`

   Requires `course:manage`. Required: `lectureNumber` (unique per chapter), `title`, `videoUrl`. Optional: `description`, `lessonType` (`VIDEO` default, `LIVE`, `RECORDED`), `thumbnailUrl`, `durationSec`, `facultyId` (defaults to subject faculty if omitted), slide PDF fields, `isFreePreview`, `publishedAt`, `displayOrder`. Save the returned lecture `id`.

   Update/replace/delete: `PATCH/PUT/DELETE /api/v1/admin/lectures/:lectureId`.

7. **Create study materials / DPPs** — `POST /api/v1/admin/courses/:courseId/materials`

   Requires `material:manage`. Required: `title`, `category`, `fileUrl`. `scope` is `BATCH`, `SUBJECT`, `CHAPTER` (default, and forced for `category: "DPP"` when scope omitted) or `LESSON`:
   - `BATCH`: no hierarchy ID required; optional hierarchy IDs are validated and preserved if submitted.
   - `SUBJECT`: requires `subjectId` belonging to the course.
   - `CHAPTER`: requires `sectionId` (chapter ID) belonging to the course; use this for chapter DPPs/PDFs.
   - `LESSON`: requires `lessonId` (lecture ID) belonging to the course; hierarchy is resolved from the lecture.
   - Optional: `subjectId`, `sectionId`, `lessonId`, `pageCount`, `fileSizeBytes`, `isFreePreview`, `displayOrder`.

   Update/replace/delete: `PATCH/PUT/DELETE /api/v1/admin/materials/:materialId`.

8. **Assign faculty to the course** — `POST /api/v1/admin/courses/:courseId/faculties`

   Requires `faculty:manage`. Body: `{ "facultyId": "<uuid>", "role": "Faculty", "displayOrder": 0 }`. The same faculty cannot be actively assigned twice (`409`). Update/replace/delete via `PATCH/PUT/DELETE /api/v1/admin/course-faculties/:assignmentId`.

9. **Add timetable sessions** — `POST /api/v1/admin/courses/:courseId/timetable`

   Requires `timetable:manage`. Required: `title`, `startTime`, `endTime`. Optional: `dayOfWeek`, `sessionDate`, `sessionType` (default `"LIVE"`), `meetingUrl`, `subjectId` (must belong to the course), `facultyId` (must exist), `displayOrder`. Update/replace/delete via `PATCH/PUT/DELETE /api/v1/admin/timetable/:sessionId`.

10. **Create coupons** — `POST /api/v1/admin/coupons`

    Requires `pricing:manage`. Required: `code` (uppercased, unique), `discountType` (`PERCENTAGE` or `FIXED`), `discountValue`. Optional: `courseId` (empty means a global coupon; otherwise must be an existing course), `description`, `maxDiscount`, `minOrderAmount`, `maxUses`, `isPublic`, `isActive`, `startsAt`, `expiresAt`. For `PERCENTAGE`, `discountValue` must be an integer `1..100`; for `FIXED`, it is INR > 0. List coupons with `GET /api/v1/admin/coupons` (optional `?courseId=`), fetch one with `GET /api/v1/admin/coupons/:couponId`, and update/replace/delete via `PATCH/PUT/DELETE /api/v1/admin/coupons/:couponId`.

11. **Create batches and link courses** — `POST /api/v1/admin/batches`, then `POST /api/v1/admin/batches/:batchId/courses`

    Requires `batch:manage`. Batch requires `name`; `code` is optional (auto-generated if omitted), `status` defaults to `DRAFT`, `isActive` defaults to `true`; optional `description`, `startDate`, `endDate`. Then link a course with `{ "courseId": "<uuid>", "displayOrder": 0 }`. A batch must be linked to a course before it can be used on that course's enrollment. List with `GET /api/v1/admin/batches`; update/delete batch and links via `PATCH/PUT/DELETE /api/v1/admin/batches/:batchId` and `PATCH/PUT/DELETE /api/v1/admin/batch-courses/:batchCourseId`.

12. **Manual enrollment (optional)** — `POST /api/v1/admin/enrollments`

    Requires `enrollment:manage` (`SUPER_ADMIN`). Required: `userId`, `courseId`. Optional: `batchId` (must be linked to the course), `paymentOrderId` (must belong to the same user and course), `medium` (defaults to course language and must match one of the course `mediums`), `status` (default `ACTIVE`), `enrolledAt`, `validFrom`, `validUntil`, progress fields (`completedLecturesCount`, `totalLecturesCount`, `progressPercent`, `lastWatchedLessonId`, `lastWatchedAt`). An existing non-deleted enrollment for the user+course returns `409` — update it instead. Creating/activating an enrollment increments the course's `enrolledCount`.

    Other admin enrollment calls: `GET /api/v1/admin/enrollments?userId=&courseId=&batchId=`, `PATCH/PUT /api/v1/admin/enrollments/:enrollmentId`, `DELETE /api/v1/admin/enrollments/:enrollmentId` (soft delete; active enrollment decrements `enrolledCount`).

13. **Publish the course** — `PATCH /api/v1/admin/courses/:courseId`

    Requires `course:manage`. If created as `DRAFT`, send `{ "status": "PUBLISHED" }`. `ARCHIVED` removes it from the user catalog. `GET /api/v1/admin/courses` supports `search`, `status`, `page` (default 1), `limit` (default 20, max 100).

14. **Verify** — `GET /api/v1/admin/courses/:courseId` returns the complete course bundle for checking curriculum, timetable, faculty assignments, coupons and batch links.

### Admin endpoint reference

All paths below are relative to `/api/v1/admin`.

| Method | Path | Permission | Purpose |
| --- | --- | --- | --- |
| `GET` | `/courses` | `course:manage` | List all courses (draft/published/archived) |
| `GET` | `/courses/:courseId` | `course:manage` | Get complete course bundle |
| `POST` | `/courses` | `course:manage` | Create course |
| `PATCH` | `/courses/:courseId` | `course:manage` | Partially update course (including status) |
| `PUT` | `/courses/:courseId` | `course:manage` | Replace mutable course fields |
| `DELETE` | `/courses/:courseId` | `course:manage` | Soft-delete course and cascade content/timetable/coupons/links |
| `POST` | `/courses/:courseId/subjects` | `course:manage` | Create subject under course |
| `PATCH` | `/subjects/:subjectId` | `course:manage` | Partially update subject |
| `PUT` | `/subjects/:subjectId` | `course:manage` | Replace subject |
| `DELETE` | `/subjects/:subjectId` | `course:manage` | Soft-delete subject + chapters/lectures/materials |
| `POST` | `/subjects/:subjectId/chapters` | `course:manage` | Create chapter |
| `PATCH` | `/chapters/:chapterId` | `course:manage` | Partially update chapter |
| `PUT` | `/chapters/:chapterId` | `course:manage` | Replace chapter |
| `DELETE` | `/chapters/:chapterId` | `course:manage` | Soft-delete chapter + lectures/materials |
| `POST` | `/chapters/:chapterId/lectures` | `course:manage` | Create lecture |
| `PATCH` | `/lectures/:lectureId` | `course:manage` | Partially update lecture |
| `PUT` | `/lectures/:lectureId` | `course:manage` | Replace lecture |
| `DELETE` | `/lectures/:lectureId` | `course:manage` | Soft-delete lecture + lesson materials |
| `POST` | `/courses/:courseId/materials` | `material:manage` | Create material/DPP |
| `PATCH` | `/materials/:materialId` | `material:manage` | Partially update material |
| `PUT` | `/materials/:materialId` | `material:manage` | Replace material |
| `DELETE` | `/materials/:materialId` | `material:manage` | Soft-delete material |
| `GET` | `/faculties` | `faculty:manage` | List faculties |
| `POST` | `/faculties` | `faculty:manage` | Create faculty |
| `PATCH` | `/faculties/:facultyId` | `faculty:manage` | Partially update faculty |
| `PUT` | `/faculties/:facultyId` | `faculty:manage` | Replace faculty |
| `DELETE` | `/faculties/:facultyId` | `faculty:manage` | Soft-delete faculty and clear references |
| `POST` | `/courses/:courseId/faculties` | `faculty:manage` | Assign faculty to course |
| `PATCH` | `/course-faculties/:assignmentId` | `faculty:manage` | Update assignment role/order |
| `PUT` | `/course-faculties/:assignmentId` | `faculty:manage` | Replace assignment role/order |
| `DELETE` | `/course-faculties/:assignmentId` | `faculty:manage` | Remove course-faculty assignment |
| `POST` | `/courses/:courseId/timetable` | `timetable:manage` | Create timetable session |
| `PATCH` | `/timetable/:sessionId` | `timetable:manage` | Partially update session |
| `PUT` | `/timetable/:sessionId` | `timetable:manage` | Replace session |
| `DELETE` | `/timetable/:sessionId` | `timetable:manage` | Soft-delete session |
| `GET` | `/coupons` | `pricing:manage` | List coupons (optional `?courseId=`) |
| `GET` | `/coupons/:couponId` | `pricing:manage` | Get one coupon |
| `POST` | `/coupons` | `pricing:manage` | Create coupon |
| `PATCH` | `/coupons/:couponId` | `pricing:manage` | Partially update coupon |
| `PUT` | `/coupons/:couponId` | `pricing:manage` | Replace coupon |
| `DELETE` | `/coupons/:couponId` | `pricing:manage` | Soft-delete coupon |
| `GET` | `/batches` | `batch:manage` | List batches with linked courses |
| `POST` | `/batches` | `batch:manage` | Create batch |
| `PATCH` | `/batches/:batchId` | `batch:manage` | Partially update batch |
| `PUT` | `/batches/:batchId` | `batch:manage` | Replace batch |
| `DELETE` | `/batches/:batchId` | `batch:manage` | Soft-delete batch, links and enrollment refs |
| `POST` | `/batches/:batchId/courses` | `batch:manage` | Link course to batch |
| `PATCH` | `/batch-courses/:batchCourseId` | `batch:manage` | Update link display order |
| `PUT` | `/batch-courses/:batchCourseId` | `batch:manage` | Replace link display order |
| `DELETE` | `/batch-courses/:batchCourseId` | `batch:manage` | Remove course from batch |
| `GET` | `/enrollments` | `enrollment:manage` | List enrollments with filters |
| `POST` | `/enrollments` | `enrollment:manage` | Create/restore enrollment manually |
| `PATCH` | `/enrollments/:enrollmentId` | `enrollment:manage` | Partially update enrollment |
| `PUT` | `/enrollments/:enrollmentId` | `enrollment:manage` | Replace enrollment state |
| `DELETE` | `/enrollments/:enrollmentId` | `enrollment:manage` | Soft-delete enrollment |

---

## User Flow — Discover, Purchase, Learn

### API call order (summary)

```text
0.  (Admin must have published the course with curriculum content.)
1.  GET    /api/v1/course/courses
              └─ public catalog; optional user Bearer adds isEnrolled/enrollment state
2.  GET    /api/v1/course/courses/:courseIdOrSlug
              └─ public course details, subjects, pricing, coupons, mediums
3.  POST   /api/v1/auth/login/email
              └─ returns accessToken (new users: POST /auth/signup/email → POST /auth/verify/email)
4.  POST   /api/v1/payment/purchase                         [Bearer user]
              ├─ free / 100% coupon → 201, enrollment ACTIVE immediately (skip to step 7)
              └─ paid → 202 with order PENDING + gatewayCheckout (no enrollment yet)
5.  Gateway → server signed webhook (required for paid activation):
    POST /api/v1/payment/webhook/cashfree or /razorpay    [signature only]
              └─ verifies signature/freshness + matching order/provider/references/amount/currency;
                 finalizes SUCCESS + ACTIVE enrollment, or marks FAILED (idempotent)
6.  POST /api/v1/payment/verify or GET /api/v1/payment/orders/:orderNumber/status [Bearer user]
              └─ read-only status check: 200 enrolled / 202 awaiting webhook / 402 failed
7.  GET    /api/v1/course/my-enrollments                    [Bearer user]
              └─ returns enrollmentId, courseId, slug, progress, validity
8.  GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId   [Bearer user]
              └─ accepts enrollment ID, course ID or course slug; returns subjects[] with subject IDs
9.  GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters [Bearer user]
              └─ returns chapters[] with chapter IDs and progress
10. GET    /api/v1/course/chapters/:chapterId               [Bearer user]
              └─ returns lectures[], dpps[], pdfs[]
11. GET    /api/v1/course/lectures/:lectureId/playback      [Bearer user]
              └─ returns video URL, saved progress, slide PDF, upNext[]
12. PATCH  /api/v1/course/lectures/:lectureId/progress      [Bearer user]
              └─ save currentTimeSec / durationSec / watchedPercent / isCompleted
13. GET    /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials [Bearer user]
              └─ list PDFs/DPPs with optional filters
14. PATCH  /api/v1/course/materials/:materialId/completion  [Bearer user]
              └─ mark a material/DPP completed or not completed
15. GET    /api/v1/course/continue-learning                 [Bearer user]
              └─ most recently watched lecture across active enrollments
```

### User sequence diagram

```mermaid
sequenceDiagram
    participant U as User App
    participant API as Backend API
    participant GW as Cashfree / Razorpay

    U->>API: GET /api/v1/course/courses (optional Bearer)
    API-->>U: published courses + pagination
    U->>API: GET /api/v1/course/courses/:courseIdOrSlug
    API-->>U: details, subjects, pricing, coupons
    U->>API: POST /api/v1/auth/login/email
    API-->>U: user accessToken
    U->>API: POST /api/v1/payment/purchase (Bearer)
    alt Free or 100% coupon
        API-->>U: 201 order SUCCESS + enrollment ACTIVE
    else Paid
        API->>GW: create provider order
        GW-->>API: providerOrderId + checkout payload
        API-->>U: 202 order PENDING + gatewayCheckout (no enrollment)
        U->>GW: complete checkout (redirect success does not activate)
        GW->>API: POST /api/v1/payment/webhook/:provider (signed)
        API-->>GW: 200 handled true/false
        Note over API: Verified webhook finalizes order + ACTIVE enrollment
        U->>API: POST /api/v1/payment/verify or GET orders/:orderNumber/status (Bearer)
        API-->>U: 200 enrolled / 202 awaiting webhook / 402 failed
    end
    U->>API: GET /api/v1/course/my-enrollments
    API-->>U: enrollmentId + course summary
    U->>API: GET /api/v1/course/my-enrollments/:id
    API-->>U: subjects[] (subject IDs)
    U->>API: GET .../subjects/:subjectId/chapters
    API-->>U: chapters[] (chapter IDs)
    U->>API: GET /api/v1/course/chapters/:chapterId
    API-->>U: lectures[], dpps[], pdfs[]
    U->>API: GET /api/v1/course/lectures/:lectureId/playback
    API-->>U: video + progress + upNext
    U->>API: PATCH /api/v1/course/lectures/:lectureId/progress
    API-->>U: updated progress
    U->>API: GET /api/v1/course/my-enrollments/:id/materials
    U->>API: PATCH /api/v1/course/materials/:materialId/completion
    U->>API: GET /api/v1/course/continue-learning
```

### Step-by-step details

1. **Browse the catalog (no login required)** — `GET /api/v1/course/courses`

   Query: `search`, `category`, `classLevel`, `board`, `language`, `popular`, `isFree`, `sortBy` (`popular`, `price_asc`, `price_desc`, `newest`), `page` (default 1, max 10000), `limit` (default 12, max 50). If a valid user Bearer token is sent, each course includes `isEnrolled`, `enrollmentStatus`, `enrollmentId`. Invalid/expired optional tokens are treated as unauthenticated. Only `PUBLISHED` courses are listed.

2. **View course details** — `GET /api/v1/course/courses/:courseIdOrSlug`

   `:courseIdOrSlug` accepts a course UUID or slug. Returns overview, subjects/chapters/lectures counts, timetable, faculties, pricing, coupons, validity and (with optional auth) enrollment state. Only `PUBLISHED` courses are visible publicly (a non-published course is only returned to an already-enrolled authenticated user).

3. **Authenticate** — `POST /api/v1/auth/login/email`

   ```json
   { "email": "student@example.com", "password": "Password@123" }
   ```

   A verified account receives `data.cookies.accessToken` (and refresh token) directly. Send `Authorization: Bearer <accessToken>` on all protected calls. New users sign up with `POST /api/v1/auth/signup/email`, verify with `POST /api/v1/auth/verify/email`, then use the returned token. See [AUTH_OTP_API.md](./AUTH_OTP_API.md).

4. **Purchase/enroll** — `POST /api/v1/payment/purchase` (Bearer user)

   ```json
   {
     "courseId": "<course-uuid>",
     "paymentMethod": "upi_gpay",
     "couponCode": "SAVE10"
   }
   ```

   - Course must be `PUBLISHED`, within `startDate`/`endDate`, and not already actively enrolled (`409` if already active).
   - Request body only needs `courseId`, `paymentMethod` and optional `couponCode`; `medium` and `expectedTotalAmount` are not accepted inputs. The server automatically picks the course's default medium (`language` if available in `mediums`, else first medium, fallback `Hinglish`).
   - Server computes base price, course discount, coupon discount and final amount.
   - Free course or 100% discounted total → `201` and enrollment is activated immediately (`provider: "free_checkout"`).
   - Paid course → `202` with `data.gatewayCheckout` (Cashfree hosted `checkoutUrl` or Razorpay payload), `data.order` in `PENDING`, `data.enrollment: null`. Complete checkout on the gateway and return to the frontend via `CASHFREE_RETURN_URL`; client redirect success does not activate enrollment.
   - Detailed request/response and provider/webhook rules: [PAYMENT_API.md](./PAYMENT_API.md).

5. **Webhook confirms paid payment** — gateway sends a signed server-to-server `POST /api/v1/payment/webhook/cashfree` or `POST /api/v1/payment/webhook/razorpay`. The backend verifies signature (and Cashfree timestamp freshness), matching order/provider/references/amount/currency, then atomically finalizes `SUCCESS` + `ACTIVE` enrollment (idempotent); failure webhooks mark the order `FAILED`. Configure the public HTTPS webhook URL in the provider dashboard; `localhost` cannot receive provider webhooks.

6. **Check read-only payment status** — `POST /api/v1/payment/verify` with `{ "orderNumber", "providerOrderId"? }` never calls the gateway or activates enrollment; it reports local webhook-confirmed state: `200` SUCCESS + receipt + enrollment, `202` awaiting signed webhook, `402` FAILED. The authenticated user can also poll `GET /api/v1/payment/orders/:orderNumber/status` until `data.order.status === "SUCCESS"` and `data.enrollment` is present.

7. **List my enrolled courses** — `GET /api/v1/course/my-enrollments` (Bearer user)

   Returns every enrollment for the user (`enrollmentId`, `courseId`, `slug`, title, thumbnail, pricing, `progressPercent`, `completedLecturesCount`, `totalLecturesCount`, `validity`, last-watched lecture info). Use `enrollmentId`/`courseId` in the next call.

8. **Get enrolled course/batch details** — `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId` (Bearer user)

   `:courseOrEnrollmentId` can be an enrollment ID, course ID, or course slug. Returns batch/course summary, `overallProgress`, `resources` (counts + batch-level PDFs), `subjects[]` (each with `id`, faculty, chaptersCount, lecturesCount, progress), and `validity` (`enrolledAt`, `validFrom`, `validUntil`, `daysRemaining`, `isExpired`). **Save the `subjects[].id` for the next call.**

9. **List chapters for a subject** — `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters` (Bearer user)

   Optional query: `category`, `search`. Returns `{ subject, categories, chapters[] }`. Each chapter includes `id`, `chapterNumber`, `title`, `category`, `status` (`LOCKED`/`NOT_STARTED`/`IN_PROGRESS`/`COMPLETED`), `videoCount`, `pdfCount`, `dppCount`, `completedLectures`, `progressPercent`. **Use `chapters[].id` as `:chapterId` next.**

10. **Get chapter details** — `GET /api/v1/course/chapters/:chapterId` (Bearer user)

    Returns `chapter`, `lectures[]` (each with `id`, `lectureNumber`, `title`, `lessonType`, `durationSec`, `videoUrl`, `status`, progress fields, `slidePdf`), `dpps[]` (with `id`, completion state) and `pdfs[]` (with `id`, `fileUrl`).

11. **Get lecture playback** — `GET /api/v1/course/lectures/:lectureId/playback` (Bearer user)

    Returns `enrollmentId`, `lecture` (video URL, duration, subject/chapter info), `faculty`, saved `progress` (`currentTimeSec`, `durationSec`, `watchedPercent`, `isCompleted`, `lastWatchedAt`), `slidePdf`, and `upNext[]` (remaining lectures in the same subject).

12. **Update lecture progress** — `PATCH /api/v1/course/lectures/:lectureId/progress` (Bearer user)

    ```json
    { "currentTimeSec": 240, "durationSec": 600, "watchedPercent": 40, "isCompleted": false }
    ```

    Provide at least one of `currentTimeSec`, `durationSec`, `watchedPercent`, `isCompleted` (optional `enrollmentId`/`batchId` also accepted). `watchedPercent` must be an integer `0..100`; time values are integers `>= 0`. This updates the user's lecture progress, enrollment's last-watched lecture and course progress counters.

13. **List study materials/PDFs** — `GET /api/v1/course/my-enrollments/:courseOrEnrollmentId/materials` (Bearer user)

    Query filters: `subjectId`, `chapterId`, `category`, `scope` (`BATCH`/`SUBJECT`/`CHAPTER`/`LESSON`), `search`. Returns `{ courseId, enrollmentId, materials[], filters: { subjects, categories } }`.

14. **Mark material/DPP completion** — `PATCH /api/v1/course/materials/:materialId/completion` (Bearer user)

    Body: `{ "isCompleted": true }`. Material must belong to the user's active enrolled course. Returns `materialId`, `enrollmentId`, `isCompleted`, `completedAt`.

15. **Continue learning** — `GET /api/v1/course/continue-learning` (Bearer user)

    Returns the most recently watched lecture across active enrollments with course/subject/chapter info and progress, or `data: null` with message `"No learning progress found"`.

### User endpoint reference

All paths below are relative to `/api/v1/course`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/courses` | Optional user Bearer | List published courses with enrollment state when authenticated |
| `GET` | `/courses/:courseIdOrSlug` | Optional user Bearer | Get published course details and enrollment state |
| `GET` | `/my-enrollments` | User Bearer | List my enrollments |
| `GET` | `/my-enrollments/:courseOrEnrollmentId` | User Bearer | Get enrolled batch/course details + subjects |
| `GET` | `/my-enrollments/:courseOrEnrollmentId/subjects/:subjectId/chapters` | User Bearer | List subject chapters and progress |
| `GET` | `/my-enrollments/:courseOrEnrollmentId/materials` | User Bearer | List study materials/DPPs |
| `GET` | `/chapters/:chapterId` | User Bearer | Get chapter details (lectures, DPPs, PDFs) |
| `GET` | `/lectures/:lectureId/playback` | User Bearer | Get lecture playback details and up-next list |
| `GET` | `/continue-learning` | User Bearer | Get most recent learning progress |
| `PATCH` | `/materials/:materialId/completion` | User Bearer | Mark material/DPP complete/incomplete |
| `PATCH` | `/lectures/:lectureId/progress` | User Bearer | Save lecture watch progress/completion |

### Access rules and errors for user course APIs

- Protected user endpoints require a valid **user** access token belonging to an active session. Admin tokens and expired/invalidated tokens return `401`.
- `my-enrollments/*`, `chapters/:chapterId`, `lectures/:lectureId/playback` and material completion require an **active, non-expired enrollment** for that course. Otherwise they return `403` (`"You are not enrolled in this course"` / `"Your course enrollment has expired or is not active"`).
- An expired `ACTIVE` enrollment is treated as expired based on `validUntil` even if the stored status is still `ACTIVE`.
- Invalid UUID path params (`subjectId`, `chapterId`, `lectureId`, `materialId`, etc.) return `400`; non-existent resources return `404`; duplicate resources return `409`; schema validation failures return `422`.
- `my-enrollments/:courseOrEnrollmentId` lookup accepts an enrollment UUID, course UUID or course slug for the authenticated user.
