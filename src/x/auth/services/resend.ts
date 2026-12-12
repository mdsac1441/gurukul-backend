
import { eq } from "drizzle-orm";
import { auths, DBClient, users } from "../../../databases/postgres/schema";
import { emailQueueWithRedis } from "../../../databases/redis";
import type { ResendEmail } from "../types/resend";


export const resendService = async (body: ResendEmail) => {
    switch (body.type) {

        case "EmailVerification": {
            const [data] = await DBClient
                .select()
                .from(auths)
                .leftJoin(users, eq(users.authId, auths.id))
                .where(eq(auths.email, body.email))
                .limit(1);

            if (!data || !data.users) {
                throw new Error("No User found");
            }

            // Check whether email is already verified.
            // Generate and persist a new EMAIL_VERIFICATION OTP here.
            // Invalidate the previous OTP of the same purpose.

            // const otp = await generateAndStoreOtp(
            //     data.auths.id,
            //     "EMAIL_VERIFICATION"
            // );

            // await emailQueueWithRedis.add({
            //     emailData: {
            //         TO: data.auths.email,
            //         NICK_NAME: data.users.nickName,
            //         TOKEN: otp,
            //     },
            //     emailType: "EmailVerification",
            // });

            return {
                message: "Verification email sent successfully",
            };
        }

        case "PasswordReset": {
            const [data] = await DBClient
                .select()
                .from(auths)
                .leftJoin(users, eq(users.authId, auths.id))
                .where(eq(auths.email, body.email))
                .limit(1);

            if (!data || !data.users) {
                return {
                    message: "If the account exists, reset instructions will be sent",
                };
            }

            // Generate and persist PASSWORD_RESET OTP here.
            // Invalidate previous PASSWORD_RESET OTP.

            // const otp = await generateAndStoreOtp(
            //     data.auths.id,
            //     "PASSWORD_RESET"
            // );

            // await emailQueueWithRedis.add({
            //     emailData: {
            //         TO: data.auths.email,
            //         NICK_NAME: data.users.nickName,
            //         TOKEN: otp,
            //     },
            //     emailType: "PasswordReset",
            // });

            return {
                message: "If the account exists, reset instructions will be sent",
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
