import { describe, it, expect, vi, beforeEach } from "vitest";
import { hashPassword } from "@/lib/authUtils";

const mocks = vi.hoisted(() => ({
  findStaff: vi.fn(),
  findUniqueStaff: vi.fn(),
  createStaff: vi.fn(),
  findDevice: vi.fn(),
  createDevice: vi.fn(),
  updateDevice: vi.fn(),
  findStore: vi.fn(),
  updateStore: vi.fn(),
  updateStaff: vi.fn(),
  getStaffOrAdminSession: vi.fn(),
  getAuthenticatedStaff: vi.fn(),
  resolveStoreRecord: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  isDatabaseAvailable: () => true,
  db: {
    staffUser: {
      findFirst: mocks.findStaff,
      findUnique: mocks.findUniqueStaff,
      create: mocks.createStaff,
      update: mocks.updateStaff,
    },
    device: {
      findFirst: mocks.findDevice,
      create: mocks.createDevice,
      update: mocks.updateDevice,
    },
    store: {
      findFirst: mocks.findStore,
      update: mocks.updateStore,
    },
  },
}));

vi.mock("@/lib/auditLogger", () => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/adminAuth", () => ({
  getStaffOrAdminSession: mocks.getStaffOrAdminSession,
}));

vi.mock("@/lib/staffAuth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/staffAuth")>();
  return {
    ...actual,
    getAuthenticatedStaff: mocks.getAuthenticatedStaff,
  };
});

vi.mock("@/lib/inventoryEngine", () => ({
  resolveStoreRecord: mocks.resolveStoreRecord,
}));

import { NextRequest } from "next/server";
import { POST as staffLogin } from "@/app/api/staff/auth/login/route";
import { PATCH as patchStore } from "@/app/api/admin/stores/[id]/route";
import { PATCH as patchStoreStaff } from "@/app/api/store/staff/[id]/route";
import { POST as postStoreDevice } from "@/app/api/store/devices/route";
import { extractOrderStoreCode, formatStoreBranchLabel } from "@/lib/storeOrderUtils";
import { mapApiOrderToAttributedSale } from "@/components/admin/incentives/incentiveHelpers";

describe("Offline Store Access Toggle & Credential Safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findDevice.mockResolvedValue(null);
  });

  it("blocks staff login (403) when the assigned store is toggled Inactive", async () => {
    const pwdHash = await hashPassword("ValidPass#2026");
    mocks.findStaff.mockResolvedValueOnce({
      id: "mgr-1",
      name: "Kolkata Manager",
      email: "kolkata@prayogindia.com",
      username: "kolkata_manager",
      passwordHash: pwdHash,
      role: "STORE_MANAGER",
      storeId: "store-kol-1",
      status: "ACTIVE",
      store: {
        id: "store-kol-1",
        code: "KOLKATA",
        name: "Prayog India Kolkata Hub",
        status: "Inactive",
      },
    });

    const req = new Request("http://localhost:3000/api/staff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.5" },
      body: JSON.stringify({
        username: "kolkata_manager",
        password: "ValidPass#2026",
      }),
    });

    const res = await staffLogin(req);
    const json = await res.json();
    expect(res.status).toBe(403);
    expect(json.success).toBe(false);
    expect(json.message).toContain("Inactive");
  });

  it("allows staff login when store is Operational and never leaks passwordHash", async () => {
    const pwdHash = await hashPassword("ValidPass#2026");
    mocks.findStaff.mockResolvedValueOnce({
      id: "mgr-2",
      name: "Ranchi Manager",
      email: "ranchi@prayogindia.com",
      username: "ranchi_manager",
      passwordHash: pwdHash,
      role: "STORE_MANAGER",
      storeId: "store-rnc-1",
      status: "ACTIVE",
      store: {
        id: "store-rnc-1",
        code: "RANCHI",
        name: "Prayog India Ranchi Hub",
        status: "Operational",
      },
    });

    const req = new Request("http://localhost:3000/api/staff/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.6" },
      body: JSON.stringify({
        username: "ranchi_manager",
        password: "ValidPass#2026",
      }),
    });

    const res = await staffLogin(req);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.user?.passwordHash).toBeUndefined();
  });

  it("rejects short passwords (<8 chars) during manager credential rotation", async () => {
    mocks.getStaffOrAdminSession.mockResolvedValueOnce({
      id: "admin-1",
      name: "Super Admin",
      role: "SUPER_ADMIN",
      storeId: null,
      status: "ACTIVE",
    });
    mocks.findStore.mockResolvedValueOnce({
      id: "store-kol-1",
      code: "KOLKATA",
      name: "Prayog India Kolkata Hub",
      status: "Operational",
      staff: [{ id: "mgr-1", status: "ACTIVE", passwordHash: "$2b$10$hash" }],
    });
    mocks.updateStore.mockResolvedValueOnce({
      id: "store-kol-1",
      code: "KOLKATA",
      name: "Prayog India Kolkata Hub",
      status: "Operational",
    });

    const req = new Request("http://localhost:3000/api/admin/stores/store-kol-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ managerPassword: "short" }),
    });

    const res = await patchStore(req, { params: Promise.resolve({ id: "store-kol-1" }) });
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.success).toBe(false);
    expect(mocks.updateStaff).not.toHaveBeenCalled();
  });

  it("forbids non-SUPER_ADMIN users from toggling stores or rotating credentials", async () => {
    mocks.getStaffOrAdminSession.mockResolvedValueOnce({
      id: "mgr-2",
      name: "Ranchi Manager",
      role: "STORE_MANAGER",
      storeId: "store-rnc-1",
      status: "ACTIVE",
    });

    const req = new Request("http://localhost:3000/api/admin/stores/store-kol-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "Inactive" }),
    });

    const res = await patchStore(req, { params: Promise.resolve({ id: "store-kol-1" }) });
    expect(res.status).toBe(403);
  });

  it("allows Store Manager to rotate a salesman password in their own store (bcrypt-hashed)", async () => {
    mocks.getAuthenticatedStaff.mockResolvedValueOnce({
      id: "mgr-kol-1",
      name: "Kolkata Manager",
      email: "kolkata@prayogindia.com",
      role: "STORE_MANAGER",
      storeId: "store-kol-1",
      storeCode: "KOLKATA",
      status: "ACTIVE",
    });

    mocks.findUniqueStaff.mockResolvedValueOnce({
      id: "sales-kol-1",
      name: "Abhishek Kumar",
      username: "abhishek_sales",
      role: "POS_CASHIER",
      storeId: "store-kol-1",
      store: { id: "store-kol-1", code: "KOLKATA", name: "Kolkata Hub" },
    });

    mocks.updateStaff.mockResolvedValueOnce({
      id: "sales-kol-1",
      name: "Abhishek Kumar",
      username: "abhishek_sales",
      role: "POS_CASHIER",
      status: "ACTIVE",
    });

    const req = new Request("http://localhost:3000/api/store/staff/sales-kol-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "NewSalesPass#2026" }),
    });

    const res = await patchStoreStaff(req, { params: Promise.resolve({ id: "sales-kol-1" }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(mocks.updateStaff).toHaveBeenCalledTimes(1);
    const updateArg = mocks.updateStaff.mock.calls[0]?.[0];
    expect(updateArg.data.passwordHash).toBeDefined();
    expect(updateArg.data.passwordHash).not.toBe("NewSalesPass#2026");
    expect(updateArg.data.status).toBe("ACTIVE");
    expect(JSON.stringify(json)).not.toContain("passwordHash");
  });

  it("blocks Store Manager (403) from rotating staff password in another store", async () => {
    mocks.getAuthenticatedStaff.mockResolvedValueOnce({
      id: "mgr-kol-1",
      name: "Kolkata Manager",
      email: "kolkata@prayogindia.com",
      role: "STORE_MANAGER",
      storeId: "store-kol-1",
      storeCode: "KOLKATA",
      status: "ACTIVE",
    });

    mocks.findUniqueStaff.mockResolvedValueOnce({
      id: "sales-rnc-1",
      name: "Ranchi Salesman",
      username: "ranchi_sales",
      role: "POS_CASHIER",
      storeId: "store-rnc-1",
      store: { id: "store-rnc-1", code: "RANCHI", name: "Ranchi Hub" },
    });

    const req = new Request("http://localhost:3000/api/store/staff/sales-rnc-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "NewSalesPass#2026" }),
    });

    const res = await patchStoreStaff(req, { params: Promise.resolve({ id: "sales-rnc-1" }) });
    expect(res.status).toBe(403);
    expect(mocks.updateStaff).not.toHaveBeenCalled();
  });

  it("allows Store Manager to register a store device with direct ID & bcrypt-hashed password (no invite link)", async () => {
    mocks.getStaffOrAdminSession.mockResolvedValueOnce({
      id: "mgr-kol-1",
      name: "Kolkata Manager",
      email: "kolkata@prayogindia.com",
      role: "STORE_MANAGER",
      storeId: "store-kol-1",
      storeCode: "KOLKATACODE1010",
      status: "ACTIVE",
    });

    mocks.resolveStoreRecord.mockResolvedValueOnce({
      id: "store-kol-1",
      code: "KOLKATACODE1010",
      name: "Kolkata Hub",
      status: "Operational",
    });

    mocks.createDevice.mockResolvedValueOnce({
      id: "dev-1",
      deviceCode: "TAB-KOLKATACODE1010-ABUZAR_TAB-1234",
      deviceName: "Abuzar Ansari's Store 101 (Abuzar Ansari)",
      deviceType: "KIOSK_TABLET",
      status: "ACTIVE",
    });

    mocks.findStaff.mockResolvedValueOnce(null);
    mocks.createStaff.mockResolvedValueOnce({
      id: "kiosk-kol-1",
      username: "abuzar_ansari_tab",
      email: null,
      role: "KIOSK_USER",
    });

    const req = new NextRequest("http://localhost:3000/api/store/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceName: "Abuzar Ansari's Store 101",
        username: "abuzar_ansari_tab",
        password: "AbuzarPass#2026",
        deviceType: "KIOSK_TABLET",
        salesExecutive: "Abuzar Ansari",
      }),
    });

    const res = await postStoreDevice(req);
    const json = await res.json();

    expect(res.status).toBe(201);
    expect(json.success).toBe(true);
    expect(json.inviteUrl).toBeNull();
    expect(mocks.createStaff).toHaveBeenCalledTimes(1);
    const createArg = mocks.createStaff.mock.calls[0]?.[0];
    expect(createArg.data.status).toBe("ACTIVE");
    expect(createArg.data.passwordHash).toBeDefined();
    expect(createArg.data.passwordHash).not.toBe("AbuzarPass#2026");
    expect(JSON.stringify(json)).not.toContain("passwordHash");
  });

  it("rejects short direct passwords (< 8 chars) when registering a store device", async () => {
    mocks.getStaffOrAdminSession.mockResolvedValueOnce({
      id: "mgr-kol-1",
      name: "Kolkata Manager",
      email: "kolkata@prayogindia.com",
      role: "STORE_MANAGER",
      storeId: "store-kol-1",
      storeCode: "KOLKATACODE1010",
      status: "ACTIVE",
    });

    mocks.resolveStoreRecord.mockResolvedValueOnce({
      id: "store-kol-1",
      code: "KOLKATACODE1010",
      name: "Kolkata Hub",
      status: "Operational",
    });

    const req = new NextRequest("http://localhost:3000/api/store/devices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceName: "Abuzar Ansari's Store 101",
        username: "abuzar_ansari_tab",
        password: "short",
        deviceType: "KIOSK_TABLET",
      }),
    });

    const res = await postStoreDevice(req);
    expect(res.status).toBe(400);
    expect(mocks.createDevice).not.toHaveBeenCalled();
    expect(mocks.createStaff).not.toHaveBeenCalled();
  });

  it("resolves dynamic store walk-in orders (e.g. KOLKATACODE1010) instead of defaulting to Ranchi Hub", () => {
    const order = {
      id: "ord-kol-1",
      orderNumber: "POS-KOLKATACODE1010-261203-1468A0",
      shippingAddress: "[POS:KOLKATACODE1010] Sant nagar jhiri kamre Ranchi, Jharkhand - 835222",
      storeName: "Kolkata name",
      totalAmount: 71992,
      customerType: "WALK_IN",
      paymentStatus: "PAID",
    };

    const code = extractOrderStoreCode(order);
    expect(code).toBe("KOLKATACODE1010");
    expect(formatStoreBranchLabel(code, order.storeName)).toBe("Kolkata name");

    const attributed = mapApiOrderToAttributedSale(order);
    expect(attributed.storeCode).toBe("KOLKATACODE1010");
    expect(attributed.store).toBe("Kolkata name");
    expect(attributed.executiveName).not.toBe("Abhishek Kumar");
  });
});
