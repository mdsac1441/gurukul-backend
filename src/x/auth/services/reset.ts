import { and, eq, isNull } from "drizzle-orm";
import { auths, DBClient, users } from "../../../databases/postgres/schema";
import { sendEmailOTP } from "../helpers";



export const resetService = async (email: string) => {
    const normalizedEmail = email.trim().toLowerCase();

    const [data] = await DBClient
        .select()
        .from(auths)
        .innerJoin(users, eq(users.authId, auths.id))
        .where(
            and(
                eq(auths.email, normalizedEmail),
                isNull(auths.deletedAt),
                isNull(users.deletedAt)
            )
        )
        .limit(1);

    if (!data) {
        throw new Error("No account found with this email");
    }

    await sendEmailOTP({
        authId: data.auths.id,
        email: data.auths.email,
        purpose: "PASSWORD_RESET",
        nickName: data.users.nickName,
        createdAt: data.users.createdAt,
    });

    return {
        message: "Password reset OTP sent successfully to your email",
    };
}
