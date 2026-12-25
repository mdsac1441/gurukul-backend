import { Elysia } from "elysia";
import { adminMiddleware } from "../../../admin/middleware";
import {
  createPaymentOrderService,
  deletePaymentOrderService,
  listPaymentOrdersService,
  updatePaymentOrderService,
  verifyPaymentOrderService,
} from "../services";
import {
  adminPaymentModelType,
  type PaymentOrderCreateBody,
  type PaymentOrderPatchBody,
  type PaymentOrderVerifyBody,
} from "../types";

const tag = "Admin";

const created = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 201;
  return { success: true, code: 201, msg, data };
};

const ok = (
  set: { status?: number | string },
  msg: string,
  data: unknown
) => {
  set.status = 200;
  return { success: true, code: 200, msg, data };
};

const xPaymentAdminRoutes = new Elysia()
  .use(adminPaymentModelType)
  .use(adminMiddleware)

  /// Payment orders
  .get(
    "/payment-orders",
    async ({ query, admin, set }) => {
      const q = query as {
        userId?: string;
        courseId?: string;
        status?: string;
      };
      const data = await listPaymentOrdersService(admin, {
        userId: q.userId,
        courseId: q.courseId,
        status: q.status,
      });
      return ok(set, "Payment orders retrieved successfully", data);
    },
    {
      detail: {
        tags: [tag],
        summary: "List payment orders",
        description:
          "Lists payment orders with optional userId, courseId and status filters. Requires payment:manage.",
      },
    }
  )
  .post(
    "/payment-orders",
    async ({ body, admin, set }) => {
      const data = await createPaymentOrderService(
        admin,
        body as PaymentOrderCreateBody
      );
      return created(set, "Payment order created successfully", data);
    },
    {
      body: "admin.paymentOrder.create",
      detail: {
        tags: [tag],
        summary: "Create a payment order",
        description:
          "Creates a manual or backfilled payment order. A SUCCESS order immediately verifies and activates enrollment. Requires payment:manage.",
      },
    }
  )
  .patch(
    "/payment-orders/:orderId",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await updatePaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderPatchBody,
        false
      );
      return ok(set, "Payment order updated successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.patch",
      detail: {
        tags: [tag],
        summary: "Partially update a payment order",
        description:
          "Updates payment order details. Setting status to SUCCESS verifies the order and activates enrollment. Requires payment:manage.",
      },
    }
  )
  .put(
    "/payment-orders/:orderId",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await updatePaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderPatchBody,
        true
      );
      return ok(set, "Payment order replaced successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.patch",
      detail: {
        tags: [tag],
        summary: "Replace a payment order",
        description:
          "Replaces mutable payment order details. Requires payment:manage.",
      },
    }
  )
  .post(
    "/payment-orders/:orderId/verify",
    async ({ params, body, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await verifyPaymentOrderService(
        admin,
        orderId,
        body as PaymentOrderVerifyBody
      );
      return ok(set, "Payment order verified successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      body: "admin.paymentOrder.verify",
      detail: {
        tags: [tag],
        summary: "Verify a payment order",
        description:
          "Marks a pending or failed order as SUCCESS and activates the enrollment. Requires payment:manage.",
      },
    }
  )
  .delete(
    "/payment-orders/:orderId",
    async ({ params, admin, set }) => {
      const { orderId } = params as { orderId: string };
      const data = await deletePaymentOrderService(admin, orderId);
      return ok(set, "Payment order deleted successfully", data);
    },
    {
      params: "admin.paymentOrder.params",
      detail: {
        tags: [tag],
        summary: "Delete a payment order",
        description:
          "Soft-deletes a payment order without revoking an existing enrollment. Requires payment:manage.",
      },
    }
  );
export default xPaymentAdminRoutes;
