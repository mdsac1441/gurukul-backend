# Payment API

Course purchases use a provider-agnostic, **webhook-driven** payment flow. Cashfree and Razorpay are both supported and selected dynamically from environment configuration.

**Paid enrollment activation is webhook-only.** `POST /purchase` never activates a paid enrollment from client input, and `POST /verify` is a read-only status check that never calls the gateway or mutates an order. Enrollment becomes `ACTIVE` only after a validly signed, matching provider webhook is processed idempotently.

## Environment configuration

```dotenv
PAYMENT_PROVIDER=auto

# Cashfree
CASHFREE_CLIENT_ID=
CASHFREE_CLIENT_SECRET=
# Optional override only; leave empty because Cashfree signs webhooks with
# CASHFREE_CLIENT_SECRET by default.
CASHFREE_WEBHOOK_SECRET=
# Reject Cashfree webhooks whose signed timestamp is older/newer than this
# many seconds (replay protection; default 300 = 5 minutes).
CASHFREE_WEBHOOK_TOLERANCE_SECONDS=300
CASHFREE_ENV=sandbox          # sandbox | production
CASHFREE_API_VERSION=2023-08-01
# Hosted checkout redirect-back page (recommended; HTTPS required in production).
# {order_id} is replaced with the order number; if omitted, order_id is appended.
CASHFREE_RETURN_URL=https://<frontend-domain>/payment/result?order_id={order_id}

# Razorpay
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
# Required: the secret configured for the webhook in Razorpay Dashboard -> Webhooks.
RAZORPAY_WEBHOOK_SECRET=
# Optional; defaults to https://api.razorpay.com/v1
# RAZORPAY_API_BASE=
```

Provider selection:

- `PAYMENT_PROVIDER` accepts `auto` (or empty), `cashfree`, or `razorpay`.
- An explicit provider is used when its credentials are configured.
- Otherwise the provider with configured credentials is selected automatically (useful when switching providers by changing keys).
- If both providers are configured and `PAYMENT_PROVIDER=auto`, Cashfree is preferred; set `PAYMENT_PROVIDER=razorpay` to use Razorpay.
- No credentials configured leaves orders `PENDING` without checkout initialization (`provider: "unconfigured"`).

Webhook credentials fail closed:

- Cashfree signatures require `CASHFREE_CLIENT_SECRET` (or `CASHFREE_WEBHOOK_SECRET` if explicitly set to a different signing secret). Missing credentials → all Cashfree webhook signatures fail with `401`.
- Razorpay signatures require `RAZORPAY_WEBHOOK_SECRET`, which must match the secret shown in Razorpay Dashboard → Webhooks. Missing secret → provider is treated as unconfigured (no new Razorpay checkout orders) and webhook signatures would fail with `401`.

## Dashboard webhook URLs

Webhooks are server-to-server `POST` requests with **no user Bearer token**. Configure these public HTTPS URLs in the respective provider dashboard:

| Provider | Webhook URL | Required headers |
| --- | --- | --- |
| Cashfree | `https://<public-domain>/api/v1/payment/webhook/cashfree` | `x-webhook-signature`, `x-webhook-timestamp` |
| Razorpay | `https://<public-domain>/api/v1/payment/webhook/razorpay` | `x-razorpay-signature` |

`localhost` cannot receive provider webhooks. For local testing, expose the backend with a public HTTPS tunnel/reverse proxy and use that URL in the dashboard. The provider is fixed by the URL path and must match the provider stored on the order.

## Endpoints

All endpoints are mounted under `/api/v1/payment`.

### `POST /purchase` (Bearer auth required)

Body:

```json
{
  "courseId": "uuid",
  "paymentMethod": "upi_gpay",
  "couponCode": "optional"
}
```

- Body accepts only `courseId`, `paymentMethod` and optional `couponCode`. `medium` and `expectedTotalAmount` are not required or read; the server automatically selects the course's default medium (course `language` if available in `mediums`, otherwise the first medium, fallback `Hinglish`).
- Prices, coupons, and discounts are always computed server-side. `couponCode` is ignored on free courses (no coupon lookup/consumption).
- Free courses / 100% discounts enroll immediately (`201`, `provider: "free_checkout"`).
- Paid courses initialize an order with the active gateway and return `202` with `gatewayCheckout` and `order.status = "PENDING"`. They do **not** activate enrollment.
- Gateway initialization failure marks the local order `FAILED` and returns `502`.
- Legacy `paymentVerification` input is no longer supported/needed; client-submitted payment proof is ignored and cannot activate a paid course.

Cashfree `gatewayCheckout` (hosted checkout — frontend redirects the browser to `checkoutUrl`, no SDK required):

```json
{
  "provider": "cashfree",
  "orderId": "ORD-...",
  "providerOrderId": "ORD-...",
  "orderNumber": "ORD-...",
  "cfOrderId": 123456,
  "paymentSessionId": "session_...",
  "checkoutUrl": "https://payments-test.cashfree.com/order/#session_...",
  "returnUrl": "https://<frontend-domain>/payment/result?order_id=ORD-...",
  "amount": 100,
  "amountPaise": 10000,
  "currency": "INR",
  "preferredMethod": "upi_gpay",
  "orderStatus": "ACTIVE"
}
```

- `checkoutUrl` is `https://payments-test.cashfree.com/order/#<paymentSessionId>` when `CASHFREE_ENV=sandbox`, and `https://payments.cashfree.com/order/#<paymentSessionId>` when `CASHFREE_ENV=production`.
- `returnUrl` comes from `CASHFREE_RETURN_URL` (configured on the backend, never client-supplied). If the configured value has `{order_id}`, it is replaced with the order number; otherwise `order_id` is appended as a query parameter. Configure it to the frontend payment-result page, e.g. `https://app.example.com/payment/result?order_id={order_id}` (HTTPS required when `NODE_ENV=production`).
- After payment, Cashfree redirects the browser to `returnUrl`. Do not activate enrollment or trust success from that redirect; the frontend only stores `orderNumber` from the URL/state and polls `GET /api/v1/payment/orders/:orderNumber/status` until webhook-confirmed `SUCCESS`.

Razorpay `gatewayCheckout`:

```json
{
  "provider": "razorpay",
  "orderId": "order_...",
  "providerOrderId": "order_...",
  "razorpayOrderId": "order_...",
  "razorpayKeyId": "rzp_test_...",
  "key": "rzp_test_...",
  "orderNumber": "ORD-...",
  "amount": 100,
  "amountPaise": 10000,
  "currency": "INR",
  "preferredMethod": "upi_gpay",
  "orderStatus": "created",
  "notes": {
    "order_number": "ORD-...",
    "course_id": "uuid",
    "user_id": "uuid",
    "payment_method": "upi_gpay"
  },
  "prefill": {
    "name": "Student",
    "email": "student@example.com",
    "contact": "9876543210"
  }
}
```

For Razorpay Checkout, initialize with `key` and `order_id = razorpayOrderId` (or `providerOrderId`). The `providerOrderId` stored on the payment order is the Razorpay order id (`order_...`); for Cashfree it is the merchant order number (`ORD-...`).

### `POST /coupons/validate` (Bearer auth required)

Checks a coupon before checkout without creating an order or incrementing coupon usage.

Body:

```json
{
  "courseId": "uuid",
  "couponCode": "CLASS6SAVE10"
}
```

The endpoint uses the same coupon validation and pricing rules as `POST /purchase`:

- Coupon must exist (non-deleted), be active, apply to the selected course (global or same `courseId`), be within `startsAt`/`expiresAt`, and have remaining uses (`usedCount < maxUses`).
- Course price (after course discount) must meet `minOrderAmount`.
- Course must be `PUBLISHED`; free courses return `400 "Coupons are not applicable to free courses"`.
- Coupon codes are trimmed and matched case-insensitively.

Success (`200`):

```json
{
  "success": true,
  "code": 200,
  "msg": "Coupon is valid",
  "data": {
    "valid": true,
    "courseId": "uuid",
    "couponCode": "CLASS6SAVE10",
    "description": "Get 10% discount on Class 6 Complete Learning Program.",
    "discountType": "PERCENTAGE",
    "discountValue": 10,
    "maxDiscount": 300,
    "minOrderAmount": 999,
    "startsAt": "2026-12-28T00:00:00.000Z",
    "expiresAt": "2027-12-28T23:59:59.000Z",
    "pricing": {
      "originalAmount": 2999,
      "courseDiscountAmount": 1500,
      "couponDiscountAmount": 149.9,
      "finalAmount": 1349.1,
      "currency": "INR"
    }
  }
}
```

Invalid cases return `400` with `success: false` and one of:

- `Invalid or inactive coupon code` (missing, deleted or inactive)
- `This coupon has expired`
- `This coupon is not active yet`
- `This coupon is not valid for the selected course`
- `This coupon has reached its usage limit`
- `Minimum order amount of INR <amount> required for this coupon`
- `Invalid coupon configuration`
- `Coupons are not applicable to free courses`

Missing/invalid user auth returns `401`; malformed body returns `422`.

### `POST /verify` (Bearer auth required) — read-only status check

Body:

```json
{
  "orderNumber": "ORD-...",
  "providerOrderId": "order_... / ORD-..."
}
```

- Looks up the authenticated user's order (`404` if missing/not owned).
- If the order already stores a `providerOrderId` and the request sends a different one, returns `400`.
- **Never calls Cashfree/Razorpay and never modifies the order or enrollment.** Legacy fields `providerPaymentId` / `providerSignature` are accepted for backward compatibility only and are ignored.
- Responses:
  - `200`: order is already `SUCCESS` via signed webhook; includes `order`, `receipt`, `enrollment`.
  - `202`: order is still awaiting webhook confirmation (`order.status` is not `SUCCESS`); `receipt` and `enrollment` are `null`.
  - `402`: order is `FAILED`/`REFUNDED`/`CANCELLED`; returns the stored failure reason.

### `GET /orders/:orderNumber/status` (Bearer auth required)

Returns the authenticated user's `{ order, receipt, enrollment }`. `receipt` and `enrollment` are non-null only when `order.status === "SUCCESS"`. Use this to poll while waiting for the webhook.

### `POST /webhook/:provider`

Public webhook endpoint for `cashfree` and `razorpay`.

- **Raw body required:** route reads raw bytes (`parse: "none"`) with a 10,000-byte cap (`413` if exceeded); the exact raw body is used for HMAC verification.
- **Cashfree** — `POST /api/v1/payment/webhook/cashfree`
  - Required headers: `x-webhook-signature`, `x-webhook-timestamp`.
  - Signature: `Base64(HMAC-SHA256(timestamp + rawBody, cashfreeSecret))`, compared timing-safely (`cashfreeSecret = CASHFREE_WEBHOOK_SECRET || CASHFREE_CLIENT_SECRET`).
  - `x-webhook-timestamp` is parsed as Unix seconds or milliseconds and must be within ±`CASHFREE_WEBHOOK_TOLERANCE_SECONDS` (default 300s); missing/unparseable/stale/future timestamps fail with `401`.
  - Handles `PAYMENT_SUCCESS_WEBHOOK`/`PAYMENT_SUCCESS` and `PAYMENT_FAILED_WEBHOOK`/`PAYMENT_FAILED`/`PAYMENT_USER_DROPPED_WEBHOOK`/`PAYMENT_USER_DROPPED`.
  - Success requires matching order/payment IDs, `payment_status = SUCCESS`, `is_captured !== false`, valid `cf_payment_id`, and identical amount/currency on order and payment.
- **Razorpay** — `POST /api/v1/payment/webhook/razorpay`
  - Required header: `x-razorpay-signature`.
  - Signature: `Hex(HMAC-SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET))`, compared timing-safely.
  - Handles `payment.captured`/`order.paid` (captured payments) and `payment.failed`.
  - Success requires non-empty payment ID, `payment.status = captured`, `captured !== false`, matching order/payment order IDs, and consistent order/payment amount and currency when the order entity is present.
- **Matching before any mutation:**
  - Finds the local order by `providerOrderId`; rejects unknown order or `order.provider !== :provider`.
  - If payload includes `order_number`/`receipt`, `course_id`, or `user_id` references, they must exactly match the local order.
  - Event amount (converted to paise) and currency must exactly equal the local order's `finalAmountPaise` and `currency`; otherwise event is ignored (`handled: false`).
  - Success events require a provider payment ID.
- **Idempotent finalization:**
  - Success → single DB transaction with row lock; if order is already `SUCCESS`, returns existing order/enrollment (`alreadyProcessed: true`) without duplicating enrollment, receipt, or coupon usage. Refuses to finalize `REFUNDED`/`CANCELLED` (`409`, webhook returns `handled: false`). Webhook finalization re-checks provider, provider order ID, amount and currency under the lock; concurrent admin/status changes → `handled: false`. Coupon usage is incremented only when `couponDiscountPaise > 0` and the coupon is still usable; paid orders still finalize at the captured amount (warning logged) while zero-amount orders fail closed.
  - Failure → marks order `FAILED` only while status is not `SUCCESS` (and not `REFUNDED`/`CANCELLED`); a late failure webhook never regresses a successful order.
  - Concurrent duplicate/late events are settled by conditional updates and the finalize row lock; webhook responses may be retried safely.
- **Responses:** invalid/missing signature or stale Cashfree timestamp → `401`; unsupported provider → `404`; malformed JSON → `400`; oversized body → `413`. Authenticated events return `200` with either `data: { handled: true, status: "SUCCESS" | "FAILED", orderNumber, alreadyProcessed? }` or `data: { handled: false, reason }` so ignored/mismatched events are acknowledged without retries.

## Operational and business safeguards

- **Edge rate limiting/WAF:** the app does not rate-limit `POST /purchase`, `/verify`, or public webhook endpoints; put them behind CDN/reverse-proxy rate limits and WAF rules in production.
- **Coupon `maxUses` semantics:** coupon validity and `usedCount < maxUses` are checked at purchase time, while `usedCount` increments atomically during finalization (immediately for zero-amount orders, on signed webhook/manual finalization for paid orders). Multiple concurrent or abandoned `PENDING` discounted orders can therefore pass the check before `usedCount` reaches the cap, so a paid coupon can be redeemed slightly above `maxUses`. Paid orders still finalize at the captured amount (warning logged) instead of stranding payment. If hard quota enforcement is required, add coupon reservations/expiry or manually disable the coupon once the cap is reached.
- **Refunds/chargebacks:** marking an order `REFUNDED`/`CANCELLED` only blocks finalization and changes order status; it does not automatically expire or cancel an already `ACTIVE` enrollment. Revoke access through `PATCH`/`DELETE /api/v1/admin/enrollments/:enrollmentId` per your refund policy.
- **Provider order ID uniqueness:** duplicate `providerOrderId` values are rejected by admin create/update/verify checks, and webhook lookups fail closed (`handled: false`) if duplicate rows are found in legacy data. The database index is non-unique; add a unique partial index if you want a database-level guarantee.
- **Cashfree return URL:** `CASHFREE_RETURN_URL` is server-configured and never accepted from clients; in production it must be HTTPS, credential-free, and at most 250 characters, otherwise Cashfree checkout initialization returns a failed order (`502`) with a configuration error.
