import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import {
  resolveCanonicalCategoryPair,
  buildCanonicalCategoryTree,
} from "@/lib/categoryResolver";

interface MockStoreRow {
  id: string;
  code: string;
  status: string;
  [key: string]: unknown;
}

interface MockStaffUserRow {
  id: string;
  storeId?: string | null;
  role: string;
  username?: string;
  email?: string | null;
  [key: string]: unknown;
}

interface MockProductRow {
  id: string;
  sku: string;
  [key: string]: unknown;
}

interface MockInventoryRow {
  id: string;
  storeId: string;
  productId: string;
  quantity: number;
  reservedQuantity?: number;
  availableQuantity?: number;
  product?: MockProductRow | null;
  [key: string]: unknown;
}

interface MockOrderRow {
  id: string;
  orderNumber: string;
  customerType?: string;
  userId?: string;
  [key: string]: unknown;
}

interface MockPaymentRow {
  id: string;
  orderId: string;
  gatewayOrderId?: string;
  [key: string]: unknown;
}

interface MockInvoiceRow {
  id: string;
  orderId: string;
  [key: string]: unknown;
}

interface MockTransferRow {
  id: string;
  sourceStoreId: string;
  destinationStoreId: string;
  [key: string]: unknown;
}

type MockGenericRow = Record<string, unknown> & { id?: string };

interface MockWhereFilter {
  id?: string;
  sku?: string;
  code?: string | { equals?: string };
  status?: string;
  storeId?: string;
  productId?: string;
  username?: string;
  email?: string;
  couponCode?: string;
  gatewayOrderId?: string;
  customerType?: string;
  orderNumber?: string | { startsWith?: string };
  quantity?: { gte?: number };
  role?: { in?: string[] };
  storeId_productId?: { storeId: string; productId: string };
  OR?: MockWhereFilter[];
}

interface MockIncludeArg {
  staff?: { where?: { role?: string } };
  storeInventory?: { where?: { storeId?: string } };
}

interface MockMutationData {
  id?: string;
  code?: string;
  storeId?: string;
  productId?: string;
  sourceStoreId?: string;
  destinationStoreId?: string;
  quantity?: number | { increment?: number; decrement?: number };
  items?: { create?: Array<MockGenericRow & { productId?: string }> };
  [key: string]: unknown;
}

interface MockClientArgs {
  where?: MockWhereFilter;
  include?: MockIncludeArg;
  data?: MockMutationData | MockMutationData[];
  update?: MockMutationData;
  create?: MockMutationData;
}

// ─── Hoisted shared mock state ───────────────────────────────────────────
const mocks = vi.hoisted(() => {
  return {
    staffSession: null as MockStaffUserRow | null,
    customerSession: null as MockGenericRow | null,
    stores: [] as MockStoreRow[],
    staffUsers: [] as MockStaffUserRow[],
    products: [] as MockProductRow[],
    storeInventories: [] as MockInventoryRow[],
    orders: [] as MockOrderRow[],
    payments: [] as MockPaymentRow[],
    invoices: [] as MockInvoiceRow[],
    inventoryTransactions: [] as Array<MockGenericRow & { storeId?: string }>,
    stockTransfers: [] as MockTransferRow[],
    devices: [] as MockGenericRow[],
    users: [] as Array<MockGenericRow & { id: string }>,
    offers: [] as Array<MockGenericRow & { couponCode?: string }>,
    auditLogs: [] as MockGenericRow[],
  };
});

function resetMockState() {
  mocks.staffSession = null;
  mocks.customerSession = null;
  mocks.stores = [
    {
      id: "str-ranchi",
      code: "RANCHI",
      name: "Prayog India Ranchi Central Hub",
      type: "Central Hub & Branch",
      isCentralHub: true,
      address: "Club Road, Ranchi",
      city: "Ranchi",
      state: "Jharkhand",
      pincode: "834001",
      contactPhone: "+91 84094 98926",
      contactEmail: "ranchi@prayogindia.com",
      operatingHours: "10:00 AM - 8:00 PM",
      status: "Operational",
      createdAt: new Date(),
    },
    {
      id: "str-patna",
      code: "PATNA",
      name: "Prayog India Patna Branch",
      type: "Physical Branch Store",
      isCentralHub: false,
      address: "Boring Road, Patna",
      city: "Patna",
      state: "Bihar",
      pincode: "800001",
      contactPhone: "+91 94310 11223",
      contactEmail: "patna@prayogindia.com",
      operatingHours: "10:00 AM - 8:00 PM",
      status: "Operational",
      createdAt: new Date(),
    },
    {
      id: "str-delhi",
      code: "DELHI",
      name: "Prayog India Delhi NCR Center",
      type: "Physical Branch Store",
      isCentralHub: false,
      address: "Nehru Place, New Delhi",
      city: "New Delhi",
      state: "Delhi",
      pincode: "110019",
      contactPhone: "+91 98110 44556",
      contactEmail: "delhi@prayogindia.com",
      operatingHours: "10:00 AM - 8:00 PM",
      status: "Operational",
      createdAt: new Date(),
    },
  ];
  mocks.staffUsers = [];
  mocks.products = [
    {
      id: "prd-arduino-uno",
      name: "Arduino Uno R3 Board",
      slug: "arduino-uno-r3",
      sku: "PRG-ARD-001",
      description: "ATmega328P Dev Board",
      price: 550,
      mrp: 699,
      gstRate: 18,
      brand: "Arduino",
      rating: 4.9,
      reviewCount: 42,
      specifications: { MCU: "ATmega328P", Voltage: "5V" },
      features: ["USB-B Programming", "14 Digital I/O"],
      applications: ["Robotics Prototyping", "STEM Labs"],
      tags: [],
      variants: [],
      category: { id: "cat-1", name: "Microcontrollers", slug: "microcontrollers" },
      images: [{ id: "img-1", imageUrl: "/images/arduino.png", altText: "Arduino", sortOrder: 0 }],
    },
  ];
  mocks.storeInventories = [
    {
      id: "inv-ranchi-uno",
      storeId: "str-ranchi",
      productId: "prd-arduino-uno",
      quantity: 100,
      reservedQuantity: 0,
      availableQuantity: 100,
      reorderLevel: 10,
      lowStockThreshold: 5,
      status: "IN_STOCK",
      store: { id: "str-ranchi", code: "RANCHI" },
      product: mocks.products[0],
    },
    {
      id: "inv-patna-uno",
      storeId: "str-patna",
      productId: "prd-arduino-uno",
      quantity: 20,
      reservedQuantity: 0,
      availableQuantity: 20,
      reorderLevel: 10,
      lowStockThreshold: 5,
      status: "IN_STOCK",
      store: { id: "str-patna", code: "PATNA" },
      product: mocks.products[0],
    },
    {
      id: "inv-delhi-uno",
      storeId: "str-delhi",
      productId: "prd-arduino-uno",
      quantity: 15,
      reservedQuantity: 0,
      availableQuantity: 15,
      reorderLevel: 10,
      lowStockThreshold: 5,
      status: "IN_STOCK",
      store: { id: "str-delhi", code: "DELHI" },
      product: mocks.products[0],
    },
  ];
  mocks.orders = [];
  mocks.payments = [];
  mocks.invoices = [];
  mocks.inventoryTransactions = [];
  mocks.stockTransfers = [];
  mocks.devices = [];
  mocks.users = [];
  mocks.offers = [];
  mocks.auditLogs = [];
}

vi.mock("@/lib/adminAuth", () => ({
  getStaffOrAdminSession: vi.fn(async () => mocks.staffSession),
  getAdminSession: vi.fn(async () =>
    mocks.staffSession?.role === "SUPER_ADMIN" ? mocks.staffSession : null,
  ),
}));

vi.mock("@/lib/staffAuth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/staffAuth")>("@/lib/staffAuth");
  return {
    ...actual,
    getAuthenticatedStaff: vi.fn(async () => mocks.staffSession),
  };
});

vi.mock("@/lib/authUtils", async () => {
  const actual = await vi.importActual<typeof import("@/lib/authUtils")>("@/lib/authUtils");
  return {
    ...actual,
    getAuthenticatedCustomer: vi.fn(async () => mocks.customerSession),
  };
});

vi.mock("@/lib/email", () => ({
  getEmailService: vi.fn(() => ({
    sendTemplate: vi.fn(async () => ({ success: true })),
  })),
}));

vi.mock("@/lib/db", () => {
  const createTxProxy = () => {
    const asMutation = (d?: MockMutationData | MockMutationData[]): MockMutationData =>
      (!d || Array.isArray(d) ? {} : d);

    const client: Record<string, unknown> = {
      store: {
        findMany: vi.fn(async (args?: MockClientArgs) => {
          let rows = [...mocks.stores];
          if (args?.where?.status) rows = rows.filter((s) => s.status === args.where?.status);
          return rows;
        }),
        findFirst: vi.fn(async (args?: MockClientArgs) => {
          const orList = args?.where?.OR || (args?.where ? [args.where] : []);
          const found =
            mocks.stores.find((s) =>
              orList.some(
                (cond: MockWhereFilter) =>
                  (cond.id && s.id === cond.id) ||
                  (typeof cond.code === "object" &&
                    cond.code?.equals &&
                    s.code.toUpperCase() === String(cond.code.equals).toUpperCase()) ||
                  (cond.code &&
                    typeof cond.code === "string" &&
                    s.code.toUpperCase() === cond.code.toUpperCase()),
              ),
            ) || null;
          if (!found) return null;
          if (args?.include?.staff) {
            const roleFilter = args.include.staff.where?.role;
            return {
              ...found,
              staff: mocks.staffUsers.filter(
                (u) => u.storeId === found.id && (!roleFilter || u.role === roleFilter),
              ),
            };
          }
          return found;
        }),
        findUnique: vi.fn(async ({ where }: MockClientArgs) => {
          const codeStr = typeof where?.code === "string" ? where.code : where?.code?.equals;
          return (
            mocks.stores.find(
              (s) =>
                (where?.id && s.id === where.id) ||
                (codeStr && s.code.toUpperCase() === String(codeStr).toUpperCase()),
            ) || null
          );
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const created: MockStoreRow = {
            id: `str-${String(d.code || "store").toLowerCase()}-${Date.now()}`,
            code: String(d.code || "STORE"),
            status: String(d.status || "Operational"),
            createdAt: new Date(),
            updatedAt: new Date(),
            totalStockUnits: 0,
            monthlyWalkInRevenue: 0,
            ...d,
          };
          mocks.stores.push(created);
          return created;
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const row = mocks.stores.find((s) => s.id === where?.id || s.code === where?.code);
          if (!row) throw new Error("Store not found");
          Object.assign(row, asMutation(data));
          return row;
        }),
      },
      staffUser: {
        findMany: vi.fn(async ({ where }: MockClientArgs = {}) => {
          let rows = [...mocks.staffUsers];
          if (where?.storeId) rows = rows.filter((u) => u.storeId === where.storeId);
          if (where?.role?.in) rows = rows.filter((u) => where.role?.in?.includes(u.role));
          return rows.map((u) => ({
            ...u,
            store: mocks.stores.find((s) => s.id === u.storeId) || null,
          }));
        }),
        findFirst: vi.fn(async ({ where }: MockClientArgs) => {
          const ors = where?.OR || (where ? [where] : []);
          const found = mocks.staffUsers.find((u) =>
            ors.some(
              (c: MockWhereFilter) =>
                (c.id && u.id === c.id) ||
                (c.username && u.username === c.username) ||
                (c.email && u.email === c.email),
            ),
          );
          if (!found) return null;
          return {
            ...found,
            store: mocks.stores.find((s) => s.id === found.storeId) || null,
          };
        }),
        findUnique: vi.fn(async ({ where }: MockClientArgs) => {
          const found = mocks.staffUsers.find(
            (u) =>
              (where?.id && u.id === where.id) ||
              (where?.username && u.username === where.username) ||
              (where?.email && u.email === where.email),
          );
          if (!found) return null;
          return {
            ...found,
            store: mocks.stores.find((s) => s.id === found.storeId) || null,
          };
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const created: MockStaffUserRow = {
            id: `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: String(d.role || "STORE_MANAGER"),
            username: String(d.username || "staff"),
            createdAt: new Date(),
            updatedAt: new Date(),
            lastLoginAt: null,
            ...d,
          };
          mocks.staffUsers.push(created);
          return {
            ...created,
            store: mocks.stores.find((s) => s.id === created.storeId) || null,
          };
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const row = mocks.staffUsers.find((u) => u.id === where?.id);
          if (!row) throw new Error("Staff not found");
          Object.assign(row, asMutation(data), { updatedAt: new Date() });
          return {
            ...row,
            store: mocks.stores.find((s) => s.id === row.storeId) || null,
          };
        }),
      },
      product: {
        findMany: vi.fn(async (args?: MockClientArgs) => {
          const storeFilterId = args?.include?.storeInventory?.where?.storeId;
          return mocks.products.map((p) => ({
            ...p,
            storeInventory: mocks.storeInventories.filter(
              (inv) => inv.productId === p.id && (!storeFilterId || inv.storeId === storeFilterId),
            ),
            storeSettings: [],
          }));
        }),
        findFirst: vi.fn(async ({ where, include }: MockClientArgs) => {
          const ors = where?.OR || (where ? [where] : []);
          const p = mocks.products.find((item) =>
            ors.some(
              (c: MockWhereFilter) =>
                (c?.id && item.id === c.id) || (c?.sku && item.sku === c.sku),
            ),
          );
          if (!p) return null;
          const storeFilterId = include?.storeInventory?.where?.storeId;
          return {
            ...p,
            storeInventory: storeFilterId
              ? mocks.storeInventories.filter(
                  (inv) => inv.productId === p.id && inv.storeId === storeFilterId,
                )
              : mocks.storeInventories.filter((inv) => inv.productId === p.id),
            storeSettings: [],
          };
        }),
      },
      storeInventory: {
        findMany: vi.fn(async ({ where }: MockClientArgs = {}) => {
          return mocks.storeInventories
            .filter((inv) => (!where?.storeId ? true : inv.storeId === where.storeId))
            .map((inv) => ({
              ...inv,
              store: mocks.stores.find((s) => s.id === inv.storeId) || null,
              product: mocks.products.find((p) => p.id === inv.productId) || inv.product,
            }));
        }),
        findUnique: vi.fn(async ({ where }: MockClientArgs) => {
          const key = where?.storeId_productId;
          if (!key) return null;
          return (
            mocks.storeInventories.find(
              (inv) => inv.storeId === key.storeId && inv.productId === key.productId,
            ) || null
          );
        }),
        updateMany: vi.fn(async ({ where, data }: MockClientArgs) => {
          const d = asMutation(data);
          const matching = mocks.storeInventories.filter((inv) => {
            if (where?.storeId && inv.storeId !== where.storeId) return false;
            if (where?.productId && inv.productId !== where.productId) return false;
            if (where?.quantity?.gte !== undefined && inv.quantity < where.quantity.gte) {
              return false;
            }
            return true;
          });
          for (const row of matching) {
            if (typeof d.quantity === "object" && d.quantity?.decrement) {
              row.quantity -= d.quantity.decrement;
            }
            if (typeof d.quantity === "object" && d.quantity?.increment) {
              row.quantity += d.quantity.increment;
            }
            row.availableQuantity = Math.max(0, row.quantity - (row.reservedQuantity || 0));
          }
          return { count: matching.length };
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const d = asMutation(data);
          const row = mocks.storeInventories.find((inv) => inv.id === where?.id);
          if (!row) throw new Error("Inventory not found");
          if (typeof d.quantity === "object" && d.quantity?.increment) row.quantity += d.quantity.increment;
          else if (typeof d.quantity === "object" && d.quantity?.decrement) row.quantity -= d.quantity.decrement;
          else Object.assign(row, d);
          row.availableQuantity = Math.max(0, row.quantity - (row.reservedQuantity || 0));
          return row;
        }),
        upsert: vi.fn(async ({ where, update, create }: MockClientArgs) => {
          const key = where?.storeId_productId;
          const row = key
            ? mocks.storeInventories.find(
                (inv) => inv.storeId === key.storeId && inv.productId === key.productId,
              )
            : undefined;
          if (row && update) {
            if (typeof update.quantity === "number") row.quantity = update.quantity;
            else if (typeof update.quantity === "object" && update.quantity?.increment) {
              row.quantity += update.quantity.increment;
            } else if (typeof update.quantity === "object" && update.quantity?.decrement) {
              row.quantity -= update.quantity.decrement;
            }
            row.availableQuantity = Math.max(0, row.quantity - (row.reservedQuantity || 0));
            return row;
          }
          const created: MockInventoryRow = {
            id: `inv-${Date.now()}`,
            storeId: String(create?.storeId || ""),
            productId: String(create?.productId || ""),
            reservedQuantity: 0,
            ...create,
            quantity: typeof create?.quantity === "number" ? create.quantity : 0,
          };
          mocks.storeInventories.push(created);
          return created;
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const created: MockInventoryRow = {
            id: `inv-${Date.now()}`,
            storeId: String(d.storeId || ""),
            productId: String(d.productId || ""),
            reservedQuantity: 0,
            ...d,
            quantity: typeof d.quantity === "number" ? d.quantity : 0,
          };
          mocks.storeInventories.push(created);
          return created;
        }),
        createMany: vi.fn(async ({ data }: MockClientArgs) => {
          const rows = Array.isArray(data) ? data : [];
          rows.forEach((d, idx) =>
            mocks.storeInventories.push({
              id: `inv-${Date.now()}-${idx}`,
              storeId: String(d.storeId || ""),
              productId: String(d.productId || ""),
              reservedQuantity: 0,
              ...d,
              quantity: typeof d.quantity === "number" ? d.quantity : 0,
            }),
          );
          return { count: rows.length };
        }),
      },
      offer: {
        findFirst: vi.fn(async ({ where }: MockClientArgs) => {
          return mocks.offers.find((o) => o.couponCode === where?.couponCode) || null;
        }),
      },
      user: {
        findFirst: vi.fn(async () => mocks.users[0] || null),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const u = { id: `usr-${Date.now()}`, ...d };
          mocks.users.push(u);
          return u;
        }),
      },
      device: {
        findFirst: vi.fn(async () => null),
        findMany: vi.fn(async () => []),
        updateMany: vi.fn(async () => ({ count: 0 })),
        upsert: vi.fn(async ({ create }: MockClientArgs) => create),
      },
      order: {
        findMany: vi.fn(async ({ where }: MockClientArgs = {}) => {
          return mocks.orders
            .filter((o) => {
              if (!where) return true;
              if (where.OR) {
                return where.OR.some(
                  (c: MockWhereFilter) =>
                    (c.customerType && o.customerType === c.customerType) ||
                    (typeof c.orderNumber === "object" &&
                      c.orderNumber?.startsWith &&
                      String(o.orderNumber).startsWith(c.orderNumber.startsWith)),
                );
              }
              return true;
            })
            .map((o) => ({
              ...o,
              user: mocks.users.find((u) => u.id === o.userId) || null,
              payment: mocks.payments.find((p) => p.orderId === o.id) || null,
              invoice: mocks.invoices.find((inv) => inv.orderId === o.id) || null,
            }));
        }),
        findFirst: vi.fn(async ({ where }: MockClientArgs) => {
          const ors = where?.OR || (where ? [where] : []);
          const found = mocks.orders.find((o) =>
            ors.some(
              (c: MockWhereFilter) =>
                (c.id && o.id === c.id) ||
                (c.orderNumber && o.orderNumber === c.orderNumber),
            ),
          );
          if (!found) return null;
          return {
            ...found,
            user: mocks.users.find((u) => u.id === found.userId) || null,
            payment: mocks.payments.find((p) => p.orderId === found.id) || null,
            invoice: mocks.invoices.find((inv) => inv.orderId === found.id) || null,
          };
        }),
        findUnique: vi.fn(async ({ where }: MockClientArgs) => {
          const found = mocks.orders.find((o) => o.id === where?.id);
          if (!found) return null;
          return {
            ...found,
            user: mocks.users.find((u) => u.id === found.userId) || null,
            payment: mocks.payments.find((p) => p.orderId === found.id) || null,
            invoice: mocks.invoices.find((inv) => inv.orderId === found.id) || null,
          };
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const items = (d.items?.create || []).map((it, idx: number) => ({
            id: `oi-${idx}-${Date.now()}`,
            orderId,
            product: mocks.products.find((p) => p.id === it.productId) || null,
            ...it,
          }));
          const created: MockOrderRow = {
            ...d,
            id: orderId,
            orderNumber: String(d.orderNumber || orderId),
            items,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          mocks.orders.push(created);
          return created;
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const row = mocks.orders.find((o) => o.id === where?.id);
          if (!row) throw new Error("Order not found");
          Object.assign(row, asMutation(data), { updatedAt: new Date() });
          return row;
        }),
      },
      payment: {
        findFirst: vi.fn(async ({ where }: MockClientArgs) => {
          const found = mocks.payments.find(
            (p) => where?.gatewayOrderId && p.gatewayOrderId === where.gatewayOrderId,
          );
          if (!found) return null;
          const ord = mocks.orders.find((o) => o.id === found.orderId);
          return {
            ...found,
            order: ord
              ? {
                  ...ord,
                  user: mocks.users.find((u) => u.id === ord.userId) || null,
                  payment: found,
                  invoice: mocks.invoices.find((i) => i.orderId === ord.id) || null,
                }
              : null,
          };
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const p: MockPaymentRow = {
            id: `pay-${Date.now()}`,
            orderId: String(d.orderId || ""),
            createdAt: new Date(),
            ...d,
          };
          mocks.payments.push(p);
          return p;
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const row = mocks.payments.find((p) => p.id === where?.id);
          if (row) Object.assign(row, asMutation(data));
          return row;
        }),
      },
      invoice: {
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const inv: MockInvoiceRow = {
            id: `inv-${Date.now()}`,
            orderId: String(d.orderId || ""),
            invoiceDate: new Date(),
            createdAt: new Date(),
            ...d,
          };
          mocks.invoices.push(inv);
          return inv;
        }),
        count: vi.fn(async () => mocks.invoices.length),
      },
      inventoryTransaction: {
        findMany: vi.fn(async ({ where }: MockClientArgs = {}) => {
          return mocks.inventoryTransactions.filter((t) =>
            where?.storeId ? t.storeId === where.storeId : true,
          );
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const tx = { id: `itx-${Date.now()}`, createdAt: new Date(), ...asMutation(data) };
          mocks.inventoryTransactions.push(tx);
          return tx;
        }),
      },
      stockTransfer: {
        findMany: vi.fn(async () =>
          mocks.stockTransfers.map((t) => ({
            ...t,
            sourceStore: mocks.stores.find((s) => s.id === t.sourceStoreId),
            destinationStore: mocks.stores.find((s) => s.id === t.destinationStoreId),
          })),
        ),
        findUnique: vi.fn(async ({ where }: MockClientArgs) => {
          const t = mocks.stockTransfers.find((row) => row.id === where?.id);
          if (!t) return null;
          return {
            ...t,
            sourceStore: mocks.stores.find((s) => s.id === t.sourceStoreId),
            destinationStore: mocks.stores.find((s) => s.id === t.destinationStoreId),
          };
        }),
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const d = asMutation(data);
          const id = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
          const items = (d.items?.create || []).map((it, idx: number) => ({
            id: `tri-${idx}`,
            transferId: id,
            product: mocks.products.find((p) => p.id === it.productId) || null,
            ...it,
          }));
          const created: MockTransferRow = {
            id,
            sourceStoreId: String(d.sourceStoreId || ""),
            destinationStoreId: String(d.destinationStoreId || ""),
            createdAt: new Date(),
            updatedAt: new Date(),
            ...d,
            items,
            sourceStore: mocks.stores.find((s) => s.id === d.sourceStoreId) || null,
            destinationStore: mocks.stores.find((s) => s.id === d.destinationStoreId) || null,
          };
          mocks.stockTransfers.push(created);
          return created;
        }),
        update: vi.fn(async ({ where, data }: MockClientArgs) => {
          const row = mocks.stockTransfers.find((t) => t.id === where?.id);
          if (!row) throw new Error("Transfer not found");
          Object.assign(row, asMutation(data), { updatedAt: new Date() });
          return {
            ...row,
            sourceStore: mocks.stores.find((s) => s.id === row.sourceStoreId),
            destinationStore: mocks.stores.find((s) => s.id === row.destinationStoreId),
          };
        }),
        count: vi.fn(async () => mocks.stockTransfers.length),
      },
      stockTransferItem: {
        update: vi.fn(async () => ({})),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      auditLog: {
        create: vi.fn(async ({ data }: MockClientArgs) => {
          const entry = { id: `aud-${Date.now()}`, ...asMutation(data) };
          mocks.auditLogs.push(entry);
          return entry;
        }),
      },
      $transaction: vi.fn(async (fn: (tx: Record<string, unknown>) => unknown) => fn(client)),
    };
    return client;
  };

  const dbProxy = createTxProxy();
  return { db: dbProxy, prisma: dbProxy };
});

// Import routes under test AFTER mocks are registered
import { POST as createStorePost, GET as listStoresGet } from "@/app/api/admin/stores/route";
import { PATCH as patchStoreById } from "@/app/api/admin/stores/[id]/route";
import { POST as setupPasswordPost } from "@/app/api/staff/auth/setup-password/route";
import { POST as staffLoginPost } from "@/app/api/staff/auth/login/route";
import { GET as storeOrdersGet, POST as storeOrdersPost } from "@/app/api/store/orders/route";
import { GET as storeReportsGet } from "@/app/api/store/reports/route";
import { GET as adminReportsGet } from "@/app/api/admin/reports/route";
import { GET as posProductsGet } from "@/app/api/pos/products/route";
import {
  POST as storeTransferPost,
  PATCH as storeTransferPatch,
} from "@/app/api/store/transfers/route";
import { POST as storeStaffPost } from "@/app/api/store/staff/route";
import { GET as invoiceGet } from "@/app/api/invoices/[orderId]/route";
import { createStaffActionToken, generateInvitedPasswordPlaceholder } from "@/lib/staffInvites";
import { hashPassword } from "@/lib/authUtils";

describe("Offline Physical Store Management & POS Suite", () => {
  beforeEach(() => {
    resetMockState();
    vi.clearAllMocks();
  });

  // ── 1. Super Admin Store Creation + Pending Manager Invitation ─────────
  it("allows Super Admin to create a new physical store in Pending Setup state with single-use manager invite (zero plaintext password)", async () => {
    mocks.staffSession = {
      id: "admin-1",
      name: "Super Admin",
      email: "admin@prayogindia.com",
      role: "SUPER_ADMIN",
    };

    const req = new NextRequest("http://localhost:3000/api/admin/stores", {
      method: "POST",
      body: JSON.stringify({
        code: "KOLKATA",
        name: "Prayog India Kolkata Hub",
        address: "Salt Lake Sector V",
        city: "Kolkata",
        state: "West Bengal",
        pincode: "700091",
        contactPhone: "+91 98300 12345",
        contactEmail: "kolkata@prayogindia.com",
        status: "Operational",
        manager: {
          name: "Anirban Sen",
          username: "anirban_kol",
          email: "anirban@prayogindia.com",
          phone: "+91 98300 54321",
        },
      }),
    });

    const res = await createStorePost(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.data.code).toBe("KOLKATA");
    // Store remains Pending Setup until invited manager activates password
    expect(data.data.status).toBe("Pending Setup");
    expect(data.data.managerInvite.setupUrl).toContain("/staff/setup-password?token=");
    // Never generate or return plaintext password
    expect(JSON.stringify(data)).not.toContain("passwordPlain");
    expect(mocks.stores.find((s) => s.code === "KOLKATA")).toBeTruthy();

    // Non-Super Admin store listing also rejects unauthorized Salesman
    mocks.staffSession = {
      id: "cashier-patna",
      name: "Patna Salesman",
      role: "POS_CASHIER",
      storeCode: "PATNA",
    };
    const forbiddenList = await listStoresGet();
    expect(forbiddenList.status).toBe(403);
  });

  // ── 2. Store Activation Blocked Until Manager Completes Password Setup ─
  it("prevents activating a store without an active manager and unlocks once manager sets password", async () => {
    mocks.staffSession = { id: "admin-1", name: "Super Admin", role: "SUPER_ADMIN" };
    const placeholder = generateInvitedPasswordPlaceholder();
    const kolkataStore = {
      id: "str-kol",
      code: "KOLKATA",
      name: "Kolkata Branch",
      address: "Sector V",
      city: "Kolkata",
      state: "WB",
      pincode: "700091",
      contactPhone: "9830012345",
      contactEmail: "kol@prayogindia.com",
      status: "Pending Setup",
      isCentralHub: false,
    };
    mocks.stores.push(kolkataStore);
    const invitedManager = {
      id: "mgr-kol-1",
      name: "Anirban Sen",
      username: "anirban_kol",
      email: "anirban@prayogindia.com",
      passwordHash: placeholder,
      role: "STORE_MANAGER",
      storeId: "str-kol",
      status: "SUSPENDED",
    };
    mocks.staffUsers.push(invitedManager);

    // Attempt premature activation before manager activates password
    const failActivateReq = new NextRequest("http://localhost:3000/api/admin/stores/KOLKATA", {
      method: "PATCH",
      body: JSON.stringify({ status: "Operational" }),
    });
    const failRes = await patchStoreById(failActivateReq, {
      params: Promise.resolve({ id: "KOLKATA" }),
    });
    expect(failRes.status).toBe(400);

    // Manager uses single-use invite token to set own password
    const token = await createStaffActionToken({
      staffId: invitedManager.id,
      purpose: "INVITE",
      passwordHash: placeholder,
      storeCode: "KOLKATA",
      role: "STORE_MANAGER",
    });

    const setupReq = new NextRequest("http://localhost:3000/api/staff/auth/setup-password", {
      method: "POST",
      body: JSON.stringify({ token, password: "StrongPassword#2026" }),
    });
    const setupRes = await setupPasswordPost(setupReq);
    const setupData = await setupRes.json();
    expect(setupRes.status).toBe(200);
    expect(setupData.success).toBe(true);
    expect(invitedManager.status).toBe("ACTIVE");

    // Reusing the same invite token MUST fail cleanly (single-use check)
    const reuseReq = new NextRequest("http://localhost:3000/api/staff/auth/setup-password", {
      method: "POST",
      body: JSON.stringify({ token, password: "AnotherPassword#99" }),
    });
    const reuseRes = await setupPasswordPost(reuseReq);
    expect(reuseRes.status).toBe(400);

    // Now activating the store succeeds cleanly
    const okActivateReq = new NextRequest("http://localhost:3000/api/admin/stores/KOLKATA", {
      method: "PATCH",
      body: JSON.stringify({ status: "Operational" }),
    });
    const okRes = await patchStoreById(okActivateReq, {
      params: Promise.resolve({ id: "KOLKATA" }),
    });
    const okData = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okData.data.status).toBe("Operational");
  });

  // ── 3. Secure Authentication & Hardened Login (No Passwordless Bypasses) ─
  it("authenticates Salesman strictly by verified password hash and rejects wrong/legacy bypass passwords", async () => {
    const salesmanPasswordHash = await hashPassword("SalesmanPass!99");
    mocks.staffUsers.push({
      id: "sal-patna-1",
      name: "Ravi Kumar",
      username: "ravi_patna",
      email: "ravi@prayogindia.com",
      passwordHash: salesmanPasswordHash,
      role: "POS_CASHIER",
      storeId: "str-patna",
      status: "ACTIVE",
    });

    // Legacy hardcoded/length bypass MUST fail
    const badLoginReq = new NextRequest("http://localhost:3000/api/staff/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "patna_kiosk", password: "kiosk123" }),
    });
    const badRes = await staffLoginPost(badLoginReq);
    expect(badRes.status).toBe(401);

    // Wrong password on valid user MUST fail
    const wrongPwdReq = new NextRequest("http://localhost:3000/api/staff/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "ravi_patna", password: "wrongpassword" }),
    });
    const wrongRes = await staffLoginPost(wrongPwdReq);
    expect(wrongRes.status).toBe(401);

    // Valid Salesman login succeeds and routes to /walk-in/patna
    const validReq = new NextRequest("http://localhost:3000/api/staff/auth/login", {
      method: "POST",
      body: JSON.stringify({ username: "ravi_patna", password: "SalesmanPass!99" }),
    });
    const validRes = await staffLoginPost(validReq);
    const validData = await validRes.json();
    expect(validRes.status).toBe(200);
    expect(validData.success).toBe(true);
    expect(validData.redirectTo).toBe("/walk-in/patna");
    expect(validData.user.storeCode).toBe("PATNA");
  });

  // ── 4. Cross-Store Security Isolation ──────────────────────────────────
  it("blocks Store Managers and Salesmen from accessing another store's inventory, orders, or reports", async () => {
    mocks.staffSession = {
      id: "mgr-patna",
      name: "Patna Manager",
      role: "STORE_MANAGER",
      storeId: "str-patna",
      storeCode: "PATNA",
    };

    // Accessing PATNA succeeds
    const ownProductsRes = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=PATNA"),
    );
    expect(ownProductsRes.status).toBe(200);
    const ownProducts = await ownProductsRes.json();
    expect(ownProducts.products[0].stock).toBe(20);

    // Accessing RANCHI or DELHI returns strict 403
    const ranchiOrdersRes = await storeOrdersGet(
      new NextRequest("http://localhost:3000/api/store/orders?storeId=RANCHI"),
    );
    expect(ranchiOrdersRes.status).toBe(403);

    const delhiProductsRes = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=DELHI"),
    );
    expect(delhiProductsRes.status).toBe(403);

    const delhiReportsRes = await storeReportsGet(
      new NextRequest("http://localhost:3000/api/store/reports?storeId=DELHI"),
    );
    expect(delhiReportsRes.status).toBe(403);
  });

  // ── 5. Atomic POS Checkout: Store-Isolated Stock, Split Payment, Idempotency & Validation ─
  it("executes atomic POS checkout deducting ONLY the assigned store stock, validates split payments, and prevents duplicates", async () => {
    mocks.staffSession = {
      id: "sal-patna-1",
      name: "Ravi Kumar",
      role: "POS_CASHIER",
      storeId: "str-patna",
      storeCode: "PATNA",
    };

    // 5a. Reject failed transaction
    const failedReq = new NextRequest("http://localhost:3000/api/store/orders", {
      method: "POST",
      body: JSON.stringify({
        storeId: "PATNA",
        items: [{ productId: "prd-arduino-uno", quantity: 2 }],
        paymentMethod: "UPI",
        paymentStatus: "FAILED",
        customer: { name: "Amit", phone: "9876543210" },
      }),
    });
    expect((await storeOrdersPost(failedReq)).status).toBe(400);

    // 5b. Reject mismatched split payment (2 * 550 = 1100; split sum = 800)
    const badSplitReq = new NextRequest("http://localhost:3000/api/store/orders", {
      method: "POST",
      body: JSON.stringify({
        storeId: "PATNA",
        items: [{ productId: "prd-arduino-uno", quantity: 2 }],
        paymentMethod: "SPLIT",
        splitBreakdown: { cash: 500, upi: 300, card: 0, bankTransfer: 0 },
        customer: { name: "Amit", phone: "9876543210" },
      }),
    });
    expect((await storeOrdersPost(badSplitReq)).status).toBe(400);

    // 5c. Reject excessive salesman discount (> 10%)
    const badDiscountReq = new NextRequest("http://localhost:3000/api/store/orders", {
      method: "POST",
      body: JSON.stringify({
        storeId: "PATNA",
        items: [{ productId: "prd-arduino-uno", quantity: 2 }],
        paymentMethod: "CASH",
        discountAmount: 500, // 45% discount — forbidden for Salesman
        customer: { name: "Amit", phone: "9876543210" },
      }),
    });
    expect((await storeOrdersPost(badDiscountReq)).status).toBe(403);

    // 5d. Valid Split Checkout of 2 Arduino Uno at PATNA (20 -> 18) with idempotencyKey
    const idempKey = "KEY-PATNA-TX-001";
    const validSaleReq = new NextRequest("http://localhost:3000/api/store/orders", {
      method: "POST",
      body: JSON.stringify({
        storeId: "PATNA",
        items: [{ productId: "prd-arduino-uno", quantity: 2, price: 1 }], // attempted price tamper ignored!
        paymentMethod: "SPLIT",
        splitBreakdown: { cash: 600, upi: 500, card: 0, bankTransfer: 0 },
        idempotencyKey: idempKey,
        customer: { name: "Amit Sharma", phone: "9876543210" },
      }),
    });

    const saleRes = await storeOrdersPost(validSaleReq);
    const saleData = await saleRes.json();
    expect(saleRes.status).toBe(201);
    expect(saleData.success).toBe(true);
    // Authoritative backend unit price used (2 * 550 = 1100, NOT tampered price 1)
    expect(saleData.data.totalAmount).toBe(1100);
    expect(saleData.data.invoiceNo).toMatch(/^INV-PATN-/);

    // Check store-specific inventory isolation: Patna 20 -> 18, Ranchi 100 unchanged, Delhi 15 unchanged!
    const patnaStock = mocks.storeInventories.find(
      (i) => i.storeId === "str-patna" && i.productId === "prd-arduino-uno",
    )?.quantity;
    const ranchiStock = mocks.storeInventories.find(
      (i) => i.storeId === "str-ranchi" && i.productId === "prd-arduino-uno",
    )?.quantity;
    const delhiStock = mocks.storeInventories.find(
      (i) => i.storeId === "str-delhi" && i.productId === "prd-arduino-uno",
    )?.quantity;

    expect(patnaStock).toBe(18);
    expect(ranchiStock).toBe(100);
    expect(delhiStock).toBe(15);
    expect(mocks.inventoryTransactions.length).toBe(1);
    expect(mocks.inventoryTransactions[0].quantityChange).toBe(-2);

    // 5e. Duplicate request with identical idempotencyKey MUST NOT deduct stock twice
    const dupRes = await storeOrdersPost(
      new NextRequest("http://localhost:3000/api/store/orders", {
        method: "POST",
        body: JSON.stringify({
          storeId: "PATNA",
          items: [{ productId: "prd-arduino-uno", quantity: 2 }],
          paymentMethod: "SPLIT",
          splitBreakdown: { cash: 600, upi: 500, card: 0, bankTransfer: 0 },
          idempotencyKey: idempKey,
          customer: { name: "Amit Sharma", phone: "9876543210" },
        }),
      }),
    );
    const dupData = await dupRes.json();
    expect(dupRes.status).toBe(200);
    expect(dupData.duplicatePrevented).toBe(true);
    expect(
      mocks.storeInventories.find((i) => i.storeId === "str-patna")?.quantity,
    ).toBe(18);

    // 5f. Overselling remaining stock (request 25 when Patna has 18) MUST reject with 409
    const oversellRes = await storeOrdersPost(
      new NextRequest("http://localhost:3000/api/store/orders", {
        method: "POST",
        body: JSON.stringify({
          storeId: "PATNA",
          items: [{ productId: "prd-arduino-uno", quantity: 25 }],
          paymentMethod: "CASH",
          customer: { name: "Over Buyer", phone: "9999988888" },
        }),
      }),
    );
    expect(oversellRes.status).toBe(409);

    // ── 6. Real-DB Reports Scoped Per Store & Consolidated Admin ─────────
    mocks.staffSession = {
      id: "mgr-patna",
      name: "Patna Manager",
      role: "STORE_MANAGER",
      storeId: "str-patna",
      storeCode: "PATNA",
    };

    const patnaReportRes = await storeReportsGet(
      new NextRequest("http://localhost:3000/api/store/reports?storeId=PATNA"),
    );
    const patnaReport = await patnaReportRes.json();
    expect(patnaReportRes.status).toBe(200);
    expect(patnaReport.data.summary.totalRevenue).toBe(1100);
    expect(patnaReport.data.salesmanStats[0].name).toBe("Ravi Kumar");

    // Store Manager hitting Admin Consolidated Reports sees ONLY PATNA in breakdown
    const scopedAdminRep = await (
      await adminReportsGet(new Request("http://localhost:3000/api/admin/reports"))
    ).json();
    expect(Object.keys(scopedAdminRep.storeSalesBreakdown)).toEqual(["PATNA"]);
    expect(scopedAdminRep.storeSalesBreakdown.PATNA.revenue).toBe(1100);

    // Audit trail recorded completed sale
    expect(mocks.auditLogs.length).toBeGreaterThan(0);
  });

  // ── 7. Inter-Store Stock Transfer Workflow & Invoice Cross-Store Isolation ─
  it("enforces store-level transfer approvals, receipt permissions, and invoice access isolation", async () => {
    // Patna Manager requests 5 Arduino Uno from Ranchi Central Hub
    mocks.staffSession = {
      id: "mgr-patna",
      name: "Patna Manager",
      role: "STORE_MANAGER",
      storeId: "str-patna",
      storeCode: "PATNA",
    };

    const reqTransfer = await storeTransferPost(
      new NextRequest("http://localhost:3000/api/store/transfers", {
        method: "POST",
        body: JSON.stringify({
          sourceStoreId: "RANCHI",
          destinationStoreId: "PATNA",
          items: [{ productId: "prd-arduino-uno", quantity: 5 }],
          notes: "Weekly replenishment",
        }),
      }),
    );
    const createdTransfer = await reqTransfer.json();
    expect(reqTransfer.status).toBe(201);
    const transferId = createdTransfer.data.id;

    // Patna Manager cannot mark their own requested transfer APPROVED/IN_TRANSIT (only Source/Admin can dispatch)
    const unauthorizedDispatch = await storeTransferPatch(
      new NextRequest("http://localhost:3000/api/store/transfers", {
        method: "PATCH",
        body: JSON.stringify({ transferId, status: "IN_TRANSIT" }),
      }),
    );
    expect(unauthorizedDispatch.status).toBe(403);

    // Ranchi (Source) approves & dispatches
    mocks.staffSession = {
      id: "mgr-ranchi",
      name: "Ranchi Manager",
      role: "STORE_MANAGER",
      storeId: "str-ranchi",
      storeCode: "RANCHI",
    };
    expect(
      (
        await storeTransferPatch(
          new NextRequest("http://localhost:3000/api/store/transfers", {
            method: "PATCH",
            body: JSON.stringify({ transferId, status: "APPROVED" }),
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await storeTransferPatch(
          new NextRequest("http://localhost:3000/api/store/transfers", {
            method: "PATCH",
            body: JSON.stringify({ transferId, status: "IN_TRANSIT" }),
          }),
        )
      ).status,
    ).toBe(200);

    // Ranchi cannot falsely mark RECEIVED at Patna
    const ranchiReceiveAttempt = await storeTransferPatch(
      new NextRequest("http://localhost:3000/api/store/transfers", {
        method: "PATCH",
        body: JSON.stringify({ transferId, status: "RECEIVED" }),
      }),
    );
    expect(ranchiReceiveAttempt.status).toBe(403);

    // Patna Manager confirms receipt -> Ranchi 100 -> 95, Patna 20 -> 25
    mocks.staffSession = {
      id: "mgr-patna",
      name: "Patna Manager",
      role: "STORE_MANAGER",
      storeId: "str-patna",
      storeCode: "PATNA",
    };
    const receiveOk = await storeTransferPatch(
      new NextRequest("http://localhost:3000/api/store/transfers", {
        method: "PATCH",
        body: JSON.stringify({ transferId, status: "RECEIVED" }),
      }),
    );
    expect(receiveOk.status).toBe(200);
    expect(mocks.storeInventories.find((i) => i.storeId === "str-ranchi")?.quantity).toBe(95);
    expect(mocks.storeInventories.find((i) => i.storeId === "str-patna")?.quantity).toBe(25);

    // Enable DB query path in mocked Vitest environment for invoiceGet
    process.env.DATABASE_URL = process.env.DATABASE_URL || "postgresql://mock:mock@localhost:5432/mock";
    // Seed a Patna walk-in order and test invoice isolation
    const saleRes = await storeOrdersPost(
      new NextRequest("http://localhost:3000/api/store/orders", {
        method: "POST",
        body: JSON.stringify({
          storeId: "PATNA",
          items: [{ productId: "prd-arduino-uno", quantity: 1 }],
          paymentMethod: "CASH",
          customer: { name: "Karan", phone: "9111122222" },
        }),
      }),
    );
    const createdSale = await saleRes.json();
    const orderId = createdSale.data.id;

    // Delhi salesman MUST receive 403 on Patna's invoice
    mocks.staffSession = {
      id: "sal-delhi",
      name: "Delhi Salesman",
      role: "POS_CASHIER",
      storeId: "str-delhi",
      storeCode: "DELHI",
    };
    const crossStoreInv = await invoiceGet(
      new Request(`http://localhost:3000/api/invoices/${orderId}`),
      { params: Promise.resolve({ orderId }) },
    );
    expect(crossStoreInv.status).toBe(403);
  });

  // ── 8. End-to-End Hierarchy: Super Admin -> Store Owner (ID/Pwd) -> Sales Manager (ID/Pwd) -> Separate Store Inventory ─
  it("supports direct ID & password creation from Super Admin to Store Owner to Sales Manager with isolated store inventory", async () => {
    mocks.staffSession = {
      id: "admin-1",
      name: "Super Admin",
      email: "admin@prayogindia.com",
      role: "SUPER_ADMIN",
    };

    // 1. Super Admin creates JAIPUR offline store + sets Store Owner ID & password directly
    const createStoreRes = await createStorePost(
      new NextRequest("http://localhost:3000/api/admin/stores", {
        method: "POST",
        body: JSON.stringify({
          code: "JAIPUR",
          name: "Prayog India Jaipur Store",
          address: "MI Road",
          city: "Jaipur",
          state: "Rajasthan",
          pincode: "302001",
          contactPhone: "+91 98290 12345",
          contactEmail: "jaipur@prayogindia.com",
          managerName: "Vikram Rathore",
          managerUsername: "jaipur_owner",
          managerEmail: "vikram@prayogindia.com",
          managerPassword: "OwnerPass#2026",
        }),
      }),
    );
    const createdStore = await createStoreRes.json();
    expect(createStoreRes.status).toBe(201);
    expect(createdStore.data.code).toBe("JAIPUR");
    expect(createdStore.data.status).toBe("Operational");
    expect(JSON.stringify(createdStore)).not.toContain("OwnerPass#2026");

    // 2. Store Owner logs in immediately with the ID & password Super Admin created
    const ownerLoginRes = await staffLoginPost(
      new NextRequest("http://localhost:3000/api/staff/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: "jaipur_owner",
          password: "OwnerPass#2026",
        }),
      }),
    );
    const ownerLogin = await ownerLoginRes.json();
    expect(ownerLoginRes.status).toBe(200);
    expect(ownerLogin.user.storeCode).toBe("JAIPUR");
    expect(ownerLogin.redirectTo).toBe("/store/dashboard");

    // 3. Store Owner creates a Sales Manager with ID & password strictly for JAIPUR
    mocks.staffSession = ownerLogin.user;
    const createSalesRes = await storeStaffPost(
      new NextRequest("http://localhost:3000/api/store/staff", {
        method: "POST",
        body: JSON.stringify({
          name: "Meena Kumari",
          username: "jaipur_sales_1",
          email: "meena@prayogindia.com",
          phone: "+91 98290 99887",
          role: "POS_CASHIER",
          password: "SalesPass#2026",
          inviteOnly: false,
        }),
      }),
    );
    const createdSales = await createSalesRes.json();
    expect(createSalesRes.status).toBe(201);
    expect(createdSales.data.status).toBe("ACTIVE");
    expect(createdSales.data.storeCode).toBe("JAIPUR");

    // 4. Sales Manager logs in with their ID & password -> routed to /walk-in/jaipur & sees ONLY Jaipur's separate stock
    const salesLoginRes = await staffLoginPost(
      new NextRequest("http://localhost:3000/api/staff/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: "jaipur_sales_1",
          password: "SalesPass#2026",
        }),
      }),
    );
    const salesLogin = await salesLoginRes.json();
    expect(salesLoginRes.status).toBe(200);
    expect(salesLogin.redirectTo).toBe("/walk-in/jaipur");

    // Allocate 7 Arduino Uno specifically to JAIPUR store inventory
    const jaipurInv = mocks.storeInventories.find(
      (i) => i.productId === "prd-arduino-uno" && i.storeId === createdStore.data.id,
    );
    expect(jaipurInv).toBeTruthy();
    if (!jaipurInv) throw new Error("Expected Jaipur inventory record");
    jaipurInv.quantity = 7;
    jaipurInv.availableQuantity = 7;

    mocks.staffSession = salesLogin.user;
    const jaipurPosRes = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=JAIPUR"),
    );
    const jaipurPos = await jaipurPosRes.json();
    expect(jaipurPosRes.status).toBe(200);
    expect(jaipurPos.products[0].stock).toBe(7);

    // Jaipur Sales Manager cannot access Patna or Ranchi inventory
    const deniedPatna = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=PATNA"),
    );
    expect(deniedPatna.status).toBe(403);
  });

  it("10. Unifies canonical catalog attributes (category, name, description, price, features, specs) while keeping store stock separate", async () => {
    mocks.staffSession = {
      id: "staff-patna",
      name: "Patna Cashier",
      username: "patna_pos",
      role: "POS_CASHIER",
      storeCode: "PATNA",
      status: "ACTIVE",
    };

    const patnaRes = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=PATNA"),
    );
    const patnaJson = await patnaRes.json();
    expect(patnaRes.status).toBe(200);
    expect(patnaJson.categories).toContain("Microcontrollers");
    expect(patnaJson.products[0]).toMatchObject({
      name: "Arduino Uno R3 Board",
      description: "ATmega328P Dev Board",
      price: 550,
      mrp: 699,
      categoryName: "Microcontrollers",
      specifications: { MCU: "ATmega328P", Voltage: "5V" },
      features: ["USB-B Programming", "14 Digital I/O"],
      applications: ["Robotics Prototyping", "STEM Labs"],
      stock: 20,
    });

    mocks.staffSession = {
      id: "staff-ranchi",
      name: "Ranchi Cashier",
      username: "ranchi_pos",
      role: "POS_CASHIER",
      storeCode: "RANCHI",
      status: "ACTIVE",
    };

    const ranchiRes = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=RANCHI"),
    );
    const ranchiJson = await ranchiRes.json();
    expect(ranchiRes.status).toBe(200);
    expect(ranchiJson.products[0].name).toBe(patnaJson.products[0].name);
    expect(ranchiJson.products[0].description).toBe(patnaJson.products[0].description);
    expect(ranchiJson.products[0].price).toBe(patnaJson.products[0].price);
    expect(ranchiJson.products[0].categoryName).toBe(patnaJson.products[0].categoryName);
    // Stock remains strictly store-specific (100 in Ranchi vs 20 in Patna)
    expect(ranchiJson.products[0].stock).toBe(100);
  });

  it("11. Resolves parent categories vs subcategories consistently across Website, App, Admin, and POS without flat duplicates", async () => {
    // Child subcategory or legacy category string automatically normalizes to Parent + Subcategory
    expect(resolveCanonicalCategoryPair("Arduino")).toEqual({
      categoryName: "Development Boards",
      categorySlug: "development-boards",
      subcategory: "Arduino",
    });
    expect(
      resolveCanonicalCategoryPair("Resistors", "", {
        name: "Electronic Components",
        slug: "electronic-components",
      }),
    ).toEqual({
      categoryName: "Electronic Components",
      categorySlug: "electronic-components",
      subcategory: "Resistors",
    });

    // Tree builder never exposes child subcategories as top-level categories
    const tree = buildCanonicalCategoryTree([
      { id: "c1", name: "Development Boards", slug: "development-boards", parentId: null },
      { id: "c2", name: "Arduino", slug: "arduino", parentId: "c1" },
      { id: "c3", name: "ESC", slug: "esc", parentId: null },
    ]);
    const topNames = tree.map((c) => c.name);
    expect(topNames).toContain("Development Boards");
    expect(topNames).toContain("Drone Technology");
    expect(topNames).not.toContain("Arduino");
    expect(topNames).not.toContain("ESC");

    // Simulate a legacy product whose DB category pointed directly to child "Arduino"
    mocks.products.push({
      id: "prd-uno-legacy-child",
      name: "Arduino Nano Legacy Child Link",
      slug: "arduino-nano-legacy",
      sku: "PRG-NANO-01",
      description: "ATmega328P Compact Board",
      price: 390,
      mrp: 499,
      gstRate: 18,
      brand: "Arduino",
      specifications: {},
      features: ["Mini-USB"],
      applications: ["STEM"],
      tags: [],
      variants: [],
      category: {
        id: "c2",
        name: "Arduino",
        slug: "arduino",
        parentId: "c1",
        parent: { id: "c1", name: "Development Boards", slug: "development-boards" },
      },
      images: [{ id: "img-nano", imageUrl: "/images/nano.png", altText: "Nano", sortOrder: 0 }],
    });

    mocks.staffSession = {
      id: "staff-patna",
      name: "Patna Cashier",
      username: "patna_pos",
      role: "POS_CASHIER",
      storeCode: "PATNA",
      status: "ACTIVE",
    };

    const res = await posProductsGet(
      new NextRequest("http://localhost:3000/api/pos/products?storeId=PATNA"),
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.categories).not.toContain("Arduino");
    expect(json.categories).toContain("Development Boards");

    const normalizedProd = json.products.find((p: { id: string }) => p.id === "prd-uno-legacy-child");
    expect(normalizedProd).toBeTruthy();
    expect(normalizedProd.categoryName).toBe("Development Boards");
    expect(normalizedProd.subcategory).toBe("Arduino");

    const devBoardsNode = json.categoryTree.find(
      (c: { name: string }) => c.name === "Development Boards",
    );
    expect(devBoardsNode.subcategories.some((s: { name: string }) => s.name === "Arduino")).toBe(true);
  });
});
