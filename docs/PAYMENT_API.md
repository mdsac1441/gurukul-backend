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
- Prices, coupons, and discounts are always computed server-side.
- Free courses / 100% discounts enroll immediately (`201`, `provider: "free_checkout"`).
- Paid courses initialize an order with the active gateway and return `202` with `gatewayCheckout` and `order.status = "PENDING"`. They do **not** activate enrollment.
- Gateway initialization failure marks the local order `FAILED` and returns `502`.
- Legacy `paymentVerification` input is no longer supported/needed; client-submitted payment proof is ignored and cannot activate a paid course.

Cashfree `gatewayCheckout`:

```json
{
  "provider": "cashfree",
  "orderId": "ORD-...",
  "providerOrderId": "ORD-...",
  "orderNumber": "ORD-...",
  "cfOrderId": 123456,
  "paymentSessionId": "session_...",
  "amount": 100,
  "amountPaise": 10000,
  "currency": "INR",
  "preferredMethod": "upi_gpay",
  "orderStatus": "ACTIVE"
}
```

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
  - Success → single DB transaction with row lock; if order is already `SUCCESS`, returns existing order/enrollment (`alreadyProcessed: true`) without duplicating enrollment, receipt, or coupon usage. Refuses to finalize `REFUNDED`/`CANCELLED`.
  - Failure → marks order `FAILED` only while status is not `SUCCESS` (and not `REFUNDED`/`CANCELLED`); a late failure webhook never regresses a successful order.
  - Concurrent duplicate/late events are settled by conditional updates and the finalize row lock; webhook responses may be retried safely.
- **Responses:** invalid/missing signature or stale Cashfree timestamp → `401`; unsupported provider → `404`; malformed JSON → `400`; oversized body → `413`. Authenticated events return `200` with either `data: { handled: true, status: "SUCCESS" | "FAILED", orderNumber, alreadyProcessed? }` or `data: { handled: false, reason }` so ignored/mismatched events are acknowledged without retries.
