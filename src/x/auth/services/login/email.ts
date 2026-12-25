import { eq } from "drizzle-orm";
import { verifyPassword } from "../../../../libs"
import { auths as authsTable, DBClient } from "../../../../databases/postgres/schema";
import { verifyRecaptcha, sendEmailOTP, returnAuthTokens } from "../../helpers";
import AuthRepository from "../../repositories";
import { LoginWithEmail } from "../../types/login/email";


const recaptchaEnabled = process.env.MFX_GOOGLE_RECAPTCHA_STATUS === "true" || false;

export const loginWithEmailService = async (
  userData: LoginWithEmail,
  ip?: string
) => {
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

  const isPasswordValid = await verifyPassword(password, auths.password);
  if (!isPasswordValid) {
    /// TO-DO: Implement account lockout mechanism after multiple failed attempts
    throw new Error("Incorrect email or password");
  }

  /// TO-DO: blockedUntil check for account lockout mechanism

  /// Email is already verified: password login is enough, no second OTP.
  /// This also covers the common signup -> verify email -> login flow,
  /// where the email OTP was already completed once during verification.
  if (auths.isEmailVerified) {
    const [updatedAuth] = await DBClient
      .update(authsTable)
      .set({ lastLoginAt: new Date() })
      .where(eq(authsTable.id, auths.id))
      .returning();

    const tokens = await returnAuthTokens({
      auth: updatedAuth ?? auths,
      message: "Logged in successfully",
    });

    return {
      message: tokens.message,
      otpRequired: false,
      email: auths.email,
      expiresIn: undefined,
      cookies: tokens.cookies,
    };
  }

  /// Unverified accounts still need one OTP to prove email ownership.
  const otp = await sendEmailOTP({
    authId: auths.id,
    email: auths.email,
    purpose: "LOGIN",
    nickName: auths.user.nickName,
    createdAt: auths.user.createdAt,
    ip,
  });

  return {
    message: "Password verified. An OTP has been sent to your email to complete login.",
    otpRequired: true,
    email: auths.email,
    expiresIn: otp.expiresIn,
    cookies: undefined,
  };
}
