export type OTP_PURPOSE =
    | "EMAIL_VERIFICATION"
    | "LOGIN"
    | "PASSWORD_RESET"
    | "PHONE_VERIFICATION";

export type OTP_CHANNEL = "EMAIL" | "SMS";

export const OTP_CONFIG = {
    LENGTH: 6,
    EXPIRY: 600,          // 10 minutes
    MAX_ATTEMPTS: 3,
    LOCK_DURATION: 300,   // 5 minutes
    RESEND_COOLDOWN: 60,  // 1 minute
    ATTEMPT_WINDOW: 3600, // 1 hour
    IP_MAX_ATTEMPTS: 50,
    IP_WINDOW: 300,       // 5 minutes
} as const;
