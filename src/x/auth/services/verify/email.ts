import { returnAuthTokens } from "../../helpers/returnAuthTokens";
import { auths, DBClient } from "../../../../databases/postgres/schema";
import { eq } from "drizzle-orm";
import { invalidateOTP, verifyOTP, hasMatchingOTP } from "../../../../libs/otp";



export const verifyWithEmailService = async ({
    email,
    otp,
    ip,
}: {
    email: string;
    otp: string;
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

    /// A login OTP proves the same thing as a verification OTP (control of
    /// the email), and users often request a login OTP on an unverified
    /// account. Accept either purpose here instead of returning a confusing
    /// "invalid OTP" error for a code that is actually valid.
    const purpose = (await hasMatchingOTP(auth.id, otp, "EMAIL_VERIFICATION"))
        ? "EMAIL_VERIFICATION"
        : (await hasMatchingOTP(auth.id, otp, "LOGIN"))
            ? "LOGIN"
            : "EMAIL_VERIFICATION";

    const isValid = await verifyOTP(auth.id, otp, purpose, "EMAIL", ip);
    if (!isValid) {
        throw new Error("Invalid or expired OTP");
    }

    const [updatedAuth] = await DBClient.update(auths)
        .set({
            isEmailVerified: true,
            emailVerifiedAt: auth.emailVerifiedAt ?? new Date(),
            lastLoginAt: new Date(),
        })
        .where(eq(auths.id, auth.id))
        .returning()

    if (!updatedAuth) {
        throw new Error("User not found or email verification failed");
    }

    await invalidateOTP(auth.id, "LOGIN").catch(() => undefined);

    return returnAuthTokens({
        auth: updatedAuth,
        message: "Email verified and logged in successfully",
    });
}
