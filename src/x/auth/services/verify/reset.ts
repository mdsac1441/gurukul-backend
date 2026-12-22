import { auths, DBClient } from "../../../../databases/postgres/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "../../../../libs";
import { invalidateOTP, verifyOTP } from "../../../../libs/otp";



export const verifyWithResetService = async ({
    email,
    otp,
    newPassword,
    ip,
}: {
    email: string;
    otp: string;
    newPassword: string;
    ip?: string;
}) => {
    const normalizedEmail = email.trim().toLowerCase();

    const [auth] = await DBClient
        .select()
        .from(auths)
        .where(eq(auths.email, normalizedEmail))
        .limit(1);

    if (!auth) {
        throw new Error("Invalid or expired OTP");
    }

    const isValid = await verifyOTP(auth.id, otp, "PASSWORD_RESET", "EMAIL", ip);
    if (!isValid) {
        throw new Error("Invalid or expired OTP");
    }

    const hashedPassword = await hashPassword(newPassword);

    const [updatedAuth] = await DBClient.update(auths)
        .set({ password: hashedPassword, passwordChangedAt: new Date() })
        .where(eq(auths.id, auth.id))
        .returning({ id: auths.id });

    if (!updatedAuth) {
        throw new Error("User not found or password update failed");
    }

    await Promise.all([
        invalidateOTP(auth.id, "LOGIN").catch(() => undefined),
        invalidateOTP(auth.id, "EMAIL_VERIFICATION").catch(() => undefined),
    ]);

    return {
        message: "Password reset successfully! Please login with your new password"
    };
}
