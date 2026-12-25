import Elysia from "elysia";
import { authMiddleware } from "../../../middlewares/authMiddleware";
import { logoutService } from "../services/logout";

export const xLogout = new Elysia()
    .use(authMiddleware)
    .post('/logout', async ({ set, user, sessionId }) => {
        try {
            const data = await logoutService(user as string, sessionId);
            set.status = 200;
            return {
                success: true,
                code: 200,
                msg: data.message,
            };
        } catch (error) {
            return {
                success: false,
                code: 500,
                msg: error instanceof Error ? error.message : "Logout Failed",
            };
        }
    });
