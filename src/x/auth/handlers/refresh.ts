
import { Elysia } from "elysia";
import { refreshMiddleware } from "../../../middlewares/refreshMiddleware";
import { generateAccessToken } from "../../../middlewares/helpers";

export const xRefresh = new Elysia()
    .use(refreshMiddleware)
    .post("/refresh", async ({ user, sessionId }) => {

        const data = {
            id: user,
            // role: auth.roleId, /// will add later
        }

        const accessToken = await generateAccessToken(data, sessionId)

        return {
            success: true,
            msg: "Tokens refreshed successfully",
            data: {
                accessToken,
            },
        };
    });