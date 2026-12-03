
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { MOCK_CUSTOMER_ORDERS, getOrderTimestamp } from "@/data/accountData";
import { extractOrderStoreCode, formatStoreBranchLabel } from "@/lib/storeOrderUtils";

interface MockAdminOrderItem {
  name?: string;
  productName?: string;
  sku?: string;
  productSku?: string;
  quantity?: number;
  price?: number;
  [key: string]: unknown;
}

interface MockAdminOrderRow {
  status?: string;
  orderSource?: string;
  orderNumber?: string;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  awbNumber?: string;
  createdAt?: string | number | Date;
  user?: { name?: string | null; email?: string | null; phone?: string | null } | null;
  items?: MockAdminOrderItem[];
  [key: string]: unknown;
}

// GET /api/admin/orders - List All Orders for Super Admin Management
export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const channel = searchParams.get("channel"); // 'all' | 'WEBSITE' | 'MOBILE_APP' | 'WALK_IN'
  const searchParam = searchParams.get("search")?.trim();
  const dateFilter = searchParams.get("dateFilter"); // 'all' | 'today' | 'yesterday' | 'last_7_days' | 'last_30_days' | 'this_month' | 'custom'
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    200,
    Math.max(1, parseInt(searchParams.get("limit") || "100", 10)),
  );

  if (isDatabaseAvailable()) {
    try {
      const where: Prisma.OrderWhereInput = {};
      if (status && status !== "all") {
        where.status = status as Prisma.EnumOrderStatusFilter | undefined;
      }

      if (channel && channel !== "all") {
        if (channel === "MOBILE_APP") {
          where.OR = [
            { orderNumber: { contains: "APP" } },
            { paymentMethod: { contains: "Mobile", mode: "insensitive" } },
          ];
        } else if (channel === "B2B_QUOTATION") {
          where.OR = [
            { quotationId: { not: null } },
            { customerType: "B2B" },
          ];
        } else if (channel === "WALK_IN") {
          where.OR = [
            { customerType: "WALK_IN" },
            { orderNumber: { contains: "POS" } },
            { orderNumber: { contains: "WALK" } },
            { orderNumber: { startsWith: "WI-" } },
            { orderNumber: { startsWith: "ORD-PATNA" } },
            { orderNumber: { startsWith: "ORD-RANCHI" } },
            { orderNumber: { startsWith: "ORD-DELHI" } },
            { shippingAddress: { contains: "Walk-in" } },
            { shippingAddress: { contains: "Store" } },
          ];
        } else if (channel === "WEBSITE") {
          where.NOT = [
            { orderNumber: { contains: "APP" } },
            { orderNumber: { contains: "POS" } },
            { orderNumber: { contains: "WALK" } },
            { orderNumber: { startsWith: "WI-" } },
            { orderNumber: { startsWith: "ORD-PATNA" } },
            { orderNumber: { startsWith: "ORD-RANCHI" } },
            { orderNumber: { startsWith: "ORD-DELHI" } },
            { paymentMethod: { contains: "Mobile", mode: "insensitive" } },
            { quotationId: { not: null } },
            { customerType: "B2B" },
            { customerType: "WALK_IN" },
          ];
        }
      }

      if (searchParam) {
      const cleanSearch = searchParam.replace(/^#/, "").trim();

      // Detect order number pattern queries (PRG-, WI-, QUO-, B2B-, ORD-, 4+ digit order suffixes)
      // When an order number pattern is typed, ONLY match the orderNumber field.
      const is10DigitPhone = /^(?:\+?91)?([6-9]\d{9})$/.test(cleanSearch.replace(/[\s()-]/g, ""));
      const isOrderNumPattern =
        !is10DigitPhone && (
          /^(prg|wi|quo|b2b|ord|app|pos|pi)/i.test(cleanSearch) ||
          /^[a-z0-9]+-[a-z0-9]+/i.test(cleanSearch) ||
          /^\d{4,8}$/.test(cleanSearch)
        );

      let searchConditions: Prisma.OrderWhereInput[];
      if (isOrderNumPattern) {
        // Strict order-number-only search — prevents WI-* from appearing in PRG-* results
        searchConditions = [
          { orderNumber: { contains: cleanSearch, mode: "insensitive" } },
        ];
      } else {
        const isNumericQuery = /^[0-9+\s()-]+$/.test(searchParam.trim());
        searchConditions = [
          { orderNumber: { contains: cleanSearch, mode: Prisma.QueryMode.insensitive } },
          { user: { name: { contains: searchParam, mode: Prisma.QueryMode.insensitive } } },
          { user: { email: { contains: searchParam, mode: Prisma.QueryMode.insensitive } } },
          ...(isNumericQuery ? [{ user: { phone: { contains: searchParam, mode: Prisma.QueryMode.insensitive } } }] : []),
          { shippingAddress: { contains: searchParam, mode: Prisma.QueryMode.insensitive } },
          { shipment: { trackingNumber: { contains: cleanSearch, mode: Prisma.QueryMode.insensitive } } },
          { quotation: { quoteNumber: { contains: cleanSearch, mode: Prisma.QueryMode.insensitive } } },
          { invoice: { invoiceNumber: { contains: cleanSearch, mode: Prisma.QueryMode.insensitive } } },
          { items: { some: { productName: { contains: searchParam, mode: Prisma.QueryMode.insensitive } } } },
          { items: { some: { productSku: { contains: cleanSearch, mode: Prisma.QueryMode.insensitive } } } },
        ];
      }
        if (where.OR) {
          where.AND = [{ OR: where.OR }, { OR: searchConditions }];
          delete where.OR;
        } else {
          where.OR = searchConditions;
        }
      }

      if (dateFilter && dateFilter !== "all") {
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const ONE_DAY_MS = 24 * 60 * 60 * 1000;

        if (dateFilter === "today") {
          where.createdAt = { gte: todayStart };
        } else if (dateFilter === "yesterday") {
          where.createdAt = {
            gte: new Date(todayStart.getTime() - ONE_DAY_MS),
            lt: todayStart,
          };
        } else if (dateFilter === "last_7_days") {
          where.createdAt = {
            gte: new Date(todayStart.getTime() - 6 * ONE_DAY_MS),
          };
        } else if (dateFilter === "last_30_days") {
          where.createdAt = {
            gte: new Date(todayStart.getTime() - 29 * ONE_DAY_MS),
          };
        } else if (dateFilter === "this_month") {
          where.createdAt = {
            gte: new Date(now.getFullYear(), now.getMonth(), 1),
          };
        } else if (dateFilter === "custom") {
          const dateRange: Prisma.DateTimeFilter = {};
          if (startDate) {
            const s = new Date(startDate + "T00:00:00");
            if (!isNaN(s.getTime())) dateRange.gte = s;
          }
          if (endDate) {
            const e = new Date(endDate + "T23:59:59.999");
            if (!isNaN(e.getTime())) dateRange.lte = e;
          }
          if (dateRange.gte || dateRange.lte) {
            where.createdAt = dateRange;
          }
        }
      }

      const [items, total, stores] = await Promise.all([
        db.order.findMany({
          where,
          include: {
            user: {
              select: { id: true, name: true, email: true, phone: true, companyName: true },
            },
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    weight: true,
                    tags: true,
                  },
                },
              },
            },
            shipment: true,
            quotation: {
              select: { id: true, quoteNumber: true, companyName: true },
            },
            invoice: {
              select: { id: true, invoiceNumber: true },
            },
            payment: true,
          },
          orderBy: { createdAt: "desc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
        db.order.count({ where }),
        db.store
          .findMany({ select: { code: true, name: true } })
          .catch(() => [] as Array<{ code: string; name: string }>),
      ]);

      const storeNameByCode = new Map(
        stores.map((s) => [s.code.toUpperCase(), s.name]),
      );

      const enrichedItems = items.map((ord) => {
        const ordMeta = ord as typeof ord & {
          orderSource?: string;
          channel?: string;
        };
        const isMobileApp =
          ord.orderNumber?.includes("APP") ||
          ord.paymentMethod?.toLowerCase().includes("mobile") ||
          ordMeta.orderSource === "MOBILE_APP" ||
          ordMeta.channel === "MOBILE_APP";

        const isB2B = Boolean(ord.quotationId || ord.customerType === "B2B");
        const isWalkIn =
          ord.customerType === "WALK_IN" ||
          ordMeta.orderSource === "WALK_IN" ||
          ordMeta.channel === "WALK_IN" ||
          ord.orderNumber?.includes("POS") ||
          ord.orderNumber?.includes("WALK") ||
          ord.orderNumber?.startsWith("WI-") ||
          ord.orderNumber?.startsWith("ORD-PATNA") ||
          ord.orderNumber?.startsWith("ORD-RANCHI") ||
          ord.orderNumber?.startsWith("ORD-DELHI") ||
          ord.shippingAddress?.toLowerCase().includes("walk-in") ||
          ord.shippingAddress?.toLowerCase().includes("store");

        const orderSource = isMobileApp
          ? "MOBILE_APP"
          : isB2B
            ? "B2B_QUOTATION"
            : isWalkIn
              ? "WALK_IN"
              : "WEBSITE";

        const channelName = isMobileApp
          ? "Prayog Mobile App"
          : isB2B
            ? "Institutional B2B Quote"
            : isWalkIn
              ? "Store Walk-in POS"
              : "Prayog Website Store";

        const mappedItems = (ord.items || []).map((i) => {
          const itemMeta = i as typeof i & { name?: string; qty?: number };
          const prodWeight = Number(i.product?.weight) > 0 ? Number(i.product?.weight) : 250;
          const name = i.productName || itemMeta.name || i.product?.name || "Product Item";
          const tags = (i.product?.tags || []).map((t: string) => t.toLowerCase());
          const isRestricted =
            tags.some((t: string) => t.includes("battery") || t.includes("lipo") || t.includes("haz")) ||
            name.toLowerCase().includes("battery") ||
            name.toLowerCase().includes("lipo") ||
            name.toLowerCase().includes("li-ion") ||
            name.toLowerCase().includes("chemical");

          return {
            ...i,
            qty: itemMeta.qty,
            name,
            weightGrams: prodWeight,
            isRestricted,
          };
        });

        const hasRestrictedItem =
          mappedItems.some((i) => i.isRestricted) || false;

        const totalCalculatedItemsWeightGm = mappedItems.reduce((sum: number, it) => {
          return sum + (it.weightGrams || 250) * (Number(it.quantity || it.qty) || 1);
        }, 0);

        const weightGm =
          totalCalculatedItemsWeightGm > 0
            ? Math.round(totalCalculatedItemsWeightGm)
            : ord.shipment?.weightKg
            ? Math.round(ord.shipment.weightKg * 1000)
            : 500;

        const rawCourier = ord.shipment?.courierName || "";
        const isAir =
          rawCourier.toLowerCase().includes("air") ||
          rawCourier.toLowerCase().includes("bluedart") ||
          ord.shippingAddress?.toLowerCase().includes("air");
        const isStorePickup =
          isWalkIn ||
          rawCourier.toLowerCase().includes("pickup") ||
          rawCourier.toLowerCase().includes("store") ||
          ord.shippingAddress?.toLowerCase().includes("store") ||
          ord.shippingAddress?.toLowerCase().includes("walk-in");
        const isLocalFleet =
          rawCourier.toLowerCase().includes("fleet") ||
          rawCourier.toLowerCase().includes("ranchi") ||
          rawCourier.toLowerCase().includes("local");

        let courierProvider = rawCourier || "Delhivery Surface";
        let freightMode = "Surface Express";
        let awbNumber = isWalkIn
          ? "Counter Handover"
          : ord.shipment?.trackingNumber || "PENDING AWB";

        if (isStorePickup) {
          courierProvider = rawCourier || "In-Store Fulfillment";
          freightMode = "Store Handover";
          awbNumber = "Counter Handover";
        } else if (isAir) {
          courierProvider = rawCourier || "BlueDart Air Express";
          freightMode = "Air Priority Express";
        } else if (isLocalFleet) {
          courierProvider = rawCourier || "Prayog Express Fleet";
          freightMode = "Local Hub Express";
          if (!ord.shipment?.trackingNumber || ord.shipment.trackingNumber === "PENDING AWB") {
            awbNumber = "LOCAL-FLEET-RCH";
          }
        } else {
          courierProvider = rawCourier || "Delhivery Surface";
          freightMode = "Surface Express";
        }

        const resolvedStoreCode = extractOrderStoreCode(ord);
        const resolvedStoreName = resolvedStoreCode
          ? storeNameByCode.get(resolvedStoreCode) ||
            formatStoreBranchLabel(resolvedStoreCode)
          : null;
        const gatewayResp = ord.payment?.gatewayResponse as
          | { salesExecutive?: string | null }
          | null
          | undefined;
        const salesExecutive =
          ord.payment?.verifiedByStaffName ||
          gatewayResp?.salesExecutive ||
          null;

        return {
          ...ord,
          items: mappedItems,
          orderSource,
          channelName,
          storeCode: resolvedStoreCode,
          storeName: resolvedStoreName,
          salesExecutive,
          awbNumber,
          courierProvider,
          weightGm,
          freightMode,
          hasRestrictedItem,
          deliveryStatus:
            ord.shipment?.status ||
            (ord.status ? String(ord.status).replace(/_/g, " ") : "Order Placed"),
          trackingStatus: ord.shipment?.estimatedDelivery
            ? `Est. ${ord.shipment.estimatedDelivery}`
            : "Ready for Dispatch",
        };
      });

      return NextResponse.json({
        success: true,
        data: {
          items: enrichedItems,
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    } catch (error: unknown) {
      return NextResponse.json(
        {
          success: false,
          message: error instanceof Error ? error.message : "Database error",
        },
        { status: 500 },
      );
    }
  }

  // Enriched Super Admin Order Feed with Website & Mobile App & Walk-in Channels
  const enrichedOrders: MockAdminOrderRow[] = [
    {
      id: "ord-web-8841",
      orderNumber: "PRG-WEB-2026-8841",
      user: {
        name: "Dr. Amitabh Verma",
        email: "amitabh.verma@iitb.ac.in",
        phone: "+91 98112 34567",
      },
      totalAmount: 18450,
      shippingAddress:
        "Department of Electrical Engineering, IIT Bombay, Powai, Mumbai - 400076",
      status: "PROCESSING",
      orderSource: "WEBSITE",
      channelName: "Prayog Website Store",
      paymentMethod: "UPI / Razorpay",
      isPaid: true,
      items: [
        { name: "STM32 Nucleo Development Board", quantity: 3, price: 4200 },
        { name: "High Precision Lidar Sensor Kit", quantity: 1, price: 5850 },
      ],
      createdAt: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
    },
    {
      id: "ord-app-9920",
      orderNumber: "PRG-APP-2026-9920",
      user: {
        name: "Pooja Hegde",
        email: "pooja.iot.dev@gmail.com",
        phone: "+91 97410 88219",
      },
      totalAmount: 6840,
      shippingAddress:
        "Flat 402, Green Glen Layout, Bellandur, Bengaluru, Karnataka - 560103",
      status: "SHIPPED",
      orderSource: "MOBILE_APP",
      channelName: "Prayog Mobile App",
      paymentMethod: "Credit Card",
      isPaid: true,
      items: [
        { name: "ESP32-S3 AI Development Kit", quantity: 2, price: 2400 },
        {
          name: "OLED Display 0.96 inch I2C (Pack of 4)",
          quantity: 1,
          price: 2040,
        },
      ],
      createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    },
    {
      id: "ord-web-8839",
      orderNumber: "PRG-WEB-2026-8839",
      user: {
        name: "Kunal Singhania",
        email: "kunal.singhania@delhi-tech.edu",
        phone: "+91 98991 22340",
      },
      totalAmount: 32400,
      shippingAddress:
        "Hostel 4, Room 210, Delhi Technological University, Shahbad Daulatpur, Delhi - 110042",
      status: "PAYMENT_CONFIRMED",
      orderSource: "WEBSITE",
      channelName: "Prayog Website Store",
      paymentMethod: "Net Banking (HDFC)",
      isPaid: true,
      items: [
        {
          name: "Pixhawk 4 Autopilot Flight Controller",
          quantity: 1,
          price: 28500,
        },
        { name: "Telemetry Radio Set 433MHz", quantity: 1, price: 3900 },
      ],
      createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: "ord-app-9915",
      orderNumber: "PRG-APP-2026-9915",
      user: {
        name: "Rohan Deshmukh",
        email: "rohan.robotics@pune.ac.in",
        phone: "+91 94220 11984",
      },
      totalAmount: 4950,
      shippingAddress: "Shivajinagar, Model Colony, Pune, Maharashtra - 411016",
      status: "ORDER_PLACED",
      orderSource: "MOBILE_APP",
      channelName: "Prayog Mobile App",
      paymentMethod: "UPI (PhonePe)",
      isPaid: true,
      items: [
        {
          name: "Arduino Nano V3 with Type-C (Pack of 5)",
          quantity: 1,
          price: 2950,
        },
        { name: "SG90 Micro Servo Motors (10pcs)", quantity: 1, price: 2000 },
      ],
      createdAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    },
    {
      id: "ord-walk-3101",
      orderNumber: "PRG-POS-RANCHI-3101",
      user: {
        name: "Abhinav Singh",
        email: "abhinav.singh@gmail.com",
        phone: "+91 98351 44210",
      },
      customerName: "Abhinav Singh",
      customerPhone: "+91 98351 44210",
      totalAmount: 4850,
      shippingAddress: "Ranchi Central Hub · In-Store Counter Pickup",
      status: "DELIVERED",
      orderSource: "WALK_IN",
      channelName: "Store Walk-in POS",
      paymentMethod: "Store Counter UPI",
      paymentStatus: "PAID",
      isPaid: true,
      awbNumber: "Counter Handover",
      courierProvider: "In-Store Fulfillment",
      freightMode: "Store Handover",
      weightGm: 450,
      items: [
        { name: "Arduino Uno R3 Official Rev3 Board", quantity: 2, price: 1499 },
        { name: "Tower Pro SG90 9g Micro Servo Motor", quantity: 4, price: 189 },
        { name: "HC-SR04 Ultrasonic Distance Sensor", quantity: 2, price: 120 },
      ],
      createdAt: new Date(Date.now() - 35 * 60 * 1000).toISOString(),
    },
    {
      id: "ord-walk-3102",
      orderNumber: "PRG-POS-PATNA-3102",
      user: {
        name: "Ramesh Sharma",
        email: "ramesh.patna.stem@gmail.com",
        phone: "+91 94312 88450",
      },
      customerName: "Ramesh Sharma",
      customerPhone: "+91 94312 88450",
      totalAmount: 12450,
      shippingAddress: "Patna STEM & Robotics Branch · In-Store Counter Pickup",
      status: "DELIVERED",
      orderSource: "WALK_IN",
      channelName: "Store Walk-in POS",
      paymentMethod: "Cash Counter",
      paymentStatus: "PAID",
      isPaid: true,
      awbNumber: "Counter Handover",
      courierProvider: "In-Store Fulfillment",
      freightMode: "Store Handover",
      weightGm: 650,
      items: [
        { name: "Raspberry Pi 4 Model B (4GB RAM)", quantity: 1, price: 7850 },
        { name: "ESP32 Development Board (Wi-Fi + Bluetooth)", quantity: 5, price: 499 },
        { name: "Raspberry Pi 4 Official Power Supply 15.3W", quantity: 1, price: 950 },
      ],
      createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      id: "ord-walk-3103",
      orderNumber: "PRG-POS-DELHI-3103",
      user: {
        name: "Devendra Mehra",
        email: "d.mehra@delhi-robotics.org",
        phone: "+91 98110 55219",
      },
      customerName: "Devendra Mehra",
      customerPhone: "+91 98110 55219",
      totalAmount: 9200,
      shippingAddress: "Delhi NCR Innovation Center · In-Store Counter Pickup",
      status: "DELIVERED",
      orderSource: "WALK_IN",
      channelName: "Store Walk-in POS",
      paymentMethod: "Store Counter UPI",
      paymentStatus: "PAID",
      isPaid: true,
      awbNumber: "Counter Handover",
      courierProvider: "In-Store Fulfillment",
      freightMode: "Store Handover",
      weightGm: 1200,
      items: [
        { name: "4-DOF Acrylic Robotic Arm Manipulator Kit", quantity: 2, price: 2499 },
        { name: "12V 2A DC Power Adapter for Arduino", quantity: 2, price: 350 },
        { name: "L298N Dual H-Bridge Motor Driver Module", quantity: 4, price: 175 },
      ],
      createdAt: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    },
    ...MOCK_CUSTOMER_ORDERS.map((o) => ({
      ...o,
      orderSource: "WEBSITE",
      channelName: "Prayog Website Store",
    })),
  ];

  const filtered = enrichedOrders.filter((o: MockAdminOrderRow) => {
    if (status && status !== "all" && o.status !== status) return false;
    if (channel && channel !== "all" && o.orderSource !== channel) return false;

    if (searchParam) {
      const q = searchParam.toLowerCase().trim();
      const qClean = q.replace(/^#/, "");
      const num = String(o.orderNumber || "").toLowerCase();

      // Direct prefix isolation: PRG searches never match WI orders; WI searches never match PRG orders
      if (qClean.startsWith("prg") && num.startsWith("wi-")) return false;
      if (qClean.startsWith("wi") && num.startsWith("prg-")) return false;

      // Order number match always checked first
      const numMatch = num.includes(qClean) || num.includes(q);
      if (numMatch) return true;

      // Strict mode: if query is an order number pattern, ONLY match orderNumber
      const is10DigitPhone = /^(?:\+?91)?([6-9]\d{9})$/.test(qClean.replace(/[\s()-]/g, ""));
      const isOrderNumPattern =
        !is10DigitPhone && (
          /^(prg|wi|quo|b2b|ord|app|pos|pi)/i.test(qClean) ||
          /^[a-z0-9]+-[a-z0-9]+/i.test(qClean) ||
          /^\d{4,8}$/.test(qClean)
        );
      if (isOrderNumPattern) return false;

      const name = String(o.customerName || o.user?.name || "").toLowerCase();
      const email = String(o.customerEmail || o.user?.email || "").toLowerCase();
      const phone = String(o.customerPhone || o.user?.phone || "").replace(/\D/g, "");
      const isNumericQuery = /^[0-9+\s()-]+$/.test(searchParam.trim());
      const qDigits = q.replace(/\D/g, "");
      const awb = String(o.awbNumber || "").toLowerCase();
      const itemsMatch = Array.isArray(o.items) && o.items.some((i: MockAdminOrderItem) =>
        String(i.name || i.productName || "").toLowerCase().includes(q) ||
        String(i.sku || i.productSku || "").toLowerCase().includes(qClean)
      );

      const matches =
        name.includes(q) ||
        email.includes(q) ||
        (isNumericQuery && qDigits.length >= 4 && phone.includes(qDigits)) ||
        awb.includes(q) ||
        itemsMatch;

      if (!matches) return false;
    }

    if (dateFilter && dateFilter !== "all") {
      const ts = getOrderTimestamp(o);
      if (ts > 0) {
        const ordDate = new Date(ts);
        const now = new Date();
        const ordDay = new Date(ordDate.getFullYear(), ordDate.getMonth(), ordDate.getDate()).getTime();
        const todayDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
        const ONE_DAY_MS = 24 * 60 * 60 * 1000;

        if (dateFilter === "today" && ordDay !== todayDay) return false;
        if (dateFilter === "yesterday" && ordDay !== todayDay - ONE_DAY_MS) return false;
        if (dateFilter === "last_7_days" && (ordDay < todayDay - 6 * ONE_DAY_MS || ordDay > todayDay + ONE_DAY_MS)) return false;
        if (dateFilter === "last_30_days" && (ordDay < todayDay - 29 * ONE_DAY_MS || ordDay > todayDay + ONE_DAY_MS)) return false;
        if (dateFilter === "this_month" && (ordDate.getFullYear() !== now.getFullYear() || ordDate.getMonth() !== now.getMonth())) return false;
        if (dateFilter === "custom") {
          if (startDate) {
            const [sy, sm, sd] = startDate.split("-").map(Number);
            const st = new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime();
            if (!isNaN(st) && ts < st) return false;
          }
          if (endDate) {
            const [ey, em, ed] = endDate.split("-").map(Number);
            const et = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
            if (!isNaN(et) && ts > et) return false;
          }
        }
      }
    }

    return true;
  });

  return NextResponse.json({
    success: true,
    data: {
      items: filtered,
      total: filtered.length,
      page: 1,
      limit,
      totalPages: Math.ceil(filtered.length / limit) || 1,
    },
  });
}
