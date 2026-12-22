import crypto from "node:crypto";
import { redis } from "../../databases/redis";
import { generateOTP } from "../common";
import { OTP_CONFIG, type OTP_CHANNEL, type OTP_PURPOSE } from "./types";

export * from "./types";

const OTP_EXPIRY_SECONDS = (() => {
    const parsed = Number(process.env.MFX_OTP_EXPIRY);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : OTP_CONFIG.EXPIRY;
})();

const otpKeys = (userId: string, purpose: OTP_PURPOSE, channel: OTP_CHANNEL) => {
    const base = `otp:${channel.toLowerCase()}:${purpose}:${userId}`;
    return {
        otp: `${base}:code`,
        attempts: `${base}:attempts`,
        lock: `${base}:lock`,
        cooldown: `${base}:cooldown`,
    };
};

const ipKeys = (ip: string) => ({
    attempts: `otp:ip:${ip}:attempts`,
    lock: `otp:ip:${ip}:lock`,
});

const hashOTP = (otp: string) =>
    crypto.createHash("sha256").update(otp).digest("hex");

const registerFailedAttempt = async (
    keys: ReturnType<typeof otpKeys>,
    ip?: string,
    countUserAttempt = true
) => {
    const multi = redis.multi();

    if (countUserAttempt) {
        multi.incr(keys.attempts);
        multi.expire(keys.attempts, OTP_CONFIG.ATTEMPT_WINDOW);
    }

    if (ip) {
        const ipAttemptKeys = ipKeys(ip);
        multi.incr(ipAttemptKeys.attempts);
        multi.expire(ipAttemptKeys.attempts, OTP_CONFIG.IP_WINDOW);
    }

    await multi.exec();
};

export const createOTP = async (
    userId: string,
    purpose: OTP_PURPOSE,
    channel: OTP_CHANNEL = "EMAIL",
    ip?: string
) => {
    const keys = otpKeys(userId, purpose, channel);

    if (await redis.exists(keys.lock)) {
        const lockTtl = await redis.ttl(keys.lock);
        const minutes = Math.max(1, Math.ceil(lockTtl / 60));
        throw new Error(
            `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`
        );
    }

    if (ip && await redis.exists(ipKeys(ip).lock)) {
        throw new Error("Too many attempts from this device. Please try again later.");
    }

    /// Atomic cooldown lock: prevents two concurrent requests from
    /// generating and sending two OTP emails for a single action.
    const cooldownAcquired = await redis.set(
        keys.cooldown,
        "1",
        "EX",
        OTP_CONFIG.RESEND_COOLDOWN,
        "NX"
    );
    if (!cooldownAcquired) {
        const cooldownTtl = await redis.ttl(keys.cooldown);
        const waitSeconds = cooldownTtl > 0 ? cooldownTtl : OTP_CONFIG.RESEND_COOLDOWN;
        throw new Error(
            `Please wait ${waitSeconds} second${waitSeconds === 1 ? "" : "s"} before requesting a new OTP.`
        );
    }

    const otp = generateOTP();

    try {
        const multi = redis.multi();
        multi.set(keys.otp, hashOTP(otp), "EX", OTP_EXPIRY_SECONDS);
        multi.del(keys.attempts);

        const results = await multi.exec();
        if (!results || results.some(([error]) => error)) {
            throw new Error("Failed to store OTP");
        }
    } catch (error) {
        await redis.del(keys.cooldown).catch(() => undefined);
        throw new Error("Unable to generate OTP. Please try again.");
    }

    return {
        otp,
        expiresIn: OTP_EXPIRY_SECONDS,
        expiresInMinutes: Math.max(1, Math.ceil(OTP_EXPIRY_SECONDS / 60)),
    };
};

/**
 * Check whether the supplied OTP is the currently stored code for a purpose.
 * This is a read-only check: it does not consume the OTP or count a failed
 * attempt. Used to gracefully accept a login OTP on the email-verification
 * endpoint (and vice versa) without burning an attempt on the wrong purpose.
 */
export const hasMatchingOTP = async (
    userId: string,
    otp: string,
    purpose: OTP_PURPOSE,
    channel: OTP_CHANNEL = "EMAIL"
) => {
    const storedHash = await redis.get(otpKeys(userId, purpose, channel).otp);
    return Boolean(storedHash) && storedHash === hashOTP(otp);
};

export const verifyOTP = async (
    userId: string,
    otp: string,
    purpose: OTP_PURPOSE,
    channel: OTP_CHANNEL = "EMAIL",
    ip?: string
) => {
    const keys = otpKeys(userId, purpose, channel);

    if (await redis.exists(keys.lock)) {
        const lockTtl = await redis.ttl(keys.lock);
        const minutes = Math.max(1, Math.ceil(lockTtl / 60));
        throw new Error(
            `Too many failed attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`
        );
    }

    if (ip) {
        const ipAttemptKeys = ipKeys(ip);
        if (await redis.exists(ipAttemptKeys.lock)) {
            throw new Error("Too many attempts from this device. Please try again later.");
        }

        const ipAttempts = Number((await redis.get(ipAttemptKeys.attempts)) || 0);
        if (ipAttempts >= OTP_CONFIG.IP_MAX_ATTEMPTS) {
            await redis.set(ipAttemptKeys.lock, "1", "EX", OTP_CONFIG.IP_WINDOW);
            throw new Error("Too many attempts from this device. Please try again later.");
        }
    }

    const attempts = Number((await redis.get(keys.attempts)) || 0);
    if (attempts >= OTP_CONFIG.MAX_ATTEMPTS) {
        await redis.set(keys.lock, "1", "EX", OTP_CONFIG.LOCK_DURATION);
        await redis.del(keys.attempts);
        throw new Error("Too many failed attempts. Please request a new OTP later.");
    }

    const storedHash = await redis.get(keys.otp);
    if (!storedHash) {
        await registerFailedAttempt(keys, ip, false);
        return false;
    }

    if (storedHash !== hashOTP(otp)) {
        await registerFailedAttempt(keys, ip);

        if (attempts + 1 >= OTP_CONFIG.MAX_ATTEMPTS) {
            await redis.set(keys.lock, "1", "EX", OTP_CONFIG.LOCK_DURATION);
            await redis.del(keys.attempts);
            throw new Error("Too many failed attempts. Please request a new OTP later.");
        }

        return false;
    }

    await redis.del(keys.otp, keys.attempts, keys.cooldown);
    return true;
};

export const invalidateOTP = async (
    userId: string,
    purpose: OTP_PURPOSE,
    channel: OTP_CHANNEL = "EMAIL"
) => {
    const keys = otpKeys(userId, purpose, channel);
    await redis.del(keys.otp, keys.attempts, keys.cooldown);
};
