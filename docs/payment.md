# Payment Module — Admin, User & Secure Webhook Flows

This document explains the complete Payment module for course purchases, including **User**, **Secure Gateway Webhook**, and **Admin** flows. Paid enrollment activation is **webhook-only** for both **Cashfree** and **Razorpay**.

Related docs:
- [PAYMENT_API.md](./PAYMENT_API.md) — environment configuration, dashboard webhook setup, and full gateway checkout payload examples.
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

Environment variables (see `.env.example` and [PAYMENT_API.md](./PAYMENT_API.md)):

```dotenv
PAYMENT_PROVIDER=auto

# Cashfree
CASHFREE_CLIENT_ID=
CASHFREE_CLIENT_SECRET=
CASHFREE_WEBHOOK_SECRET=           # optional override; leave empty normally
CASHFREE_WEBHOOK_TOLERANCE_SECONDS=300
CASHFREE_ENV=sandbox               # sandbox | production
CASHFREE_API_VERSION=2023-08-01

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=           # required; must match Razorpay Dashboard webhook secret
# RAZORPAY_API_BASE=               # optional; defaults to https://api.razorpay.com/v1
```

`CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` are also accepted as aliases for the Cashfree client ID/secret. Do not commit real credentials.

### Dynamic provider selection (`getPaymentGatewayProvider`)

1. **New purchase** — `PAYMENT_PROVIDER` is treated as a preference:
   - `PAYMENT_PROVIDER=cashfree` or `razorpay`: use it if its credentials are configured; otherwise fall through to auto-detection.
   - `PAYMENT_PROVIDER=auto` or empty: auto-detect configured credentials. If **both** are configured, **Cashfree is preferred**; if only one is configured, that one is used.
   - No provider configured: `UnconfiguredPaymentGateway` is used. The order is created in `PENDING` with `provider: "unconfigured"`; `purchase` returns `202` with `gatewayCheckout.requiresGatewayConfiguration = true`. It cannot receive a valid webhook signature.
2. **Webhook** — the provider comes from the URL (`:provider`). That exact provider's credentials must be configured and the order's stored `provider` must match it; it never switches to the other gateway. Missing credentials or wrong provider → signature fails/event rejected.
3. **`/verify` status check** — read-only; does not contact the gateway and does not use provider credentials.

### Which provider is used for an order?

`POST /api/v1/payment/purchase` decides the provider at creation time and stores it on the order. Webhook delivery must use that provider's URL (`/webhook/cashfree` or `/webhook/razorpay`); a webhook from the other provider is rejected as `Payment provider mismatch`. Changing `.env` later never switches an existing order to the other gateway.

---

## User Flow — Purchase a Course & Activate Enrollment

### API call order (summary)

```text
0.  Admin prereq: course is PUBLISHED; gateway credentials configured; public HTTPS
    webhook URL configured in the provider dashboard.
1.  GET    /api/v1/course/courses/:courseIdOrSlug           [optional, public/optional Bearer]
              └─ read price, mediums, validity before purchase
2.  POST   /api/v1/auth/login/email
              └─ returns user accessToken (new user: POST /auth/signup/email → POST /auth/verify/email)
3.  POST   /api/v1/payment/purchase                         [Bearer user]
              ├─ Free course / 100% coupon:
              │    201, order SUCCESS, provider free_checkout, enrollment ACTIVE, no gateway
              └─ Paid course:
                   202, order PENDING + gatewayCheckout (Cashfree or Razorpay)
                   (NO enrollment is created yet)
4.  Client completes checkout on the selected gateway using data.gatewayCheckout.
5.  Gateway webhook (server-to-server, asynchronous):
    POST   /api/v1/payment/webhook/:provider                [provider → server, signature header]
              └─ verifies raw-body signature + matching order/provider/references/amount/currency;
                 success finalizes order SUCCESS + activates enrollment (idempotent);
                 failure marks order FAILED; ignored/mismatched events return 200 handled:false
6.  POST   /api/v1/payment/verify                           [Bearer user]
              └─ read-only webhook-confirmed status check:
                 200 SUCCESS + receipt + enrollment / 202 awaiting webhook / 402 FAILED
7.  GET    /api/v1/payment/orders/:orderNumber/status       [Bearer user]
              └─ poll while awaiting webhook; returns order, receipt (only SUCCESS), enrollment (only SUCCESS)
8.  GET    /api/v1/course/my-enrollments                    [Bearer user]
              └─ access the purchased course (see course.md)
```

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
        API-->>U: 202 order PENDING + gatewayCheckout (no enrollment yet)
        U->>GW: complete checkout
        GW->>API: POST /api/v1/payment/webhook/:provider (signed)
        API->>API: verify signature/freshness + match order + finalize
        API-->>GW: 200 handled true/false
        U->>API: POST /api/v1/payment/verify or GET /orders/:orderNumber/status (Bearer)
        API-->>U: 200 SUCCESS + receipt + enrollment (or 202 awaiting webhook / 402 failed)
    end
    U->>API: GET /api/v1/course/my-enrollments (Bearer)
```

### Step-by-step details

1. **Read course pricing/mediums (optional)** — `GET /api/v1/course/courses/:courseIdOrSlug`. Confirm the course is published and within its enrollment window (`startDate`/`endDate`). The server automatically selects the course's default medium (`language` if available in `mediums`, else first medium, fallback `Hinglish`).

2. **Login** — `POST /api/v1/auth/login/email` (or signup + verify). Send `Authorization: Bearer <userAccessToken>` on purchase/verify/status calls. Only one session is active per user.

3. **Create purchase order** — `POST /api/v1/payment/purchase`

   Body:

   ```json
   {
     "courseId": "<course-uuid>",
     "paymentMethod": "upi_gpay",
     "couponCode": "SAVE10"
   }
   ```

   | Field | Type | Required | Notes |
   | --- | --- | --- | --- |
   | `courseId` | UUID | yes | Course must be `PUBLISHED` and inside its enrollment window |
   | `paymentMethod` | enum | yes | `upi_gpay`, `upi_phonepe`, `card`, `netbanking`, `wallet` |
   | `couponCode` | string (max 50) | no | Validated server-side (active, date window, course scope, maxUses, minOrderAmount) |

   `medium` and `expectedTotalAmount` are no longer part of the request. If a client still sends them they are ignored. The server automatically picks the course's default medium (`language` if available in `mediums`, else first medium, fallback `Hinglish`).

   Server logic:
   - Resolves user and course; rejects non-published/missing course (`404`), closed/not-started enrollment window (`400`), and existing active non-expired enrollment (`409`).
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

   - **Paid course**: calls the selected gateway's `createOrder` and never marks the order `SUCCESS` or enrolls the user. Inline/client verification is not supported; legacy `paymentVerification` fields are ignored/rejected by schema and cannot activate enrollment.
     - Gateway order created: local order `PENDING` with `provider = cashfree|razorpay` and `providerOrderId`; returns **`202`** with `gatewayCheckout` and `enrollmentActivated: false`; `enrollment: null`.
     - Gateway init failure: local order `FAILED`; returns **`502`**.
     - Unconfigured gateway: local order `PENDING`, `provider = "unconfigured"`, returns **`202`** and `gatewayCheckout.requiresGatewayConfiguration = true` (no real gateway order; no webhook can activate it).

   Gateway checkout payloads (response `data.gatewayCheckout`):

   - **Cashfree** (key fields): `provider: "cashfree"`, `orderId` / `orderNumber` / `providerOrderId` (same merchant `ORD-...`), `cfOrderId`, `paymentSessionId`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`.
   - **Razorpay** (key fields): `provider: "razorpay"`, `orderId` / `providerOrderId` / `razorpayOrderId` (`order_...`), `razorpayKeyId` and `key`, `orderNumber`, `amount`, `amountPaise`, `currency`, `preferredMethod`, `orderStatus`, `notes` (`order_number`, `course_id`, `user_id`, `payment_method`), `prefill`.
   - Full examples: [PAYMENT_API.md](./PAYMENT_API.md).

4. **Complete gateway checkout** on the client using `gatewayCheckout` (`paymentSessionId` + order ID for Cashfree; `key` + `order_id` + amount/currency for Razorpay).

5. **Gateway webhook (server-to-server, no Bearer token)** — `POST /api/v1/payment/webhook/:provider`. This is the **only** path that finalizes a paid order and activates enrollment.

   | Provider | URL | Required headers | Signature formula |
   | --- | --- | --- | --- |
   | Cashfree | `POST /api/v1/payment/webhook/cashfree` | `x-webhook-signature`, `x-webhook-timestamp` | `Base64(HMAC_SHA256(timestamp + rawBody, cashfreeSecret))` |
   | Razorpay | `POST /api/v1/payment/webhook/razorpay` | `x-razorpay-signature` | `Hex(HMAC_SHA256(rawBody, razorpayWebhookSecret))` |

   - `cashfreeSecret` is `CASHFREE_CLIENT_SECRET` by default (`CASHFREE_WEBHOOK_SECRET` only overrides it when explicitly set); `razorpayWebhookSecret` is `RAZORPAY_WEBHOOK_SECRET`. Missing secret/credentials fail closed (`401`).
   - Raw body is preserved (route uses `parse: "none"`) and capped at 10,000 bytes (larger → `413`).
   - Signature comparison is timing-safe. Cashfree `x-webhook-timestamp` accepts Unix seconds or milliseconds and must be within ±`CASHFREE_WEBHOOK_TOLERANCE_SECONDS` (default 300 seconds); missing/stale/future/invalid timestamps fail `401` (replay protection).
   - Unsupported `:provider` → `404`; invalid/empty signature or missing timestamp → `401`; malformed JSON → `400`.
   - Supported event types:
     - **Cashfree success**: `PAYMENT_SUCCESS_WEBHOOK`, `PAYMENT_SUCCESS`. **Failed**: `PAYMENT_FAILED_WEBHOOK`, `PAYMENT_FAILED`, `PAYMENT_USER_DROPPED_WEBHOOK`, `PAYMENT_USER_DROPPED`. Success requires matching order/payment IDs, payment status `SUCCESS`, `is_captured !== false`, valid `cf_payment_id`, and matching payment/order amount and currency.
     - **Razorpay success**: `payment.captured`, `order.paid`. **Failed**: `payment.failed`. Success requires a captured payment with matching amount/currency, non-empty payment ID, consistent order/payment IDs, and consistent order/payment amount/currency when order entity is present.
   - The handler finds the local order by provider order ID, verifies `order.provider === :provider`, validates order/course/user references present in the payload, and checks event amount (paise) and currency exactly match the local order. Any mismatch is ignored (`handled: false`).
   - Success → single transaction with row-level lock (`finalizeOrderSuccessAndEnrollTx`): if already `SUCCESS`, returns existing order + enrollment (`alreadyProcessed: true`) without duplicate enrollment/receipt/coupon usage; refuses `REFUNDED`/`CANCELLED`.
   - Failure → marks order `FAILED` only while not `SUCCESS`/`REFUNDED`/`CANCELLED`. A late failure event never regresses a successful order.
   - Duplicate/replayed/retried webhooks are safe: order-state idempotency, conditional failure updates, and row locking ensure one enrollment and no regression.
   - Responses always `200` when the webhook is authenticated:
     - Processed: `data: { "handled": true, "status": "SUCCESS" | "FAILED", "orderNumber": "ORD-..." }` plus `alreadyProcessed` on success.
     - Ignored/mismatched/unknown event: `data: { "handled": false, "reason": "..." }`.
   - **Setup**: configure the dashboard URL to `https://<public-domain>/api/v1/payment/webhook/cashfree` or `/razorpay`; for Razorpay, set the same webhook secret in `RAZORPAY_WEBHOOK_SECRET`. Local `localhost` requires a public HTTPS tunnel/proxy.

6. **Check payment status** — `POST /api/v1/payment/verify` (Bearer user) is a **read-only** check. It never calls Cashfree/Razorpay and never mutates the order.

   ```json
   {
     "orderNumber": "ORD-...",
     "providerOrderId": "order_... / ORD-..."
   }
   ```

   - Finds the local order by `orderNumber` **and** authenticated user (`404` if not owner/missing). If the order stores a `providerOrderId` and the request supplies a different one, returns `400`.
   - Legacy `providerPaymentId` / `providerSignature` fields are accepted for backward compatibility only and ignored.
   - Outcomes:
     - `200`: order already `SUCCESS` via signed webhook → `order`, `receipt`, `enrollment` (`enrollmentActivated: true`).
     - `202`: awaiting signed payment webhook confirmation (order not `SUCCESS`); `receipt: null`, `enrollment: null`.
     - `402`: order `FAILED`/`REFUNDED`/`CANCELLED`; returns stored failure reason.
   - An order only moves to `SUCCESS` through a verified webhook (or an admin manual action).

7. **Poll order status** — `GET /api/v1/payment/orders/:orderNumber/status` (Bearer user)

   Returns `{ order, receipt, enrollment }` for the authenticated owner's order (`404` otherwise). `receipt` and `enrollment` are `null` unless `order.status === "SUCCESS"`.

8. **Access the course** — after `order.status === "SUCCESS"` (webhook processed), call `GET /api/v1/course/my-enrollments` and continue with [course.md](./course.md).

### Order finalization behavior

`finalizeOrderSuccessAndEnrollTx` runs in a single DB transaction:

1. Locks the order (`FOR UPDATE`) and the user row (serializes concurrent finalizations for the same user); if the order is already `SUCCESS`, returns the existing order and enrollment (idempotent).
2. Requires the course to still exist and not be deleted (`404` if deleted). A course that was unpublished/archived after checkout does not block a paid enrollment.
3. If the user already has an active non-expired enrollment (for example, two checkouts paid concurrently), keeps that enrollment and still finalizes the paid order with its receipt instead of failing with `409`.
4. If a coupon was applied, increments `coupons.usedCount` only while the coupon is still valid/active and under `maxUses`. For a zero-amount/free order it fails closed if no longer usable; for an already-paid order it logs a warning and still finalizes at the paid amount.
5. Marks order `SUCCESS`, stores receipt number, provider IDs, gateway response, clears `failureReason`, sets `paidAt`.
6. Computes validity: uses course `validUntil` if in the future, otherwise `now + validityDays` (default 365 days).
7. Creates a new `ACTIVE` enrollment (with the server-selected course medium, payment order link, total lecture count), reactivates an existing non-active/expired enrollment, or restores a soft-deleted enrollment row; active enrollments increment course `enrolledCount`.

---

## User/webhook endpoint reference

All paths below are relative to `/api/v1/payment`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/purchase` | User Bearer | Create purchase order; free → enroll, paid → checkout payload (`PENDING`, no enrollment) |
| `POST` | `/verify` | User Bearer | Read-only check of webhook-confirmed order status; never calls gateway or activates |
| `GET` | `/orders/:orderNumber/status` | User Bearer | Get order/receipt/enrollment status for own order |
| `POST` | `/webhook/:provider` | Provider signature only | Receive signed Cashfree/Razorpay webhook; idempotently finalize/fail order and activate enrollment |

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
   - Changing a non-success order to `status: "SUCCESS"` triggers finalization + enrollment activation (other fields supplied in the same request are applied too); `REFUNDED`/`CANCELLED` orders cannot be moved to `SUCCESS` (`409`). Changing to `FAILED`/`CANCELLED` clears `paidAt`.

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
| Free / 100% coupon purchase | `201` |
| Paid purchase created with checkout payload | `202` |
| Read-only `/verify` reports order already `SUCCESS` | `200` |
| Read-only `/verify` reports awaiting webhook confirmation | `202` |
| Read-only `/verify` reports FAILED/REFUNDED/CANCELLED | `402` |
| Manual verification of non-verifiable order status (`CANCELLED`/`REFUNDED`) | `409` |
| Gateway initialization failure | `502` |
| Invalid request field (course/coupon/amount/order mismatch) | `400` or `422` |
| Missing/invalid/expired user or admin token | `401` |
| User not enrolled / missing admin permission | `403` |
| Course/order/provider not found, wrong owner | `404` |
| Duplicate active enrollment / successful order cannot be changed | `409` |
| Webhook body larger than 10,000 bytes | `413` |
| Webhook invalid/missing signature or stale Cashfree timestamp | `401` |
| Webhook malformed JSON | `400` |
| Webhook unsupported provider | `404` |
| Webhook authenticated but ignored/unmatched | `200` with `handled: false` |

Key ownership and safety rules:
- `purchase`, `verify` and `orders/:orderNumber/status` operate only on the authenticated user's own orders.
- Prices, discounts, coupons and final amount are always computed server-side from database state.
- Paid enrollment is activated only by a signed, matching provider webhook (or explicit admin action); client `/verify`, status polling, and legacy `paymentVerification` fields cannot activate it.
- Webhooks verify timing-safe raw-body signatures, provider/order/course/user/amount/currency match, and Cashfree timestamp freshness; duplicate/out-of-order events are handled idempotently without regressing `SUCCESS`.
