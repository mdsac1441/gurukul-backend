import { eq } from "drizzle-orm";
import { auths, DBClient, users } from "../../../databases/postgres/schema";
import { sendEmailOTP } from "../helpers";



export const resetService = async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase();

    const [data] = await DBClient
        .select()
        .from(auths)
        .leftJoin(users, eq(users.authId, auths.id))
        .where(eq(auths.email, normalizedEmail))
        .limit(1)

    const responseMessage = "If an account exists with this email, a password reset OTP has been sent.";

    if (!data || !data.users) {
        return {
            message: responseMessage,
        };
    }

    await sendEmailOTP({
        authId: data.auths.id,
        email: data.auths.email,
        purpose: "PASSWORD_RESET",
        nickName: data.users.nickName,
        createdAt: data.users.createdAt,
    });

    return {
        message: responseMessage,
    };
}
