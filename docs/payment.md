# Payment Module — Admin & User API Flows

This document explains the complete Payment module for course purchases, including **User**, **Gateway Webhook**, and **Admin** flows, with the exact order of API calls and which provider (Cashfree or Razorpay) is used.

Related docs:
- [PAYMENT_API.md](./PAYMENT_API.md) — environment configuration and full gateway checkout payload examples.
- [course.md](./course.md) — course catalog, enrollment and learning APIs.
- [ADMIN_API.md](./ADMIN_API.md) — admin request/response bodies.
- [AUTH_OTP_API.md](./AUTH_OTP_API.md) — user/admin login.

## Base Paths

| Area | Base path | Authentication |
| --- | --- | --- |
| User payment APIs | `/api/v1/payment` | User Bearer token |
| Gateway webhooks | `/api/v1/payment` | No user token; provider signature required |
| Admin payment APIs | `/api/v1/admin` | Admin Bearer token + permission `payment:manage` |

- Admin endpoints require `payment:manage`. With the built-in role mapping, `SUPER_ADMIN` has all permissions and `ADMIN` does **not** have `payment:manage` (or `enrollment:manage`), so payment admin routes return `403` for regular `ADMIN`.
- Standard response envelope: `{ "success": boolean, "code": number, "msg": string, "data": object }`. Errors omit `data`.
- Money amounts in request/response bodies are in **INR**; the database stores integer paise. `provider` values stored on orders include `cashfree`, `razorpay`, `free_checkout` (zero amount) or `unconfigured` (no gateway credentials).

---

## Provider Configuration & Selection

Environment variables (see `.env.example`):

```dotenv
PAYMENT_PROVIDER=auto

# Cashfree
CASHFREE_CLIENT_ID=
CASHFREE_CLIENT_SECRET=
CASHFREE_WEBHOOK_SECRET=      # optional; defaults to CASHFREE_CLIENT_SECRET
CASHFREE_ENV=sandbox          # sandbox | production
CASHFREE_API_VERSION=2023-08-01

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
# RAZORPAY_API_BASE=          # optional; defaults to https://api.razorpay.com/v1
```

`CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` are also accepted as aliases for the Cashfree client ID/secret. Do not commit real credentials.

### Dynamic provider selection (`getPaymentGatewayProvider`)

1. **Existing order verification / webhook** — when a provider is explicitly selected (the `:provider` URL param for webhooks, or an order's stored `cashfree`/`razorpay` provider for `verify`), that exact provider is used and never switched to the other gateway.
   - If the selected provider is not configured for `verify`, the order stays `PENDING` (`202`). If it is not configured for webhooks, signature verification fails (`401`).
   - If an order's stored provider is not `cashfree`/`razorpay` (for example `unconfigured` or `free_checkout`), `verify` falls back to the dynamic selection below.
2. **New purchase order** — `PAYMENT_PROVIDER` is treated as a preference:
   - `PAYMENT_PROVIDER=cashfree` or `razorpay`: use it if its credentials are configured; otherwise fall through to auto-detection.
   - `PAYMENT_PROVIDER=auto` or empty: auto-detect configured credentials. If **both** Cashfree and Razorpay are configured, **Cashfree is preferred**; if only one is configured, that one is used.
   - No provider configured: `UnconfiguredPaymentGateway` is used. The order is created in `PENDING` with `provider: "unconfigured"`; `purchase` returns `202` with `gatewayCheckout.requiresGatewayConfiguration = true`; `verify` returns `202` pending.

### Which provider is used for an order?

`POST /api/v1/payment/purchase` decides the provider at creation time and stores it on the order. Later `POST /api/v1/payment/verify` reads the order's stored provider (when it is `cashfree` or `razorpay`), so changing `.env` later does not switch an existing order to the other gateway. Webhooks use the provider in the URL and must match the order's stored provider.

---

## User Flow — Purchase a Course & Activate Enrollment

### API call order (summary)

```text
0.  Admin prereq: course is PUBLISHED (and gateway configured for paid courses).
1.  GET    /api/v1/course/courses/:courseIdOrSlug           [optional, public/optional Bearer]
              └─ read price, mediums, validity before purchase
2.  POST   /api/v1/auth/login/email
              └─ returns user accessToken (new user: POST /auth/signup/email → POST /auth/verify/email)
3.  POST   /api/v1/payment/purchase                         [Bearer user]
              ├─ Free course / 100% coupon:
              │    201, order SUCCESS, provider free_checkout, enrollment ACTIVE, no gateway
              └─ Paid course:
                   202, order PENDING + gatewayCheckout (Cashfree or Razorpay)
4.  Client completes checkout on the selected gateway using data.gatewayCheckout.
5.  POST   /api/v1/payment/verify                           [Bearer user]
              ├─ 200 → payment verified + enrollment ACTIVE (idempotent if already SUCCESS)
              ├─ 202 → payment pending/authorized but not captured
              └─ 402 → payment failed (order marked FAILED)
6.  Gateway webhook (parallel/asynchronous):
    POST   /api/v1/payment/webhook/:provider                [provider → server, signature header]
              └─ verifies signature + amount/currency/references; marks SUCCESS + enrolls,
                 or marks FAILED; ignored/mismatched events return 200 handled:false
7.  GET    /api/v1/payment/orders/:orderNumber/status       [Bearer user]
              └─ poll while verify returned 202 / awaiting webhook
                 returns order, receipt (only when SUCCESS), enrollment (only when SUCCESS)
8.  GET    /api/v1/course/my-enrollments                    [Bearer user]
              └─ access the purchased course (see course.md)
```

> Purchase can also include an optional `paymentVerification` object for inline verification. In that case the provider is verified during `/purchase` itself and returns `201` (verified + enrolled), `202` (pending) or `402` (failed) instead of creating a fresh checkout payload.

### User sequence diagram

```mermaid
sequenceDiagram
    participant U as User App
    participant API as Backend API
    participant GW as Payment Gateway

    U->>API: POST /api/v1/auth/login/email
    API-->>U: user accessToken
    U->>API: GET /api/v1/course/courses/:courseIdOrSlug (optional)
    API-->>U: price, mediums
    U->>API: POST /api/v1/payment/purchase (Bearer)
    alt Free / 100% coupon
        API-->>U: 201 enrolled (free_checkout)
    else Paid
        API->>GW: create provider order
        GW-->>API: providerOrderId + checkout payload
        API-->>U: 202 order PENDING + gatewayCheckout
        U->>GW: complete checkout
        par Client verification
            U->>API: POST /api/v1/payment/verify (Bearer)
            API->>GW: verify order/payment
            API-->>U: 200 success / 202 pending / 402 failed
        and Gateway webhook
            GW->>API: POST /api/v1/payment/webhook/:provider
            API-->>GW: 200 handled true/false
        end
        U->>API: GET /api/v1/payment/orders/:orderNumber/status (if pending)
        API-->>U: order + receipt + enrollment
    end
    U->>API: GET /api/v1/course/my-enrollments (Bearer)
```

### Step-by-step details

1. **Read course pricing/mediums (optional)** — `GET /api/v1/course/courses/:courseIdOrSlug`. Confirm the course is published and within its enrollment window (`startDate`/`endDate`), and choose a `medium` from the course's `mediums`.

2. **Login** — `POST /api/v1/auth/login/email` (or signup + verify). Send `Authorization: Bearer <userAccessToken>` on purchase/verify/status calls. Only one session is active per user.

3. **Create purchase order** — `POST /api/v1/payment/purchase`

   Body:

   ```json
   {
     "courseId": "<course-uuid>",
     "paymentMethod": "upi_gpay",
     "medium": "English",
     "couponCode": "SAVE10",
     "expectedTotalAmount": 499
   }
   ```

   | Field | Type | Required | Notes |
   | --- | --- | --- | --- |
   | `courseId` | UUID | yes | Course must be `PUBLISHED` and inside its enrollment window |
   | `paymentMethod` | enum | yes | `upi_gpay`, `upi_phonepe`, `card`, `netbanking`, `wallet` |
   | `medium` | string (1..50) | yes | Must match one of the course `mediums` (case-insensitive) |
   | `couponCode` | string (max 50) | no | Validated server-side (active, date window, course scope, maxUses, minOrderAmount) |
   | `expectedTotalAmount` | number (INR >= 0) | no | Recorded for reference; never trusted for charging |
   | `paymentVerification` | object | no | Optional inline verification: `{ providerOrderId?, providerPaymentId?, providerSignature? }` |

   Server logic:
   - Resolves user and course; rejects non-published/missing course (`404`), closed/not-started enrollment window (`400`), unsupported medium (`400`), and existing active non-expired enrollment (`409`).
   - Computes base amount, course discount, coupon discount and final amount in paise from database values. A coupon must be active, within `startsAt`/`expiresAt`, not exceed `maxUses`, and meet `minOrderAmount`.
   - **Free / 100% discount** (`finalAmount === 0`): creates a `free_checkout` order and immediately finalizes it as `SUCCESS` with a receipt and active enrollment. Returns **`201`**:

     ```json
     {
       "success": true,
       "code": 201,
       "msg": "Course enrolled successfully",
       "data": {
         "enrollmentActivated": true,
         "requiresPaymentConfirmation": false,
         "order": { "orderNumber": "ORD-...", "status": "SUCCESS", "...": "..." },
         "receipt": { "orderNumber": "ORD-...", "receiptNumber": "RCPT-...", "status": "SUCCESS", "...": "..." },
         "enrollment": { "...": "..." },
         "gatewayCheckout": null
       }
     }
     ```

   - **Paid without inline verification**: calls the selected gateway's `createOrder`.
     - Gateway order created: local order `PENDING` with `provider = cashfree|razorpay` and `providerOrderId`; returns **`202`** with `gatewayCheckout`.
     - Gateway init failure: local order `FAILED`; returns **`502`**.
     - Unconfigured gateway: local order `PENDING`, `provider = "unconfigured"`, returns **`202`** and `gatewayCheckout.requiresGatewayConfiguration: true` (no real gateway order).
   - **Paid with inline `paymentVerification`**: verifies immediately with the gateway. `verified && SUCCESS` → finalize + enroll, **`201`**; `FAILED` → order `FAILED`, **`402`**; pending → order stays `PENDING`, **`202`**.

   Gateway checkout payloads (response `data.gatewayCheckout`):

   - **Cashfree** (key fields): `provider: "cashfree"`, `orderId` / `orderNumber` / `providerOrderId` (same merchant `ORD-...`), `cfOrderId`, `paymentSessionId`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`.
   - **Razorpay** (key fields): `provider: "razorpay"`, `orderId` / `providerOrderId` / `razorpayOrderId` (`order_...`), `razorpayKeyId` and `key`, `orderNumber`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`, `notes` (`order_number`, `course_id`, `user_id`, `payment_method`), `prefill`.
   - Full examples: [PAYMENT_API.md](./PAYMENT_API.md).

4. **Complete gateway checkout** on the client using `gatewayCheckout` (`paymentSessionId` + order ID for Cashfree; `key` + `order_id` + amount/currency for Razorpay).

5. **Verify payment** — `POST /api/v1/payment/verify` (Bearer user)

   ```json
   {
     "orderNumber": "ORD-...",
     "providerOrderId": "order_... / ORD-...",
     "providerPaymentId": "pay_... / cf_payment_id",
     "providerSignature": "razorpay_signature_for_checkout"
   }
   ```

   - Finds the local order by `orderNumber` **and** authenticated user (`404` if not owner/missing). If the order already stores a `providerOrderId` and the request supplies a different `providerOrderId`, returns `400`. If order is already `SUCCESS`, returns **`200`** idempotently with the existing enrollment.
   - Resolves provider from the order's stored provider (`cashfree` or `razorpay`).
   - **Cashfree verification**: calls Cashfree `GET /orders/:orderNumber` and `GET /orders/:orderNumber/payments`; validates returned order id, amount, currency, tags (`order_number`, `course_id`, `user_id`), and checks payment status `SUCCESS` (`is_captured !== false`); if `providerPaymentId` is given, that exact payment must belong to the order.
   - **Razorpay verification**: if both `providerPaymentId` and `providerSignature` are supplied, validates checkout signature `HMAC_SHA256(providerOrderId + "|" + providerPaymentId, keySecret)`. Requires `providerOrderId`; fetches the Razorpay order and payment(s); validates `receipt`/`notes.order_number`, `notes.course_id`, `notes.user_id`, amount (paise), currency, and captured status; matches `providerPaymentId` when supplied.
   - Outcomes:
     - Verified `SUCCESS` → atomic finalize + enroll, **`200`** with `order`, `receipt`, `enrollment` (`enrollmentActivated: true`).
     - `PENDING` (gateway not captured yet/unreachable/unconfigured) → order remains `PENDING`, **`202`**.
     - `FAILED` (signature/amount/reference mismatch or failed payment) → order marked `FAILED`, **`402`**.

6. **Gateway webhook (server-to-server, no Bearer token)** — `POST /api/v1/payment/webhook/:provider`

   | Provider | URL | Required headers | Signature formula |
   | --- | --- | --- | --- |
   | Cashfree | `POST /api/v1/payment/webhook/cashfree` | `x-webhook-signature`, `x-webhook-timestamp` | `Base64(HMAC_SHA256(timestamp + rawBody, cashfreeWebhookSecret))` |
   | Razorpay | `POST /api/v1/payment/webhook/razorpay` | `x-razorpay-signature` | `Hex(HMAC_SHA256(rawBody, razorpayWebhookSecret))` |

   - Raw body is preserved (not JSON-parsed by the framework) and capped at 10,000 bytes (larger → `413`).
   - Unsupported `:provider` → `404`; invalid/empty signature or missing timestamp → `401`; malformed JSON → `400`.
   - Supported event types:
     - **Cashfree success**: `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_SUCCESS`. **Failed**: `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_FAILED`, `PAYMENT_USER_DROPPED_WEBHOOK`, `PAYMENT_USER_DROPPED`. Success requires payment status `SUCCESS`, matching payment/order amount and currency, valid `cf_payment_id`, and `is_captured !== false`.
     - **Razorpay success**: `payment.captured`, `order.paid`. **Failed**: `payment.failed`. Success requires a captured payment with matching amount/currency and consistent order/payment amount/currency.
   - The handler finds the local order by provider order ID, verifies `order.provider === :provider`, validates optional order/course/user references present in the payload, and checks amount (paise) and currency exactly match the local order.
   - Success → atomic finalize + enroll (idempotent if already `SUCCESS`); failure → mark `FAILED` only if not already `SUCCESS`.
   - Responses always `200` when the webhook is authenticated:
     - Processed: `data: { "handled": true, "status": "SUCCESS" | "FAILED", "orderNumber": "ORD-..." }`
     - Ignored/mismatched/unknown event: `data: { "handled": false, "reason": "..." }`
   - Both webhook and `/verify` can finalize the same order safely; finalize checks `status === SUCCESS` inside a transaction and returns existing order + enrollment.

7. **Poll order status (if verify returned 202 or webhook not yet received)** — `GET /api/v1/payment/orders/:orderNumber/status` (Bearer user)

   Returns `{ order, receipt, enrollment }` for the authenticated owner's order (`404` otherwise). `receipt` and `enrollment` are `null` unless `order.status === "SUCCESS"`.

8. **Access the course** — after `order.status === "SUCCESS"`, call `GET /api/v1/course/my-enrollments` and continue with [course.md](./course.md).

### Order finalization behavior

`finalizeOrderSuccessAndEnrollTx` runs in a single DB transaction:

1. Locks the order; if already `SUCCESS`, returns the existing order and enrollment (idempotent).
2. Ensures the course is still `PUBLISHED` and not deleted (`404` if no longer available).
3. Rejects if the user already has an `ACTIVE` enrollment whose `validUntil > now` (`409`).
4. If a coupon was applied, atomically increments `coupons.usedCount` only while the coupon is still valid/active and under `maxUses` (`400` otherwise).
5. Marks order `SUCCESS`, stores receipt number, provider IDs, gateway response, clears `failureReason`, sets `paidAt`.
6. Computes validity: uses course `validUntil` if in the future, otherwise `now + validityDays` (default 365 days).
7. Creates a new `ACTIVE` enrollment (with the purchased `medium`, payment order link, total lecture count) or reactivates an existing non-active/expired enrollment.

### User/webhook endpoint reference

All paths below are relative to `/api/v1/payment`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/purchase` | User Bearer | Create purchase order; free → enroll, paid → checkout payload |
| `POST` | `/verify` | User Bearer | Verify payment with stored provider and activate enrollment |
| `GET` | `/orders/:orderNumber/status` | User Bearer | Get order/receipt/enrollment status for own order |
| `POST` | `/webhook/:provider` | Provider signature only | Receive Cashfree/Razorpay webhook and finalize/fail order |

---

## Admin Flow — Manage Payment Orders

### API call order (summary)

```text
1.  POST   /api/v1/admin/auth/login                          [admin login]
              └─ returns adminAccessToken (must have payment:manage → SUPER_ADMIN)
2.  GET    /api/v1/admin/payment-orders?userId=&courseId=&status=
              └─ inspect existing orders (all statuses)
3.  POST   /api/v1/admin/payment-orders                      [payment:manage]
              └─ create manual/backfill order
                 ├─ status SUCCESS → immediately finalizes order + activates enrollment
                 └─ status PENDING/other → returns order with enrollment null
4.  PATCH  /api/v1/admin/payment-orders/:orderId             [payment:manage]
    or PUT /api/v1/admin/payment-orders/:orderId             [payment:manage]
              └─ update details; setting status SUCCESS finalizes + enrolls
5.  POST   /api/v1/admin/payment-orders/:orderId/verify      [payment:manage]
              └─ manual override: CREATED/PENDING/FAILED → SUCCESS + enrollment
6.  DELETE /api/v1/admin/payment-orders/:orderId             [payment:manage]
              └─ soft-delete order only (does NOT revoke existing enrollment)
```

### Admin sequence diagram

```mermaid
sequenceDiagram
    participant Admin as Admin Client
    participant API as Backend API

    Admin->>API: POST /api/v1/admin/auth/login
    API-->>Admin: adminAccessToken (payment:manage)
    Admin->>API: GET /api/v1/admin/payment-orders?status=PENDING
    API-->>Admin: orders[]
    Admin->>API: POST /api/v1/admin/payment-orders
    API-->>Admin: order (+ enrollment if status SUCCESS)
    Admin->>API: PATCH /api/v1/admin/payment-orders/:orderId
    Admin->>API: POST /api/v1/admin/payment-orders/:orderId/verify
    API-->>Admin: order SUCCESS + active enrollment
    Admin->>API: DELETE /api/v1/admin/payment-orders/:orderId
    API-->>Admin: {id, deleted: true}
```

### Step-by-step details

1. **Admin login** — `POST /api/v1/admin/auth/login`. The token must belong to an admin with `payment:manage` (currently `SUPER_ADMIN`). Regular `ADMIN` receives `403 "Missing permission: payment:manage"` on all routes below.

2. **List orders** — `GET /api/v1/admin/payment-orders`

   Optional query filters: `userId`, `courseId`, `status` (`CREATED`, `PENDING`, `SUCCESS`, `FAILED`, `REFUNDED`, `CANCELLED`). Returns formatted orders with `orderId` (UUID), `orderNumber`, `userId`, `courseId`, `couponId`, `couponCode`, `receiptNumber`, `medium`, `paymentMethod`, `provider`, provider IDs, amounts (`originalAmount`, `courseDiscountAmount`, `couponDiscountAmount`, `totalPaidAmount`, `expectedTotalAmount`), `status`, `failureReason`, `paidAt`, `metadata`, `createdAt`, `updatedAt`.

3. **Create manual/backfill order** — `POST /api/v1/admin/payment-orders`

   Required: `userId`, `courseId`, `paymentMethod` (`upi_gpay`, `upi_phonepe`, `card`, `netbanking`, `wallet`). Optional:
   - `orderNumber` (unique; auto-generated `ORD-YYYYMMDD-<hex>` if omitted)
   - `medium` (defaults to course language and must match a course medium)
   - `couponId` and/or `couponCode` (validated against the course; coupon code determines coupon if `couponId` omitted)
   - `provider` (default `"manual"`), provider IDs/signature
   - `currency` (default course currency), `expectedTotalAmount`
   - `baseAmount`, `courseDiscount`, `couponDiscount`, `finalAmount` (INR). If omitted, derived from course pricing/coupon discounts; `finalAmount` must equal `baseAmount - courseDiscount - couponDiscount`
   - `status` (default `PENDING`; can be `SUCCESS`, etc.), `receiptNumber`, `paidAt`, `failureReason`, `gatewayResponse`, `metadata`
   - A `SUCCESS` order automatically gets a receipt number/paidAt and is finalized immediately: order becomes `SUCCESS` and enrollment is activated in the same transaction.

4. **Update order** — `PATCH` (partial, at least one field) or `PUT` (replace) `/api/v1/admin/payment-orders/:orderId`

   - Amounts must always satisfy `finalAmount = baseAmount - courseDiscount - couponDiscount`.
   - A `SUCCESS` order cannot be moved to another status (`409`) and its amounts cannot be changed (`409`).
   - Changing a non-success order to `status: "SUCCESS"` triggers finalization + enrollment activation. Changing to `FAILED`/`CANCELLED` clears `paidAt`.

5. **Manual verify** — `POST /api/v1/admin/payment-orders/:orderId/verify`

   Optional body: `{ providerOrderId?, providerPaymentId?, providerSignature?, receiptNumber?, gatewayResponse?, metadata? }`. This is a **manual override** and does not call Cashfree/Razorpay.

   - If already `SUCCESS`: idempotently returns the order and existing enrollment.
   - Allowed from `CREATED`, `PENDING` or `FAILED` only; `REFUNDED`/`CANCELLED` returns `409`.
   - Generates a `receiptNumber` when omitted, runs the same finalize transaction (order `SUCCESS` + active enrollment), updates `metadata` if supplied, and returns `{ order, enrollment }` with `200`.

6. **Delete order** — `DELETE /api/v1/admin/payment-orders/:orderId`

   Soft-deletes the payment order. It does **not** revoke an existing enrollment. Returns `{ "id": "<orderId>", "deleted": true }`.

### Admin endpoint reference

All paths below are relative to `/api/v1/admin` and require permission `payment:manage`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/payment-orders` | List payment orders with optional user/course/status filters |
| `POST` | `/payment-orders` | Create manual/backfill order; `SUCCESS` immediately enrolls |
| `PATCH` | `/payment-orders/:orderId` | Partially update order; setting `SUCCESS` finalizes + enrolls |
| `PUT` | `/payment-orders/:orderId` | Replace order details; setting `SUCCESS` finalizes + enrolls |
| `POST` | `/payment-orders/:orderId/verify` | Manually verify an order and activate enrollment |
| `DELETE` | `/payment-orders/:orderId` | Soft-delete order without revoking enrollment |

---

## Status Codes and Common Rules

| Scenario | HTTP status |
| --- | --- |
| Free / 100% coupon purchase or inline verification success | `201` |
| Paid purchase created with checkout payload | `202` |
| Payment verified and enrollment activated (or already SUCCESS) | `200` |
| Payment pending / awaiting capture / gateway unreachable | `202` |
| Payment failed / signature or amount mismatch | `402` |
| Manual verification of non-verifiable order status (`CANCELLED`/`REFUNDED`) | `409` |
| Gateway initialization failure | `502` |
| Invalid request field (course/medium/coupon/amount/order mismatch) | `400` or `422` |
| Missing/invalid/expired user or admin token | `401` |
| User not enrolled / missing admin permission | `403` |
| Course/order/provider not found, wrong owner | `404` |
| Duplicate active enrollment / successful order cannot be changed | `409` |
| Webhook body larger than 10,000 bytes | `413` |
| Webhook invalid/missing signature | `401` |
| Webhook malformed JSON | `400` |
| Webhook authenticated but ignored/unmatched | `200` with `handled: false` |

Key ownership and safety rules:
- `purchase`, `verify` and `orders/:orderNumber/status` operate only on the authenticated user's own orders.
- Prices, discounts, coupons and final amount are always computed server-side from database state.
- `verify` and webhooks verify amount, currency, provider order/payment IDs, and course/user references before activating enrollment.
- Webhook signature verification uses timing-safe comparison; raw request bytes are required for signature checks.
