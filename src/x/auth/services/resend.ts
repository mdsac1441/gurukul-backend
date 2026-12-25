import { eq } from "drizzle-orm";
import { auths, DBClient, users } from "../../../databases/postgres/schema";
import { sendEmailOTP } from "../helpers";
import type { ResendEmail } from "../types/resend";


export const resendService = async (body: ResendEmail) => {
    switch (body.type) {

        case "EmailVerification": {
            const [data] = await DBClient
                .select()
                .from(auths)
                .leftJoin(users, eq(users.authId, auths.id))
                .where(eq(auths.email, body.email.trim().toLowerCase()))
                .limit(1);

            if (!data || !data.users) {
                throw new Error("No User found");
            }

            if (data.auths.isEmailVerified) {
                return {
                    message: "Email is already verified",
                };
            }

            const otp = await sendEmailOTP({
                authId: data.auths.id,
                email: data.auths.email,
                purpose: "EMAIL_VERIFICATION",
                nickName: data.users.nickName,
                createdAt: data.users.createdAt,
            });

            return {
                message: "Verification OTP sent successfully",
                expiresIn: otp.expiresIn,
            };
        }

        case "Login": {
            const [data] = await DBClient
                .select()
                .from(auths)
                .leftJoin(users, eq(users.authId, auths.id))
                .where(eq(auths.email, body.email.trim().toLowerCase()))
                .limit(1);

            if (!data || !data.users) {
                throw new Error("No User found");
            }

            const otp = await sendEmailOTP({
                authId: data.auths.id,
                email: data.auths.email,
                purpose: "LOGIN",
                nickName: data.users.nickName,
                createdAt: data.users.createdAt,
            });

            return {
                message: "Login OTP sent successfully",
                expiresIn: otp.expiresIn,
            };
        }

        case "PasswordReset": {
            const responseMessage = "If the account exists, a password reset OTP will be sent";

            const [data] = await DBClient
                .select()
                .from(auths)
                .leftJoin(users, eq(users.authId, auths.id))
                .where(eq(auths.email, body.email.trim().toLowerCase()))
                .limit(1);

            if (!data || !data.users) {
                return {
                    message: responseMessage,
                };
            }

            const otp = await sendEmailOTP({
                authId: data.auths.id,
                email: data.auths.email,
                purpose: "PASSWORD_RESET",
                nickName: data.users.nickName,
                createdAt: data.users.createdAt,
            });

            return {
                message: responseMessage,
                expiresIn: otp.expiresIn,
            };
        }

        case "PhoneVerification": {
            // Fetch user using body.phone.
            // Generate and persist PHONE_VERIFICATION OTP.
            // Send OTP through your SMS provider.

            throw new Error("Phone OTP service is not configured yet");
        }

        default: {
            throw new Error("Invalid resend type");
        }
    }
};
