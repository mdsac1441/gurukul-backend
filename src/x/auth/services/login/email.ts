import { generateOTP, verifyPassword } from "../../../../libs"
import { verifyRecaptcha } from "../../helpers";
import { returnAuthTokens } from "../../helpers/returnAuthTokens";
import AuthRepository from "../../repositories";
import { LoginWithEmail } from "../../types//login/email";
import { sendEmailVerificationToken } from "../../helpers/sendEmailVerificationToken";
import { MFX_TWILIO_VERIFY_SERVICE_SID, } from "../../../shared/constant";
import { emailQueueWithRedis } from "../../../../databases/redis";
import { storeOTPWithSecurity } from "../../../../libs/otp";


const recaptchaEnabled = process.env.MFX_GOOGLE_RECAPTCHA_STATUS === "true" || false;

export const loginWithEmailService = async (userData: LoginWithEmail) => {
  let { email, password, recaptcha } = userData;

  email = email.trim().toLowerCase();

  if (recaptchaEnabled) {
    if (!recaptcha) throw new Error("Missing reCAPTCHA token");
    const isHuman = await verifyRecaptcha(recaptcha);
    if (!isHuman) {
      throw new Error("reCAPTCHA verification failed. Please try again.");
    }
  }

  const auths = await AuthRepository.readOneByEmailWithMfa(email);

  if (!auths || !auths.password || !auths.user) {
    throw new Error("Incorrect email or password");
  }


  if (
    !auths.isEmailVerified &&
    process.env.MFX_VERIFY_EMAIL_STATUS === "true" &&
    auths.email
  ) {
    await sendEmailVerificationToken(auths.id, auths.email);
    return {
      message: "User email not verified. Verification email sent.",
      cookies: undefined
    }
  }

  const isPasswordValid = await verifyPassword(password, auths.password);
  if (!isPasswordValid) {
    /// TO-DO: Implement account lockout mechanism after multiple failed attempts
    throw new Error("Incorrect email or password");
  }

  /// TO-DO: blockedUntil check for account lockout mechanism

  return returnAuthTokens({
    auth: auths,
    message: "You have been logged in successfully",
  })

}