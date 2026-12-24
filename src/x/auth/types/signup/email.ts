import { Elysia, t } from "elysia"
import { responseSchema } from "../../../shared/types"

const signupWithEmailSchemaRequest = t.Object({
    email: t.String({
        format: 'email'
    }),
    password: t.String(),
    consent: t.Boolean(),
    referralCode: t.Optional(
        t.String({
            maxLength: 11,
            description:
                "Referral code of the user who invited this user (case-insensitive).",
        })
    ),
})

const signupWithEmailSchemaResponse = t.Object({
    otpRequired: t.Boolean(),
    email: t.String(),
    expiresIn: t.Optional(t.Number()),
})

export type SignupWithEmail = typeof signupWithEmailSchemaRequest.static


export const signupWithEmailModelType = new Elysia()
    .model({
        "auth.signup.email.body": signupWithEmailSchemaRequest,
        "auth.signup.email.response": responseSchema(signupWithEmailSchemaResponse),
    })
