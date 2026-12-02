import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UserDB } from "@/lib/userDB";
import { signSessionToken, verifySessionToken } from "@/lib/jwt";

const {
  mockGetStaffOrAdminSession,
  mockGetAuthenticatedCustomer,
  mockIsDatabaseAvailable,
  mockDb,
  mockGetAllCareers,
  mockGetAllReviews,
  mockGetReviewById,
  mockUpdateReviewStatus,
} = vi.hoisted(() => ({
  mockGetStaffOrAdminSession: vi.fn(),
  mockGetAuthenticatedCustomer: vi.fn(),
  mockIsDatabaseAvailable: vi.fn(),
  mockGetAllCareers: vi.fn(),
  mockGetAllReviews: vi.fn(),
  mockGetReviewById: vi.fn(),
  mockUpdateReviewStatus: vi.fn(),
  mockDb: {
    user: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    product: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    order: {
      create: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
    },
    rewardTransaction: {
      create: vi.fn().mockResolvedValue({}),
    },
    otpVerification: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    $queryRawUnsafe: vi.fn(),
    $executeRawUnsafe: vi.fn(),
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/adminAuth", () => ({
  getStaffOrAdminSession: mockGetStaffOrAdminSession,
}));

vi.mock("@/lib/authUtils", () => ({
  getAuthenticatedCustomer: mockGetAuthenticatedCustomer,
  isValidObjectId: (id: string) => Boolean(id),
}));

vi.mock("@/lib/db", () => ({
  db: mockDb,
  isDatabaseAvailable: mockIsDatabaseAvailable,
}));

vi.mock("@/lib/careersStore", () => ({
  getCareersRecordsFromDisk: mockGetAllCareers,
  getAllCareers: mockGetAllCareers,
  getCareerById: vi.fn(),
  createCareer: vi.fn(),
  updateCareer: vi.fn(),
  deleteCareer: vi.fn(),
}));

vi.mock("@/lib/reviewsStore", () => ({
  getAllReviews: mockGetAllReviews,
  getReviewById: mockGetReviewById,
  updateReviewStatus: mockUpdateReviewStatus,
  deleteReview: vi.fn(),
  replyToReview: vi.fn(),
  toggleFeatureReview: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  NotificationService: {
    createNotification: vi.fn().mockResolvedValue(undefined),
    notifyOrderCreated: vi.fn().mockResolvedValue(undefined),
    sendOtpSms: vi.fn().mockResolvedValue(true),
  },
}));

vi.mock("@/lib/loyaltyEngine", () => ({
  LoyaltyEngine: {
    validateRedemption: vi.fn().mockResolvedValue({
      valid: false,
      sanitizedPoints: 0,
      discountAmount: 0,
    }),
  },
}));

import {
  GET as getCareers,
  POST as postCareer,
  PUT as putCareer,
  DELETE as deleteCareer,
} from "@/app/api/admin/careers/route";
import { GET as getAdminReviews } from "@/app/api/admin/reviews/route";
import {
  PATCH as patchAdminReview,
  DELETE as deleteAdminReview,
} from "@/app/api/admin/reviews/[id]/route";
import { POST as postAuthOtp } from "@/app/api/auth/otp/route";
import { POST as postOrders } from "@/app/api/orders/route";

describe("Phase A Security Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mockIsDatabaseAvailable.mockReturnValue(false);
    mockGetAuthenticatedCustomer.mockResolvedValue({
      id: "usr-test-customer",
      name: "Test Customer",
      email: "customer@example.com",
      phone: "9876543210",
      role: "CUSTOMER",
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("1. JWT secret fail-closed in production", () => {
    it("throws on sign and rejects verify when NODE_ENV=production and secrets are unset", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SECRET", "");
      vi.stubEnv("JWT_SECRET", "");

      await expect(
        signSessionToken({ id: "u1", role: "CUSTOMER" }),
      ).rejects.toThrow(/AUTH_SECRET or JWT_SECRET/i);

      const verified = await verifySessionToken("eyJhbGciOiJIUzI1NiJ9.e30.invalid");
      expect(verified).toBeNull();
    });

    it("signs and verifies cleanly in production when AUTH_SECRET is provided", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SECRET", "super-strong-production-secret-32chars!");
      vi.stubEnv("JWT_SECRET", "");

      const token = await signSessionToken({ id: "u1", role: "CUSTOMER" });
      const decoded = await verifySessionToken<{ id: string; role: string }>(token);
      expect(decoded?.id).toBe("u1");
      expect(decoded?.role).toBe("CUSTOMER");
    });
  });

  describe("2. Admin Careers & Reviews endpoint guards", () => {
    it("returns 401 when unauthenticated on admin careers & reviews endpoints", async () => {
      mockGetStaffOrAdminSession.mockResolvedValue(null);

      expect((await getCareers()).status).toBe(401);
      expect(
        (
          await postCareer(
            new Request("http://localhost/api/admin/careers", {
              method: "POST",
              body: JSON.stringify({ title: "Engineer" }),
            }),
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await putCareer(
            new Request("http://localhost/api/admin/careers", {
              method: "PUT",
              body: JSON.stringify({ id: "c1" }),
            }),
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await deleteCareer(
            new Request("http://localhost/api/admin/careers?id=c1", {
              method: "DELETE",
            }),
          )
        ).status,
      ).toBe(401);

      expect(
        (await getAdminReviews(new Request("http://localhost/api/admin/reviews"))).status,
      ).toBe(401);
      expect(
        (
          await patchAdminReview(
            new Request("http://localhost/api/admin/reviews/rev-1", {
              method: "PATCH",
              body: JSON.stringify({ action: "APPROVE" }),
            }),
            { params: Promise.resolve({ id: "rev-1" }) },
          )
        ).status,
      ).toBe(401);
      expect(
        (
          await deleteAdminReview(
            new Request("http://localhost/api/admin/reviews/rev-1", {
              method: "DELETE",
            }),
            { params: Promise.resolve({ id: "rev-1" }) },
          )
        ).status,
      ).toBe(401);
    });

    it("returns 403 for non-admin roles on careers and reviews endpoints", async () => {
      mockGetStaffOrAdminSession.mockResolvedValue({
        id: "staff-pos-1",
        role: "POS_BILLING",
      });

      expect((await getCareers()).status).toBe(403);
      expect(
        (await getAdminReviews(new Request("http://localhost/api/admin/reviews"))).status,
      ).toBe(403);
      expect(
        (
          await patchAdminReview(
            new Request("http://localhost/api/admin/reviews/rev-1", {
              method: "PATCH",
              body: JSON.stringify({ action: "APPROVE" }),
            }),
            { params: Promise.resolve({ id: "rev-1" }) },
          )
        ).status,
      ).toBe(403);
    });

    it("allows SUPER_ADMIN access to admin careers & reviews endpoints", async () => {
      mockGetStaffOrAdminSession.mockResolvedValue({
        id: "admin-1",
        role: "SUPER_ADMIN",
      });
      mockGetAllCareers.mockReturnValue([
        {
          id: "c1",
          title: "Lab Tech",
          isActive: true,
          department: "QA",
          isFeatured: false,
        },
      ]);
      mockGetAllReviews.mockResolvedValue([]);
      mockGetReviewById.mockResolvedValue({
        id: "rev-1",
        status: "PENDING",
        rating: 5,
      });
      mockUpdateReviewStatus.mockResolvedValue({
        id: "rev-1",
        status: "APPROVED",
      });

      const careersRes = await getCareers();
      expect(careersRes.status).toBe(200);

      const reviewsRes = await getAdminReviews(
        new Request("http://localhost/api/admin/reviews"),
      );
      expect(reviewsRes.status).toBe(200);

      const patchRes = await patchAdminReview(
        new Request("http://localhost/api/admin/reviews/rev-1", {
          method: "PATCH",
          body: JSON.stringify({ action: "APPROVE" }),
        }),
        { params: Promise.resolve({ id: "rev-1" }) },
      );
      expect(patchRes.status).toBe(200);
    });
  });

  describe("3. Test OTP gating (/api/auth/otp)", () => {
    it("does not leak OTP or accept '1234' in production", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("AUTH_SECRET", "prod-secret-for-otp-test-at-least-32b");
      vi.stubEnv("ALLOW_DEV_TEST_OTP", "");

      const sendRes = await postAuthOtp(
        new Request("http://localhost/api/auth/otp", {
          method: "POST",
          body: JSON.stringify({ action: "send", phone: "9876543210" }),
        }),
      );
      const sendData = (await sendRes.json()) as Record<string, unknown>;
      expect(sendRes.status).toBe(200);
      expect(sendData.otp).toBeUndefined();
      expect(sendData.testOtp).toBeUndefined();

      const verifyRes = await postAuthOtp(
        new Request("http://localhost/api/auth/otp", {
          method: "POST",
          body: JSON.stringify({
            action: "verify",
            phone: "9876543210",
            otp: "1234",
          }),
        }),
      );
      expect(verifyRes.status).toBe(401);
    });

    it("allows test OTP '1234' when NODE_ENV=development and ALLOW_DEV_TEST_OTP is enabled", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("ALLOW_DEV_TEST_OTP", "true");

      vi.spyOn(UserDB, "findByEmailOrPhone").mockReturnValue({
        id: "usr-dev-otp",
        name: "Dev Tester",
        email: "",
        phone: "9876543210",
        role: "CUSTOMER",
        customerType: "B2C",
        passwordHash: "",
        rewardPoints: 0,
      } as never);

      const sendRes = await postAuthOtp(
        new Request("http://localhost/api/auth/otp", {
          method: "POST",
          body: JSON.stringify({ action: "send", phone: "9876543210" }),
        }),
      );
      const sendData = (await sendRes.json()) as Record<string, unknown>;
      expect(sendRes.status).toBe(200);
      expect(sendData.testOtp).toBe("1234");

      const verifyRes = await postAuthOtp(
        new Request("http://localhost/api/auth/otp", {
          method: "POST",
          body: JSON.stringify({
            action: "verify",
            phone: "9876543210",
            otp: "1234",
          }),
        }),
      );
      expect(verifyRes.status).toBe(200);
    });
  });

  describe("4. Orders mock payment gating (POST /api/orders)", () => {
    function setupOrderDbMock() {
      const mockUserRow = {
        id: "usr-db-1",
        name: "Test Customer",
        email: "customer@example.com",
        phone: "9876543210",
        customerType: "B2C",
      };
      mockIsDatabaseAvailable.mockReturnValue(true);
      mockDb.user.findFirst.mockResolvedValue(mockUserRow);
      mockDb.user.update.mockResolvedValue(mockUserRow);
      mockDb.$executeRawUnsafe.mockResolvedValue(1);
      mockDb.product.findMany.mockResolvedValue([
        {
          id: "prod-1",
          name: "Borosilicate Beaker 250ml",
          sku: "PRG-BEAK-250",
          price: 200,
          weight: 250,
          inStock: true,
          variants: [],
        },
      ]);

      const tx = {
        order: {
          create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
            id: "ord-mock-1",
            orderNumber: data.orderNumber,
            status: data.status,
            paymentStatus: data.paymentStatus,
            subtotal: data.subtotal,
            discountAmount: data.discountAmount,
            gstAmount: data.gstAmount,
            totalAmount: data.totalAmount,
            shippingAddress: data.shippingAddress,
            customerType: data.customerType,
            items: [
              {
                productId: "prod-1",
                productName: "Borosilicate Beaker 250ml",
                productSku: "PRG-BEAK-250",
                price: 200,
                quantity: 1,
              },
            ],
          })),
        },
        couponUsage: { create: vi.fn() },
        store: { findFirst: vi.fn().mockResolvedValue(null) },
        storeInventory: { findMany: vi.fn().mockResolvedValue([]), update: vi.fn() },
        inventoryTransaction: { create: vi.fn() },
        invoice: { create: vi.fn() },
        shipment: { create: vi.fn() },
        payment: { create: vi.fn() },
        cart: { findUnique: vi.fn().mockResolvedValue(null) },
        cartItem: { deleteMany: vi.fn() },
      };

      mockDb.$transaction.mockImplementation(
        async (callback: (trx: typeof tx) => Promise<unknown>) => callback(tx),
      );
      return tx;
    }

    function makeOrderRequest(paymentMethod: string) {
      return new Request("http://localhost/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shippingAddress: "Main Road, Ranchi, Jharkhand - 834001",
          paymentMethod,
          items: [{ productId: "prod-1", quantity: 1, price: 200 }],
        }),
      });
    }

    it("keeps online orders in ORDER_PLACED + PENDING when NODE_ENV=production even if ALLOW_DEV_MOCK_PAYMENT=true", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("ALLOW_DEV_MOCK_PAYMENT", "true");
      setupOrderDbMock();

      const res = await postOrders(makeOrderRequest("upi"));
      const json = (await res.json()) as {
        success: boolean;
        data: { status: string; paymentStatus: string };
      };

      expect(res.status, JSON.stringify(json)).toBe(200);
      expect(json.success).toBe(true);
      expect(json.data.status).toBe("ORDER_PLACED");
      expect(json.data.paymentStatus).toBe("PENDING");
    });

    it("keeps online orders in ORDER_PLACED + PENDING in development when ALLOW_DEV_MOCK_PAYMENT is not enabled", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("ALLOW_DEV_MOCK_PAYMENT", "");
      setupOrderDbMock();

      const res = await postOrders(makeOrderRequest("upi"));
      const json = (await res.json()) as {
        success: boolean;
        data: { status: string; paymentStatus: string };
      };

      expect(res.status, JSON.stringify(json)).toBe(200);
      expect(json.data.status).toBe("ORDER_PLACED");
      expect(json.data.paymentStatus).toBe("PENDING");
    });

    it("marks non-COD orders PAYMENT_CONFIRMED + PAID only in non-production when ALLOW_DEV_MOCK_PAYMENT=true", async () => {
      vi.stubEnv("NODE_ENV", "development");
      vi.stubEnv("ALLOW_DEV_MOCK_PAYMENT", "true");
      setupOrderDbMock();

      const onlineRes = await postOrders(makeOrderRequest("upi"));
      const onlineJson = (await onlineRes.json()) as {
        success: boolean;
        data: { status: string; paymentStatus: string };
      };
      expect(onlineRes.status, JSON.stringify(onlineJson)).toBe(200);
      expect(onlineJson.data.status).toBe("PAYMENT_CONFIRMED");
      expect(onlineJson.data.paymentStatus).toBe("PAID");

      const codRes = await postOrders(makeOrderRequest("cod"));
      const codJson = (await codRes.json()) as {
        success: boolean;
        data: { status: string; paymentStatus: string };
      };
      expect(codRes.status, JSON.stringify(codJson)).toBe(200);
      expect(codJson.data.status).toBe("ORDER_PLACED");
      expect(codJson.data.paymentStatus).toBe("PENDING");
    });
  });
});
