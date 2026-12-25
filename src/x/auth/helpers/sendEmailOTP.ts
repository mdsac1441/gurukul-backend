import { emailQueueWithRedis } from "../../../databases/redis";
import {
    createOTP,
    invalidateOTP,
    type OTP_PURPOSE,
} from "../../../libs/otp";
import { profileMeService } from "../../user/services/profle/me";

const EMAIL_TYPE_BY_PURPOSE: Partial<Record<OTP_PURPOSE, string>> = {
    EMAIL_VERIFICATION: "EmailVerification",
    LOGIN: "LoginOTP",
    PASSWORD_RESET: "PasswordReset",
};

type SendEmailOTPInput = {
    authId: string;
    email: string;
    purpose: OTP_PURPOSE;
    ip?: string;
    nickName?: string | null;
    createdAt?: Date | string | null;
};

export const sendEmailOTP = async ({
    authId,
    email,
    purpose,
    ip,
    nickName,
    createdAt,
}: SendEmailOTPInput) => {
    const emailType = EMAIL_TYPE_BY_PURPOSE[purpose];

    if (!emailType) {
        throw new Error(`OTP email is not supported for purpose: ${purpose}`);
    }

    const user = nickName === undefined
        ? await profileMeService(authId)
        : { nickName, createdAt };

    const { otp, expiresIn, expiresInMinutes } = await createOTP(
        authId,
        purpose,
        "EMAIL",
        ip
    );

    try {
        await emailQueueWithRedis.add(
            {
                emailData: {
                    TO: email,
                    NICK_NAME: user?.nickName || "there",
                    CREATED_AT: user?.createdAt
                        ? new Date(user.createdAt).toLocaleDateString()
                        : undefined,
                    TOKEN: otp,
                    OTP_EXPIRY: expiresInMinutes,
                },
                emailType,
            },
            {
                removeOnComplete: true,
                removeOnFail: 50,
                /// Ethereal/real SMTP occasionally times out on the first
                /// connection. Retry quickly so the OTP email is not lost.
                attempts: 3,
                backoff: {
                    type: "fixed",
                    delay: 5000,
                },
            }
        );
    } catch (error) {
        /// Make sure a failed queue push does not block the user from retrying.
        await invalidateOTP(authId, purpose, "EMAIL").catch(() => undefined);
        throw new Error("Unable to send the OTP email. Please try again.");
    }

    return {
        message: "OTP sent successfully to your email",
        expiresIn,
        expiresInMinutes,
    };
};
