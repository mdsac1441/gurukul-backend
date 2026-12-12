
import { Elysia } from "elysia";
import { refreshMiddleware } from "../../../middlewares/refreshMiddleware";
import { accessToken, generateTokens, refreshToken } from "../../../middlewares/helpers";

export const xRefresh = new Elysia()
    .use(refreshMiddleware)
    .post("/refresh", async ({ user }) => {

        const data = {
            id: user,
            // role: auth.roleId, /// will add later
        }

        const { accessToken } = await generateTokens(data)

        return {
            success: true,
            msg: "Tokens refreshed successfully",
            data: {
                accessToken: await accessToken
            },
        };
    });
