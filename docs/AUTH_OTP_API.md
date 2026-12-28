# Auth API (Email OTP based)

All endpoints are prefixed with `/api/v1/auth`. OTPs are 6 digits, hashed in Redis, valid for
`MFX_OTP_EXPIRY` seconds (default 600s / 10 min), single-use, with 3 verification attempts and a
60-second resend cooldown.

Only one session can be active per user. Logging in on a new device invalidates the previous
device's access and refresh tokens immediately (`401`).

## Signup

`POST /signup/email`

```json
{ "email": "user@example.com", "password": "Password@123", "consent": true, "referralCode": "REFCODE1234" }
```

Response: `data: { otpRequired: true, email, expiresIn }`. A verification OTP is emailed.
No session tokens are issued yet.

`referralCode` is optional and case-insensitive (trimmed + uppercased). It must belong to an
existing active user; otherwise signup returns `{ success: false, code: 500, msg: "Invalid referral code" }`
without creating the account. A valid code records the new signup in the referrer's referral
history, visible via `GET /api/v1/user/referrals` (Bearer user access token). Each referred user
can be referred only once (unique on `user_referrals.referred_user_id`; historical referral rows
do not duplicate the referral code). Profile `GET /api/v1/user/profile/me` also returns the
user's own `referralCode`.

## Verify email (signup)

`POST /verify/email`

```json
{ "email": "user@example.com", "otp": "123456" }
```

Response: `data.cookies { accessToken, refreshToken, csrfToken, sessionId }`.
This is a full login session — the user is verified and logged in at this point; do not call
`/login/email` again for a new session.

## Login

`POST /login/email`

```json
{ "email": "user@example.com", "password": "Password@123" }
```

For a verified account, password login returns `data.cookies { accessToken, refreshToken,
csrfToken, sessionId }` directly (`otpRequired: false`). No login OTP email is sent, so the
signup → verify email → login journey needs only the single signup OTP.

For an unverified account, response is `data: { otpRequired: true, email, expiresIn }` and one
login OTP is emailed; complete it with `/verify/email`.

## Forgot password

`POST /reset`

```json
{ "email": "user@example.com" }
```

Checks that an active account exists for the email before sending a password reset OTP. If no
account exists, returns `{ success: false, code: 500, msg: "No account found with this email" }`
and no OTP is sent. If the account exists, sends the OTP and returns
`{ success: true, code: 200, msg: "Password reset OTP sent successfully to your email" }`.

## Reset password

`POST /verify/reset`

```json
{
  "email": "user@example.com",
  "otp": "123456",
  "newPassword": "NewPassword@123",
  "confirmPassword": "NewPassword@123"
}
```

## Resend OTP

`POST /resend`

```json
{ "type": "EmailVerification", "email": "user@example.com" }
```

Supported `type` values: `EmailVerification`, `Login`, `PasswordReset`.

## Logout

`POST /logout` — requires `Authorization: Bearer <accessToken>`.

Clears the active session and returns `{ success: true, code: 200, msg: "Logged out successfully" }`.
After logout, the access and refresh tokens for that session stop working.
