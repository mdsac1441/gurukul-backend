
import { Elysia, t } from "elysia";
import { responseSchema } from "../../shared/types";

const resendSchemaRequest = t.Union([
    /// Email verification OTP
    t.Object({
        type: t.Literal("EmailVerification"),
        email: t.String({
            format: "email",
        }),
    }),

    /// Login OTP
    t.Object({
        type: t.Literal("Login"),
        email: t.String({
            format: "email",
        }),
    }),

    /// Password reset OTP
    t.Object({
        type: t.Literal("PasswordReset"),
        email: t.String({
            format: "email",
        }),
    }),

    /// Phone verification OTP
    t.Object({
        type: t.Literal("PhoneVerification"),
        phone: t.String({
            pattern: "^\\+[1-9]\\d{1,14}$",
            description: "International phone number with country code",
        }),
    }),
]);

const resendEmailSchemaResponse = t.Unknown();

export type ResendEmail = typeof resendSchemaRequest.static;

export const resendModelType = new Elysia()
    .model({
        "auth.resend.body": resendSchemaRequest,
        "auth.resend.response": responseSchema(
            resendEmailSchemaResponse
        ),
    });
