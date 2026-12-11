import { auths, DBClient } from "../../../../databases/postgres/schema";
import { eq } from "drizzle-orm";
import { MfaGenerate } from "../../types/mfa";
import { authenticator } from "otplib";
import QRCode from "qrcode";
import { AppName, MFX_2FA_APP_STATUS, MFX_2FA_EMAIL_STATUS, MFX_2FA_SMS_STATUS, MFX_TWILIO_ACCOUNT_SID, MFX_TWILIO_AUTH_TOKEN, MFX_TWILIO_VERIFY_SERVICE_SID } from "../../../shared/constant";
import { profileMeService } from "../../../user/services/profle/me";
import { emailQueueWithRedis } from "../../../../databases/redis";
import { generateOTP } from "../../../../libs";
import { storeOTPWithSecurity } from "../../../../libs/otp";



export const mfaGenerateService = async (payload: MfaGenerate, user: string) => {
    const { type, phone } = payload;

    const data = await profileMeService(user)
    if (!data.auth || !data.id) {
        throw new Error("No User found");
    }
    if (type === "SMS" && MFX_2FA_SMS_STATUS === "true") {

        if (!phone) {
            throw new Error("Phone number is required for SMS")
        }
        try {
            await DBClient.update(auths)
                .set({ phone: phone })
                .where(eq(auths.id, data.auth.id))
        } catch (error) {
            throw error
        }
        const otp = generateOTP()
        await storeOTPWithSecurity(data.id,otp,'SMS')
        if (!process.env.APP_TWILIO_VERIFY_SERVICE_SID) {
            throw new Error("Service SID is not set")
        }
        try {
            const twilio = (await import("twilio")).default;
            const twilioClient = twilio(
                MFX_TWILIO_ACCOUNT_SID,
                MFX_TWILIO_AUTH_TOKEN
            );
            await twilioClient.verify.v2
                .services(MFX_TWILIO_VERIFY_SERVICE_SID)
                .verifications.create({ to: `+${phone}`, channel: "sms" });
        } catch (error) {
            console.log("Error sending SMS OTP", error);
            throw error
        }
        return {
            message: `OTP sent on +${phone}.Please check and verify `
        };
    } else if (
        type === "APP" &&
        MFX_2FA_APP_STATUS === "true"
    ) {
        if (!data.auth.email) {
            throw new Error("Email is required for APP OTP");
        }
        const email = data.auth.email;
        const secret = authenticator.generateSecret()
        const otpAuth = authenticator.keyuri(email, AppName, secret);
        const qrcode = await QRCode.toDataURL(otpAuth);
        return { secret, qrcode };
    } else if (
        type === "EMAIL" &&
        MFX_2FA_EMAIL_STATUS === "true"
    ) {
        const email = data.auth.email;
        const otp = generateOTP()
        await storeOTPWithSecurity(data.id,otp,'EMAIL')
        try {
            await emailQueueWithRedis.add({
                emailData: {
                    TO: email,
                    NICK_NAME: data.nickName,
                    TOKEN: otp,
                },
                emailType: "OTPTokenVerification",
            });
        } catch (error) {
            throw error
        }
        return {
            message: `OTP sent on ${email}.Please check and verify `
        };
    } else {
        throw new Error("Invalid type or 2FA method not enabled")
    }

}