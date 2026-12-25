import { hashPassword, generateReferralCode, generateRandomNickname, validatePassword } from "../../../../libs"
import UserRepository from "../../../user/repositories";
import { sendEmailOTP } from "../../helpers";
import AuthRepository from "../../repositories";
import { SignupWithEmail } from "../../types/signup";



export const signupWithEmailService = async (userData: SignupWithEmail) => {
    let { email, password, referralCode, consent } = userData;

    email = email?.trim().toLowerCase();
    if (!email) {
        throw new Error("Email is required.");
    }

    if (!validatePassword(password)) {
        throw new Error("Invalid password format");
    }

    const auth = await AuthRepository.readOneByEmail(email);
    if (auth && auth.email) {
        if (!auth.isEmailVerified) {
            const otp = await sendEmailOTP({
                authId: auth.id,
                email: auth.email,
                purpose: "EMAIL_VERIFICATION",
            });

            return {
                message: "You are already registered but your email is not verified. A new OTP has been sent to your email.",
                otpRequired: true,
                email: auth.email,
                expiresIn: otp.expiresIn,
            };
        }
        throw new Error("Email already in use");
    }

    /// Validate referral code before creating any auth/user record
    const normalizedReferralCode =
        typeof referralCode === "string" ? referralCode.trim().toUpperCase() : "";
    const referrer = normalizedReferralCode
        ? await UserRepository.readOneByReferralCode(normalizedReferralCode)
        : null;
    if (normalizedReferralCode && !referrer) {
        throw new Error("Invalid referral code");
    }
    if (referrer && referrer.status && referrer.status !== "ACTIVE") {
        throw new Error("Invalid referral code");
    }

    /// Hash the password before storing
    const hashedPassword = await hashPassword(password);

    /// Create the user in database
    const { referralCode: _referralCode, ...authData } = userData;
    const newAuth = await AuthRepository.create({ ...authData, consentAt: new Date(), password: hashedPassword });
    if (!newAuth) throw new Error('Signup failed, please try again later.')

    const nickname = generateRandomNickname();
    const newUser = await UserRepository.create({
        authId: newAuth.id,
        referralCode: generateReferralCode(newAuth.id),
        nickName: nickname,
        marketingConsent: consent,
        acceptedTermsAt: new Date(),
        acceptedPrivacyAt: new Date()
    })

    if (!newUser) throw new Error('Signup failed, please try again later.');

    if (referrer) {
        await UserRepository.createReferral({
            referrerId: referrer.id,
            referredUserId: newUser.id,
        });
    }

    const otp = await sendEmailOTP({
        authId: newAuth.id,
        email: newAuth.email,
        purpose: "EMAIL_VERIFICATION",
        nickName: newUser.nickName,
        createdAt: newUser.createdAt,
    });

    return {
        message: "Registration successful. Please verify your email with the OTP sent to your inbox.",
        otpRequired: true,
        email: newAuth.email,
        expiresIn: otp.expiresIn,
    };
}
