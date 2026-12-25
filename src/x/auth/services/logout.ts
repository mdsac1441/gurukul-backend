import { clearActiveSession } from "../../../middlewares/helpers/sessionStore";

export const logoutService = async (authId: string, sessionId?: string) => {
    await clearActiveSession(authId, sessionId);
    return {
        message: "Logged out successfully",
    };
};
