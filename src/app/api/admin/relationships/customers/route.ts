import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { getSecurityHeaders } from "@/lib/security";

export interface B2BCustomerProductSummary {
  productName: string;
  productSku: string;
  timesOrdered: number;
  totalQuantity: number;
  totalAmount: number;
}

export interface B2BCustomerOrderRecord {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  totalAmount: number;
  shippingAddress: string;
  invoiceNumber: string | null;
  items: Array<{
    productName: string;
    productSku: string;
    quantity: number;
    price: number;
  }>;
}

export interface B2BCustomerPurchaseProfile {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  gstin: string | null;
  totalPurchases: number;
  totalUnits: number;
  totalSpent: number;
  paidAmount: number;
  pendingAmount: number;
  avgOrderValue: number;
  firstPurchaseDate: string | null;
  lastPurchaseDate: string | null;
  productsPurchased: B2BCustomerProductSummary[];
  orders: B2BCustomerOrderRecord[];
}

// GET /api/admin/relationships/customers — Complete purchase history per B2B customer
export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff =
    (await getAuthenticatedStaff()) || (await getAuthenticatedAdmin());

  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403, headers },
    );
  }

  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  if (!isDatabaseAvailable()) {
    return NextResponse.json(
      { success: true, data: { customers: [], summary: { totalCustomers: 0, repeatCustomers: 0, totalOrders: 0, totalSpend: 0, totalUnits: 0 } } },
      { headers },
    );
  }

  try {
    const [b2bOrders, b2bCompanies] = await Promise.all([
      db.order.findMany({
        where: {
          OR: [
            { customerType: "B2B" },
            { user: { customerType: "B2B" } },
            { user: { companyName: { not: null } } },
          ],
        },
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              phone: true,
              companyName: true,
              gstin: true,
            },
          },
          items: {
            select: {
              productName: true,
              productSku: true,
              quantity: true,
              price: true,
            },
          },
          invoice: {
            select: {
              invoiceNumber: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      db.b2BCompany.findMany({
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          gstin: true,
          contacts: {
            where: { isPrimary: true },
            select: { name: true, phone: true, email: true },
            take: 1,
          },
        },
        take: 200,
      }),
    ]);

    const customerMap = new Map<string, B2BCustomerPurchaseProfile>();

    const getGroupKey = (
      companyName?: string | null,
      email?: string | null,
      userId?: string | null,
    ) => {
      if (companyName && companyName.trim()) {
        return `company:${companyName.trim().toLowerCase()}`;
      }
      if (email && email.trim()) {
        return `email:${email.trim().toLowerCase()}`;
      }
      return `user:${userId || "unknown"}`;
    };

    // Seed with registered B2B companies so accounts with 0 orders also appear cleanly if needed
    for (const comp of b2bCompanies) {
      const key = getGroupKey(comp.name, comp.email, comp.id);
      const primary = comp.contacts[0];
      customerMap.set(key, {
        id: comp.id,
        companyName: comp.name,
        contactName: primary?.name || "Procurement Contact",
        email: comp.email || primary?.email || "",
        phone: comp.phone || primary?.phone || "",
        gstin: comp.gstin || null,
        totalPurchases: 0,
        totalUnits: 0,
        totalSpent: 0,
        paidAmount: 0,
        pendingAmount: 0,
        avgOrderValue: 0,
        firstPurchaseDate: null,
        lastPurchaseDate: null,
        productsPurchased: [],
        orders: [],
      });
    }

    // Aggregate all B2B orders into customer profiles
    for (const ord of b2bOrders) {
      const compName = ord.user?.companyName?.trim() || "";
      const email = ord.user?.email?.trim() || "";
      const keyByCompany = compName
        ? `company:${compName.toLowerCase()}`
        : null;
      const keyByEmail = email ? `email:${email.toLowerCase()}` : null;

      let existing =
        (keyByCompany ? customerMap.get(keyByCompany) : undefined) ||
        (keyByEmail ? customerMap.get(keyByEmail) : undefined);

      if (!existing && email) {
        // Match company by email if companyName differed
        for (const profile of customerMap.values()) {
          if (profile.email && profile.email.toLowerCase() === email.toLowerCase()) {
            existing = profile;
            break;
          }
        }
      }

      if (!existing) {
        const fallbackKey = getGroupKey(compName, email, ord.userId);
        existing = {
          id: ord.user?.id || ord.id,
          companyName: compName || ord.user?.name || "B2B Customer",
          contactName: ord.user?.name || "Customer",
          email,
          phone: ord.user?.phone || "",
          gstin: ord.user?.gstin || null,
          totalPurchases: 0,
          totalUnits: 0,
          totalSpent: 0,
          paidAmount: 0,
          pendingAmount: 0,
          avgOrderValue: 0,
          firstPurchaseDate: null,
          lastPurchaseDate: null,
          productsPurchased: [],
          orders: [],
        };
        customerMap.set(fallbackKey, existing);
      }

      existing.totalPurchases += 1;
      existing.totalSpent += ord.totalAmount || 0;
      if (ord.paymentStatus === "PAID") {
        existing.paidAmount += ord.totalAmount || 0;
      } else {
        existing.pendingAmount += ord.totalAmount || 0;
      }

      const ordDateIso = ord.createdAt.toISOString();
      if (!existing.lastPurchaseDate || ordDateIso > existing.lastPurchaseDate) {
        existing.lastPurchaseDate = ordDateIso;
      }
      if (!existing.firstPurchaseDate || ordDateIso < existing.firstPurchaseDate) {
        existing.firstPurchaseDate = ordDateIso;
      }

      for (const it of ord.items) {
        existing.totalUnits += it.quantity || 1;
      }

      existing.orders.push({
        id: ord.id,
        orderNumber: ord.orderNumber,
        createdAt: ordDateIso,
        status: ord.status,
        paymentStatus: ord.paymentStatus,
        paymentMethod: ord.paymentMethod || "bank_transfer",
        totalAmount: ord.totalAmount || 0,
        shippingAddress: ord.shippingAddress || "",
        invoiceNumber: ord.invoice?.invoiceNumber || null,
        items: ord.items.map((it) => ({
          productName: it.productName,
          productSku: it.productSku,
          quantity: it.quantity,
          price: it.price,
        })),
      });
    }

    // Build per-product aggregation & averages
    let customers = Array.from(customerMap.values()).map((cust) => {
      const prodMap = new Map<string, B2BCustomerProductSummary>();
      for (const ord of cust.orders) {
        const seenInOrder = new Set<string>();
        for (const it of ord.items) {
          const pKey = `${it.productSku || ""}:${it.productName}`.toLowerCase();
          const current = prodMap.get(pKey) || {
            productName: it.productName,
            productSku: it.productSku || "N/A",
            timesOrdered: 0,
            totalQuantity: 0,
            totalAmount: 0,
          };
          if (!seenInOrder.has(pKey)) {
            current.timesOrdered += 1;
            seenInOrder.add(pKey);
          }
          current.totalQuantity += it.quantity || 1;
          current.totalAmount += (it.price || 0) * (it.quantity || 1);
          prodMap.set(pKey, current);
        }
      }

      const productsPurchased = Array.from(prodMap.values()).sort(
        (a, b) => b.totalQuantity - a.totalQuantity,
      );

      return {
        ...cust,
        avgOrderValue:
          cust.totalPurchases > 0
            ? Math.round(cust.totalSpent / cust.totalPurchases)
            : 0,
        productsPurchased,
      };
    });

    if (search) {
      customers = customers.filter(
        (c) =>
          c.companyName.toLowerCase().includes(search) ||
          c.contactName.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search) ||
          c.phone.toLowerCase().includes(search) ||
          (c.gstin && c.gstin.toLowerCase().includes(search)) ||
          c.productsPurchased.some(
            (p) =>
              p.productName.toLowerCase().includes(search) ||
              p.productSku.toLowerCase().includes(search),
          ),
      );
    }

    customers.sort((a, b) => b.totalSpent - a.totalSpent);

    const summary = {
      totalCustomers: customers.length,
      repeatCustomers: customers.filter((c) => c.totalPurchases > 1).length,
      totalOrders: customers.reduce((s, c) => s + c.totalPurchases, 0),
      totalSpend: customers.reduce((s, c) => s + c.totalSpent, 0),
      totalUnits: customers.reduce((s, c) => s + c.totalUnits, 0),
    };

    return NextResponse.json(
      { success: true, data: { customers, summary } },
      { headers },
    );
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Failed to load B2B customer purchase history",
      },
      { status: 500, headers },
    );
  }
}
