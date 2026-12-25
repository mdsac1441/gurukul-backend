import { Elysia, t } from "elysia"
import { responseSchema } from "../../../shared/types"

const verifyWithResetSchemaRequest = t.Object({
    email: t.String({
        format: 'email'
    }),
    otp: t.String({
        pattern: '^[0-9]{6}$',
        description: '6-digit OTP sent to your email',
    }),
    newPassword: t.String(),
    confirmPassword: t.String(),
})

const verifyWithResetSchemaResponse = t.Unknown()

export type VerifyWithReset = typeof verifyWithResetSchemaRequest.static


export const verifyWithResetModelType = new Elysia()
    .model({
        "auth.verify.reset.body": verifyWithResetSchemaRequest,
        "auth.verify.reset.response": responseSchema(verifyWithResetSchemaResponse),
    })
