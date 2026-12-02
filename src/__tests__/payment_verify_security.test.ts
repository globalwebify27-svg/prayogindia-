import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHmac } from "crypto";

const payMocks = vi.hoisted(() => ({
  customer: { id: "cust-1", email: "buyer@example.com", name: "Buyer" },
  order: null as Record<string, unknown> | null,
  orderUpdates: [] as unknown[],
}));

vi.mock("@/lib/authUtils", () => ({
  getAuthenticatedCustomer: vi.fn(async () => payMocks.customer),
}));

vi.mock("@/lib/notifications", () => ({
  NotificationService: {
    createNotification: vi.fn(async () => undefined),
  },
}));

vi.mock("@/lib/loyaltyEngine", () => ({
  LoyaltyEngine: {
    awardOrderPoints: vi.fn(async () => undefined),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    order: {
      findFirst: vi.fn(async () => payMocks.order),
      update: vi.fn(async (args: unknown) => {
        payMocks.orderUpdates.push(args);
        return {
          id: "ord-1",
          orderNumber: "PRG-2026-9999",
          status: "PAYMENT_CONFIRMED",
        };
      }),
    },
    payment: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      upsert: vi.fn(async () => undefined),
    },
    store: {
      findFirst: vi.fn(async () => ({ id: "str-ranchi", code: "RANCHI" })),
    },
    storeInventory: {
      findUnique: vi.fn(async () => ({ id: "inv-1", quantity: 10, reservedQuantity: 0 })),
      update: vi.fn(async () => ({ id: "inv-1", quantity: 9 })),
    },
    inventoryTransaction: {
      create: vi.fn(async () => undefined),
    },
    invoice: {
      count: vi.fn(async () => 5),
      upsert: vi.fn(async () => undefined),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        order: {
          update: vi.fn(async () => ({
            id: "ord-1",
            orderNumber: "PRG-2026-9999",
            status: "PAYMENT_CONFIRMED",
          })),
        },
        payment: {
          upsert: vi.fn(async () => undefined),
        },
        storeInventory: {
          findUnique: vi.fn(async () => ({ id: "inv-1", quantity: 10, reservedQuantity: 0 })),
          update: vi.fn(async () => ({ id: "inv-1", quantity: 9 })),
        },
        inventoryTransaction: {
          create: vi.fn(async () => undefined),
        },
        invoice: {
          create: vi.fn(async () => undefined),
          upsert: vi.fn(async () => undefined),
        },
      };
      return fn(tx);
    }),
  },
}));

import { POST as verifyPaymentPost } from "@/app/api/payment/verify/route";

describe("Razorpay Payment Verification Security", () => {
  const originalSecret = process.env.RAZORPAY_KEY_SECRET;
  const originalMockFlag = process.env.ALLOW_DEV_MOCK_PAYMENT;
  const originalDbUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    process.env.DATABASE_URL = "postgresql://unit-test-verify";
    payMocks.orderUpdates = [];
    payMocks.order = {
      id: "ord-1",
      orderNumber: "PRG-2026-9999",
      userId: "cust-1",
      paymentStatus: "PENDING",
      subtotal: 1000,
      discountAmount: 0,
      couponDiscount: 0,
      gstAmount: 180,
      shippingCost: 0,
      totalAmount: 1180,
      shippingAddress: "Club Road, Ranchi",
      user: { id: "cust-1", name: "Buyer", email: "buyer@example.com", phone: "9876543210", customerType: "B2C" },
      items: [
        { productId: "prd-1", productName: "Arduino Uno", productSku: "PRG-ARD-01", quantity: 1, price: 1000 },
      ],
    };
  });

  afterEach(() => {
    process.env.RAZORPAY_KEY_SECRET = originalSecret;
    process.env.ALLOW_DEV_MOCK_PAYMENT = originalMockFlag;
    process.env.DATABASE_URL = originalDbUrl;
  });

  it("fails closed with 503 when RAZORPAY_KEY_SECRET is unset (never marks order PAID)", async () => {
    delete process.env.RAZORPAY_KEY_SECRET;
    delete process.env.ALLOW_DEV_MOCK_PAYMENT;

    const req = new Request("http://localhost:3000/api/payment/verify", {
      method: "POST",
      body: JSON.stringify({
        orderId: "ord-1",
        razorpay_order_id: "order_123",
        razorpay_payment_id: "pay_123",
        razorpay_signature: "mock_verified_signature",
      }),
    });

    const res = await verifyPaymentPost(req);
    expect(res.status).toBe(503);
    expect(payMocks.orderUpdates.length).toBe(0);
  });

  it("rejects invalid HMAC signatures with 400 and marks order PAYMENT_FAILED", async () => {
    process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret_key";

    const req = new Request("http://localhost:3000/api/payment/verify", {
      method: "POST",
      body: JSON.stringify({
        orderId: "ord-1",
        razorpay_order_id: "order_123",
        razorpay_payment_id: "pay_123",
        razorpay_signature: "tampered_signature_000",
      }),
    });

    const res = await verifyPaymentPost(req);
    expect(res.status).toBe(400);
    expect(payMocks.orderUpdates.length).toBe(1);
  });

  it("accepts a genuine Razorpay HMAC-SHA256 signature and confirms payment", async () => {
    process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret_key";
    const sig = createHmac("sha256", "test_rzp_secret_key")
      .update("order_123|pay_123")
      .digest("hex");

    const req = new Request("http://localhost:3000/api/payment/verify", {
      method: "POST",
      body: JSON.stringify({
        orderId: "ord-1",
        razorpay_order_id: "order_123",
        razorpay_payment_id: "pay_123",
        razorpay_signature: sig,
      }),
    });

    const res = await verifyPaymentPost(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.status).toBe("PAYMENT_CONFIRMED");
  });
});
