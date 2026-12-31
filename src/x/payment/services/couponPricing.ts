import { AppHttpError, paiseToInr } from "../../course/helpers";
import PaymentRepository from "../repositories";

type CouponRow = NonNullable<
  Awaited<ReturnType<typeof PaymentRepository.findCouponByCode>>
>;

export interface ResolvedCouponPricing {
  coupon: CouponRow;
  couponId: string;
  couponCode: string;
  discountPaise: number;
}

export const resolveCouponPricing = async ({
  couponCode,
  courseId,
  courseSellingPaise,
  now,
}: {
  couponCode: string;
  courseId: string;
  courseSellingPaise: number;
  now: Date;
}): Promise<ResolvedCouponPricing> => {
  const coupon = await PaymentRepository.findCouponByCode(couponCode);
  if (!coupon || !coupon.isActive) {
    throw new AppHttpError(400, "Invalid or inactive coupon code");
  }
  if (coupon.courseId && coupon.courseId !== courseId) {
    throw new AppHttpError(
      400,
      "This coupon is not valid for the selected course"
    );
  }
  if (coupon.startsAt && coupon.startsAt > now) {
    throw new AppHttpError(400, "This coupon is not active yet");
  }
  if (coupon.expiresAt && coupon.expiresAt <= now) {
    throw new AppHttpError(400, "This coupon has expired");
  }
  if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
    throw new AppHttpError(400, "This coupon has reached its usage limit");
  }
  const minOrderAmountPaise = Math.max(
    0,
    Math.floor(Number(coupon.minOrderAmountPaise) || 0)
  );
  if (courseSellingPaise < minOrderAmountPaise) {
    throw new AppHttpError(
      400,
      `Minimum order amount of INR ${paiseToInr(minOrderAmountPaise)} required for this coupon`
    );
  }

  if (!Number.isFinite(coupon.discountValue) || coupon.discountValue <= 0) {
    throw new AppHttpError(400, "Invalid coupon configuration");
  }

  let couponDiscountPaise = 0;
  if (coupon.discountType === "PERCENTAGE") {
    const percentage = Math.min(100, coupon.discountValue);
    couponDiscountPaise = Math.floor(
      (courseSellingPaise * percentage) / 100
    );
    if (
      coupon.maxDiscountPaise !== null &&
      coupon.maxDiscountPaise !== undefined &&
      Number.isFinite(coupon.maxDiscountPaise) &&
      coupon.maxDiscountPaise >= 0 &&
      couponDiscountPaise > coupon.maxDiscountPaise
    ) {
      couponDiscountPaise = Math.floor(coupon.maxDiscountPaise);
    }
  } else {
    couponDiscountPaise = Math.floor(coupon.discountValue);
  }

  couponDiscountPaise = Math.min(
    courseSellingPaise,
    Math.max(0, couponDiscountPaise)
  );

  return {
    coupon,
    couponId: coupon.id,
    couponCode: coupon.code,
    discountPaise: couponDiscountPaise,
  };
};
