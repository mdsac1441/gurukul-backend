# Payment API

Course purchases use a provider-agnostic payment flow. Cashfree and Razorpay are both supported and selected dynamically from environment configuration.

## Environment configuration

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
# Optional; defaults to https://api.razorpay.com/v1
# RAZORPAY_API_BASE=
```

Provider selection:

- `PAYMENT_PROVIDER` accepts `auto` (or empty), `cashfree`, or `razorpay`.
- An explicit provider is used when its credentials are configured.
- Otherwise the provider with configured credentials is selected automatically (useful when switching providers by changing keys).
- If both providers are configured and `PAYMENT_PROVIDER=auto`, Cashfree is preferred; set `PAYMENT_PROVIDER=razorpay` to use Razorpay.
- No credentials configured leaves orders `PENDING` without checkout initialization.

## Endpoints

All endpoints are mounted under `/api/v1/payment`.

### `POST /purchase` (Bearer auth required)

Body:

```json
{
  "courseId": "uuid",
  "paymentMethod": "upi_gpay",
  "medium": "English",
  "couponCode": "optional",
  "expectedTotalAmount": 499,
  "paymentVerification": {
    "providerOrderId": "optional gateway order id",
    "providerPaymentId": "optional gateway payment id",
    "providerSignature": "optional gateway checkout signature"
  }
}
```

- Prices, coupons, and discounts are always computed server-side.
- Free courses / 100% discounts enroll immediately (`201`).
- Paid courses initialize an order with the active gateway and return `202` with `gatewayCheckout`.
- If `paymentVerification` is included, the provider is verified inline:
  - `201`: payment verified and enrollment activated
  - `202`: pending verification
  - `402`: payment failed
  - `502`: gateway order initialization failed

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

For Razorpay Checkout, initialize with `key` and `order_id = razorpayOrderId` (or `providerOrderId`). `providerOrderId` stored on the payment order is the Razorpay order id (`order_...`); for Cashfree it is the merchant order number (`ORD-...`).

### `POST /verify` (Bearer auth required)

Body:

```json
{
  "orderNumber": "ORD-...",
  "providerOrderId": "order_... / ORD-...",
  "providerPaymentId": "pay_... / cf_payment_id",
  "providerSignature": "razorpay_signature / optional for Cashfree"
}
```

- Looks up the authenticated user's order and resolves the gateway from the order's provider.
- Cashfree: verifies the order and its payments through the Cashfree API, checking ownership, amount, currency, captured status, and payment id when provided.
- Razorpay:
  - When `providerPaymentId` and `providerSignature` are provided, verifies the checkout signature `HMAC_SHA256(providerOrderId + "|" + providerPaymentId, keySecret)`.
  - Fetches the Razorpay order and payment(s) and validates `receipt`/`notes.order_number`, `notes.course_id`, `notes.user_id`, amount (paise), currency, and `captured` status.
- Responses:
  - `200`: payment verified, enrollment activated (or already verified)
  - `202`: payment pending/authorized but not captured
  - `402`: payment failed / signature or amount mismatch

### `GET /orders/:orderNumber/status` (Bearer auth required)

Returns the authenticated user's order receipt and active enrollment (if successful).

### `POST /webhook/:provider`

Public webhook endpoint for `cashfree` and `razorpay`:

- `POST /api/v1/payment/webhook/cashfree`
  - Requires `x-webhook-signature` and `x-webhook-timestamp`.
  - Signature: `Base64(HMAC_SHA256(timestamp + rawBody, webhookSecret))`.
  - Handles `PAYMENT_SUCCESS_WEBHOOK`/`PAYMENT_SUCCESS` and `PAYMENT_FAILED_WEBHOOK`/`PAYMENT_FAILED`/`PAYMENT_USER_DROPPED*`.
- `POST /api/v1/payment/webhook/razorpay`
  - Requires `x-razorpay-signature`.
  - Signature: `Hex(HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET))`.
  - Handles `payment.captured`/`order.paid` (captured payments) and `payment.failed`.

The handler verifies the raw-body signature, matches the provider order id to the local order, validates provider, amount, currency, and order/course/user references, then finalizes enrollment on success or marks the order failed. Invalid or mismatched events return `200` with `data.handled = false` and a reason; invalid signatures return `401`.
