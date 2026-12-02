import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const {
  getAuthenticatedAdminMock,
  getAuthenticatedStaffMock,
  recordAuditLogMock,
  resolveDbProductCategoryForWriteMock,
  txMock,
  transactionMock,
} = vi.hoisted(() => {
  const tx = {
    product: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  };
  return {
    getAuthenticatedAdminMock: vi.fn(),
    getAuthenticatedStaffMock: vi.fn(),
    recordAuditLogMock: vi.fn(),
    resolveDbProductCategoryForWriteMock: vi.fn(),
    txMock: tx,
    transactionMock: vi.fn(async (cb: (client: typeof tx) => unknown) => cb(tx)),
  };
});

vi.mock("@/lib/adminAuth", () => ({
  getAuthenticatedAdmin: getAuthenticatedAdminMock,
}));

vi.mock("@/lib/staffAuth", () => ({
  getAuthenticatedStaff: getAuthenticatedStaffMock,
}));

vi.mock("@/lib/auditLogger", () => ({
  recordAuditLog: recordAuditLogMock,
}));

vi.mock("@/lib/categoryDbResolver", () => ({
  resolveDbProductCategoryForWrite: resolveDbProductCategoryForWriteMock,
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: transactionMock,
  },
}));

import { POST } from "../app/api/admin/products/bulk-update/route";

describe("POST /api/admin/products/bulk-update", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/prayog";
    getAuthenticatedAdminMock.mockResolvedValue({
      id: "admin-1",
      name: "Super Admin",
      email: "admin@prayogindia.com",
      role: "SUPER_ADMIN",
    });
    getAuthenticatedStaffMock.mockResolvedValue(null);
  });

  afterEach(() => {
    process.env.DATABASE_URL = originalDatabaseUrl;
  });

  it("rejects unauthenticated requests with 401 and low-privilege roles with 403", async () => {
    getAuthenticatedAdminMock.mockResolvedValue(null);
    const req401 = new Request("http://localhost/api/admin/products/bulk-update", {
      method: "POST",
      body: JSON.stringify({ action: "PRICE_PERCENT", value: 10, productIds: ["p1"] }),
    });
    const res401 = await POST(req401);
    expect(res401.status).toBe(401);

    getAuthenticatedStaffMock.mockResolvedValue({
      id: "staff-pos-1",
      role: "POS_BILLING",
      name: "Cashier",
    });
    const req403 = new Request("http://localhost/api/admin/products/bulk-update", {
      method: "POST",
      body: JSON.stringify({ action: "PRICE_PERCENT", value: 10, productIds: ["p1"] }),
    });
    const res403 = await POST(req403);
    expect(res403.status).toBe(403);
  });

  it("persists PRICE_PERCENT updates transactionally and writes an audit log", async () => {
    txMock.product.findMany.mockResolvedValue([
      {
        id: "prod-1",
        sku: "PRG-ARD-001",
        name: "Arduino Uno R3",
        price: 500,
        mrp: 600,
        gstRate: 18,
        categoryId: "cat-1",
        specifications: null,
      },
    ]);
    txMock.product.update.mockResolvedValue({
      id: "prod-1",
      sku: "PRG-ARD-001",
      name: "Arduino Uno R3",
      price: 550,
      mrp: 600,
      gstRate: 18,
      categoryId: "cat-1",
    });

    const req = new Request("http://localhost/api/admin/products/bulk-update", {
      method: "POST",
      body: JSON.stringify({
        action: "PRICE_PERCENT",
        value: 10,
        productIds: ["prod-1"],
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.updatedCount).toBe(1);
    expect(json.updatedProducts[0].price).toBe(550);
    expect(txMock.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "prod-1" },
        data: { price: 550 },
      }),
    );
    expect(recordAuditLogMock).toHaveBeenCalledWith(
      expect.objectContaining({
        actionCategory: "PRODUCT_CATALOG",
        action: "BULK_PRICE_PERCENT",
        entityId: "prod-1",
      }),
    );
  });

  it("returns 409 Conflict when SKU_PREFIX collides with another product SKU", async () => {
    txMock.product.findMany.mockResolvedValue([
      {
        id: "prod-1",
        sku: "PRG-ARD-001",
        name: "Arduino Uno R3",
        price: 500,
        mrp: 600,
        gstRate: 18,
        categoryId: "cat-1",
        specifications: null,
      },
    ]);
    txMock.product.findFirst.mockResolvedValue({ id: "prod-other" });

    const req = new Request("http://localhost/api/admin/products/bulk-update", {
      method: "POST",
      body: JSON.stringify({
        action: "SKU_PREFIX",
        value: "NEW2026",
        productIds: ["prod-1"],
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.success).toBe(false);
    expect(json.message).toContain("SKU collision detected");
    expect(txMock.product.update).not.toHaveBeenCalled();
  });

  it("resolves canonical Parent Category + normalized subcategory for CATEGORY_UPDATE", async () => {
    resolveDbProductCategoryForWriteMock.mockResolvedValue({
      categoryId: "parent-cat-drones",
      categoryName: "Drones & UAVs",
      categorySlug: "drones-uavs",
      subcategory: "General",
    });
    txMock.product.findMany.mockResolvedValue([
      {
        id: "prod-2",
        sku: "PRG-DRN-01",
        name: "Brushless Motor",
        price: 1200,
        mrp: 1500,
        gstRate: 18,
        categoryId: "old-cat",
        specifications: { KV: "2300" },
      },
    ]);
    txMock.product.update.mockResolvedValue({
      id: "prod-2",
      sku: "PRG-DRN-01",
      name: "Brushless Motor",
      price: 1200,
      mrp: 1500,
      gstRate: 18,
      categoryId: "parent-cat-drones",
    });

    const req = new Request("http://localhost/api/admin/products/bulk-update", {
      method: "POST",
      body: JSON.stringify({
        action: "CATEGORY_UPDATE",
        targetCategory: "Drones & UAVs",
        productIds: ["prod-2"],
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(resolveDbProductCategoryForWriteMock).toHaveBeenCalledWith({
      categoryName: "Drones & UAVs",
      subcategory: undefined,
    });
    expect(txMock.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "prod-2" },
        data: expect.objectContaining({
          categoryId: "parent-cat-drones",
        }),
      }),
    );
  });
});
