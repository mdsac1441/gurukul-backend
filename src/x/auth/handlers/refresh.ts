
import { Elysia } from "elysia";
import { and, eq, isNull } from "drizzle-orm";
import { refreshMiddleware } from "../../../middlewares/refreshMiddleware";
import { generateAccessToken } from "../../../middlewares/helpers";
import { auths, DBClient } from "../../../databases/postgres/schema";

export const xRefresh = new Elysia()
    .use(refreshMiddleware)
    .post("/refresh", async ({ user, sessionId, set }) => {

        const [auth] = await DBClient.select({
            role: auths.role,
        })
            .from(auths)
            .where(and(eq(auths.id, user), isNull(auths.deletedAt)))
            .limit(1);

        if (!auth) {
            set.status = 401;
            return {
                success: false,
                code: 401,
                msg: "Account no longer exists",
            };
        }

        const data = {
            id: user,
            role: auth.role,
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