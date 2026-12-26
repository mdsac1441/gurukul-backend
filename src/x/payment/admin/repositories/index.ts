import { and, desc, eq, isNull, ne } from "drizzle-orm";
import {
  DBClient,
  paymentOrders,
} from "../../../../databases/postgres/schema";

type PaymentOrderInsert = typeof paymentOrders.$inferInsert;
type PaymentOrderUpdate = Partial<PaymentOrderInsert>;

export default class PaymentAdminRepository {
  static async findPaymentOrderById(
    orderId: string,
    includeDeleted = false
  ) {
    const conditions = [eq(paymentOrders.id, orderId)];
    if (!includeDeleted) conditions.push(isNull(paymentOrders.deletedAt));
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .limit(1);
    return order ?? null;
  }

  static async findPaymentOrderByNumber(
    orderNumber: string,
    includeDeleted = true
  ) {
    const conditions = [eq(paymentOrders.orderNumber, orderNumber)];
    if (!includeDeleted) conditions.push(isNull(paymentOrders.deletedAt));
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .limit(1);
    return order ?? null;
  }

  static async findPaymentOrderByProviderOrderId(
    providerOrderId: string,
    excludeOrderId?: string
  ) {
    const conditions = [
      eq(paymentOrders.providerOrderId, providerOrderId),
      isNull(paymentOrders.deletedAt),
    ];
    if (excludeOrderId) {
      conditions.push(ne(paymentOrders.id, excludeOrderId));
    }
    const [order] = await DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .limit(1);
    return order ?? null;
  }

  static async createPaymentOrder(values: PaymentOrderInsert) {
    const [order] = await DBClient.insert(paymentOrders)
      .values(values)
      .returning();
    return order;
  }

  static async updatePaymentOrder(
    orderId: string,
    values: PaymentOrderUpdate
  ) {
    const [order] = await DBClient.update(paymentOrders)
      .set({ ...values, updatedAt: new Date() })
      .where(
        and(eq(paymentOrders.id, orderId), isNull(paymentOrders.deletedAt))
      )
      .returning();
    return order ?? null;
  }

  static async softDeletePaymentOrder(orderId: string) {
    const now = new Date();
    const [order] = await DBClient.update(paymentOrders)
      .set({ deletedAt: now, updatedAt: now })
      .where(
        and(eq(paymentOrders.id, orderId), isNull(paymentOrders.deletedAt))
      )
      .returning();
    return order ?? null;
  }

  static async listPaymentOrders(filters: {
    userId?: string;
    courseId?: string;
    status?: string;
  }) {
    const conditions = [isNull(paymentOrders.deletedAt)];
    if (filters.userId) conditions.push(eq(paymentOrders.userId, filters.userId));
    if (filters.courseId) {
      conditions.push(eq(paymentOrders.courseId, filters.courseId));
    }
    if (filters.status) {
      conditions.push(
        eq(
          paymentOrders.status,
          filters.status as typeof paymentOrders.$inferSelect.status
        )
      );
    }
    return DBClient.select()
      .from(paymentOrders)
      .where(and(...conditions))
      .orderBy(desc(paymentOrders.createdAt));
  }
}
