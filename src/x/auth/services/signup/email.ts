import { hashPassword, generateReferralCode, generateRandomNickname, validatePassword } from "../../../../libs"
import UserRepository from "../../../user/repositories";
import { returnAuthTokens, sendEmailOTP } from "../../helpers";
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
        if (!auth.isEmailVerified && process.env.MFX_VERIFY_EMAIL_STATUS === "true") {
            await sendEmailOTP({
                authId: auth.id,
                email: auth.email,
                purpose: "EMAIL_VERIFICATION",
            });

            return {
                message: "You are already registered but your email is not verified. A new OTP has been sent to your email.",
                cookies: undefined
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
    const newAuth = await AuthRepository.create({
        email,
        password: hashedPassword,
        consentAt: new Date(),
    });
    if (!newAuth) throw new Error('Auth: Signup failed, please try again later.')

    const newUser = await UserRepository.create({
        authId: newAuth.id,
        referralCode: generateReferralCode(newAuth.id),
        nickName: generateRandomNickname(),
        marketingConsent: consent,
        acceptedTermsAt: new Date(),
        acceptedPrivacyAt: new Date()
    })

    if (!newUser) throw new Error('User: Signup failed, please try again later.');

    if (referrer) {
        await UserRepository.createReferral({
            referrerId: referrer.id,
            referredUserId: newUser.id,
        });
    }


    if (process.env.MFX_VERIFY_EMAIL_STATUS === "true") {
        await sendEmailOTP({
            authId: newAuth.id,
            email: newAuth.email,
            purpose: "EMAIL_VERIFICATION",
            nickName: newUser.nickName,
            createdAt: newUser.createdAt,
        });
        return {
            message: "Registration successful, please verify your email",
        };
    } else {
        return returnAuthTokens({
            auth: newAuth,
            message: "You have been registered successfully",
        });
    }
}
