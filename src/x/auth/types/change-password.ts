import { Elysia, t } from "elysia"
import { responseSchema } from "../../shared/types"

const changePasswordSchemaRequest = t.Object({
    oldPassword: t.String(),
    newPassword: t.String(),
    confirmPassword: t.String(),
})

const changePasswordSchemaResponse = t.Unknown()

export type ChangePassword = typeof changePasswordSchemaRequest.static


export const changePasswordModelType = new Elysia()
    .model({
        "auth.change.password.body": changePasswordSchemaRequest,
        "auth.change.password.response": responseSchema(changePasswordSchemaResponse),
    })
