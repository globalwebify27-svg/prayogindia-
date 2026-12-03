import { describe, it, expect, vi, beforeEach } from "vitest";
import { hashPassword } from "@/lib/authUtils";

const mocks = vi.hoisted(() => ({
  findStaff: vi.fn(),
  findUniqueStaff: vi.fn(),
  findDevice: vi.fn(),
  updateDevice: vi.fn(),
  findStore: vi.fn(),
  updateStore: vi.fn(),
  updateStaff: vi.fn(),
  getStaffOrAdminSession: vi.fn(),
  getAuthenticatedStaff: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  isDatabaseAvailable: () => true,
  db: {
    staffUser: {
      findFirst: mocks.findStaff,
      findUnique: mocks.findUniqueStaff,
      update: mocks.updateStaff,
    },
    device: {
      findFirst: mocks.findDevice,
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

import { POST as staffLogin } from "@/app/api/staff/auth/login/route";
import { PATCH as patchStore } from "@/app/api/admin/stores/[id]/route";
import { PATCH as patchStoreStaff } from "@/app/api/store/staff/[id]/route";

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
});
