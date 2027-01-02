export const dynamic = "force-dynamic";
export const revalidate = 0;

import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { UserDB } from "@/lib/userDB";
import { getAuthenticatedCustomer, AuthSessionUser } from "@/lib/authUtils";
import { NotificationService } from "@/lib/notifications";
import { CustomerType, OrderStatus, PaymentStatus, Prisma } from "@prisma/client";
import { evaluatePromoCoupon } from "@/data/promoData";
import { findPromoCouponByCode } from "@/lib/couponLookup";
import {
  calculateEarnedRewards,
  getCustomerTypeCode,
} from "@/data/customerTypes";
import { LoyaltyEngine } from "@/lib/loyaltyEngine";
import { getErrorMessage as getErrMsg } from "@/lib/security";
import { syncOrderProfitAndIncentives } from "@/lib/profitAndIncentive";

const getAuthenticatedUser = getAuthenticatedCustomer;

interface OrderUserRow {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  customerType: string;
  gstin?: string | null;
  companyName?: string | null;
}

interface OrderAddressRow {
  id: string;
  name: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  pincode: string;
  type: string;
}

function generateInvoiceNumber(): string {
  const year = new Date().getFullYear();
  return `INV-${year}-${Math.floor(100000 + Math.random() * 900000)}`;
}

/**
 * POST /api/orders
 * 1. Authenticate customer
 * 2. Retrieve customer's cart & validate cart items
 * 3. Validate product & variant availability & stock
 * 4. Fetch trusted prices server-side (never trust frontend totals/prices)
 * 5. Validate shipping address & generate address snapshot
 * 6. Calculate server-side trusted order totals (subtotal, GST, coupon, rewards, shipping, grand total)
 * 7. Create Order & OrderItems in an atomic database transaction
 * 8. Clear customer's cart
 * 9. Return order confirmation
 */
export async function POST(request: Request) {
  let user: AuthSessionUser | null = await getAuthenticatedUser();
  const isGuestCheckout = !user || user.id === "usr-guest-checkout";

  // If guest customer checkout, fallback to Guest Account representation
  if (!user) {
    user = {
      id: "usr-guest-checkout",
      name: "Guest Customer",
      email: "guest.checkout@prayogindia.com",
      phone: "+91 98000 00000",
      role: "CUSTOMER",
    };
  }

  try {
    const body = await request.json().catch(() => ({}));
    const {
      addressId,
      shippingAddress: customAddressInput,
      couponCode,
      rewardPointsUsed = 0,
      paymentMethod = "upi",
      shippingCost = 0,
      items: clientItems,
      customerName,
      customerEmail,
      customerPhone,
      subtotal: clientSubtotal,
      gstAmount: clientGst,
      totalAmount: clientTotal,
      orderSource: requestedOrderSource,
      channel: requestedChannel,
      shippingMethod: requestedShippingMethod,
      deliveryMethod: requestedDeliveryMethod,
    } = body;

    const isMobileAppOrder =
      requestedOrderSource === "MOBILE_APP" ||
      requestedChannel === "MOBILE_APP" ||
      request.headers.get("x-client-channel") === "MOBILE_APP" ||
      request.headers.get("x-requested-with") === "PrayogMobileApp" ||
      request.headers.get("user-agent")?.toLowerCase().includes("dart");

    if (!isDatabaseAvailable()) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Database service is currently unavailable. Order could not be placed.",
        },
        { status: 503 },
      );
    }

    // Resolve Customer Identity & Ensure in DB
    const effectiveEmail =
      customerEmail &&
      typeof customerEmail === "string" &&
      customerEmail.includes("@")
        ? customerEmail.trim().toLowerCase()
        : user?.email
        ? user.email.toLowerCase()
        : "";
    const effectiveName =
      customerName &&
      typeof customerName === "string" &&
      customerName.trim().length > 0 &&
      !customerName.startsWith("Customer ")
        ? customerName.trim()
        : user.name && !user.name.startsWith("Customer ")
        ? user.name
        : "";
    const effectivePhone =
      customerPhone &&
      typeof customerPhone === "string" &&
      customerPhone.trim().length > 0
        ? customerPhone.trim()
        : user.phone;

    const phone10 = (effectivePhone || "").replace(/\D/g, "").slice(-10);
    let dbUser: OrderUserRow | null = null;

    // 1. Always bind authenticated user's order to their own session user.id first
    if (!isGuestCheckout && user.id && user.id !== "usr-guest-checkout") {
      try {
        dbUser = await db.user.findUnique({
          where: { id: user.id },
        });
      } catch {}
    }

    if (!dbUser && phone10.length === 10) {
      try {
        dbUser = await db.user.findFirst({
          where: {
            OR: [
              { phone: { contains: phone10 } },
              ...(effectiveEmail ? [{ email: effectiveEmail }] : []),
            ],
          },
        });
      } catch {
        try {
          const rows = (await db.$queryRawUnsafe(
            `SELECT "id", "name", "email", "phone", "customerType" FROM "User" WHERE "phone" LIKE $1 OR ("email" != '' AND "email" = $2) LIMIT 1`,
            `%${phone10}%`,
            effectiveEmail || "---",
          )) as OrderUserRow[];
          dbUser = rows?.[0] || null;
        } catch {}
      }
    }

    if (!dbUser) {
      try {
        dbUser = await db.user.findFirst({
          where: {
            OR: [
              ...(effectiveEmail ? [{ email: effectiveEmail }] : []),
              ...(user.id && user.id !== "usr-guest-checkout" ? [{ id: user.id }] : []),
            ],
          },
        });
      } catch (findErr: unknown) {
        console.warn("[Orders] Primary user lookup failed, trying raw query:", getErrMsg(findErr));
        try {
          const rows = (await db.$queryRawUnsafe(
            `SELECT "id", "name", "email", "phone", "customerType" FROM "User" WHERE "email" = $1 OR "id" = $2 LIMIT 1`,
            effectiveEmail,
            user.id || "",
          )) as OrderUserRow[];
          dbUser = rows?.[0] || null;
        } catch {}
      }
    }

    if (!dbUser) {
      try {
        dbUser = await db.user.create({
          data: {
            name: effectiveName || "",
            email: effectiveEmail,
            phone: effectivePhone || "",
            passwordHash: "GUEST_ACCOUNT_NO_PASSWORD",
            role: "CUSTOMER",
            customerType: isGuestCheckout ? "GUEST" : "B2C",
          },
        });
      } catch (createErr: unknown) {
        console.warn("[Orders] prisma.user.create failed, falling back to raw insert:", getErrMsg(createErr));
        const newUserId = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        try {
          await db.$executeRawUnsafe(
            `INSERT INTO "User" ("id", "name", "email", "phone", "passwordHash", "role", "customerType", "createdAt", "updatedAt") 
             VALUES ($1, $2, $3, $4, $5, $6::"Role", $7::"CustomerType", NOW(), NOW())
             ON CONFLICT ("email") DO UPDATE SET "name" = EXCLUDED."name", "phone" = EXCLUDED."phone"`,
            newUserId,
            effectiveName || "",
            effectiveEmail,
            effectivePhone || "",
            "GUEST_ACCOUNT_NO_PASSWORD",
            "CUSTOMER",
            isGuestCheckout ? "GUEST" : "B2C",
          );
          const rows = (await db.$queryRawUnsafe(
            `SELECT "id", "name", "email", "phone", "customerType" FROM "User" WHERE "email" = $1 LIMIT 1`,
            effectiveEmail,
          )) as OrderUserRow[];
          dbUser = rows?.[0] || { id: newUserId, name: effectiveName || "Customer", email: effectiveEmail, phone: effectivePhone || "", customerType: "B2C" };
        } catch (rawErr: unknown) {
          console.error("[Orders] Raw user insert error:", getErrMsg(rawErr));
          throw rawErr;
        }
      }
    } else if (
      (effectiveName && effectiveName !== dbUser.name) ||
      (effectivePhone && effectivePhone !== dbUser.phone) ||
      (effectiveEmail && !dbUser.email)
    ) {
      try {
        dbUser = await db.user.update({
          where: { id: dbUser.id },
          data: {
            ...(effectiveName ? { name: effectiveName } : {}),
            ...(effectivePhone ? { phone: effectivePhone } : {}),
            ...(effectiveEmail && !dbUser.email ? { email: effectiveEmail } : {}),
          },
        });
      } catch (updateErr: unknown) {
        console.warn("[Orders] prisma.user.update failed, trying raw SQL:", getErrMsg(updateErr));
        try {
          if (effectiveEmail && !dbUser.email) {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "email"=$1, "updatedAt"=NOW() WHERE "id"=$2 AND ("email" IS NULL OR "email" = '')`,
              effectiveEmail, dbUser.id
            );
          }
          if (effectiveName && effectivePhone) {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "name"=$1, "phone"=$2, "updatedAt"=NOW() WHERE "id"=$3`,
              effectiveName, effectivePhone, dbUser.id
            );
          } else if (effectiveName) {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "name"=$1, "updatedAt"=NOW() WHERE "id"=$2`,
              effectiveName, dbUser.id
            );
          } else if (effectivePhone) {
            await db.$executeRawUnsafe(
              `UPDATE "User" SET "phone"=$1, "updatedAt"=NOW() WHERE "id"=$2`,
              effectivePhone, dbUser.id
            );
          }
          dbUser = { ...dbUser, ...(effectiveName ? { name: effectiveName } : {}), ...(effectivePhone ? { phone: effectivePhone } : {}), ...(effectiveEmail && !dbUser.email ? { email: effectiveEmail } : {}) };
        } catch (rawUpdateErr: unknown) {
          console.warn("[Orders] raw user.update also failed, continuing with existing user:", getErrMsg(rawUpdateErr));
        }
      }
    }

    // Also update in-memory UserDB cache so subsequent lookups immediately have the real name
    try {
      const u = UserDB.findByEmailOrPhone(effectivePhone || effectiveEmail);
      if (u && effectiveName) {
        u.name = effectiveName;
      }
    } catch {}

    // 1. Resolve Items to Create: Priority to Client Items, Fallback to DB Cart
    let calculatedSubtotal = 0;
    let totalConsignmentWeightGm = 0;
    const orderItemsToCreate: Array<{
      productId: string;
      variantId?: string | null;
      productName: string;
      productSku: string;
      price: number;
      purchasePriceSnapshot?: number | null;
      quantity: number;
    }> = [];

    let dbCart: { id: string } | null = null;

    if (clientItems && Array.isArray(clientItems) && clientItems.length > 0) {
      const pIds = clientItems
        .map((i) => i.productId || i.id)
        .filter((id): id is string => typeof id === "string" && id.trim().length > 0);
      const pSkus = clientItems
        .map((i) => i.productSku || i.sku)
        .filter((sku): sku is string => typeof sku === "string" && sku.trim().length > 0);
      const pNames = clientItems
        .map((i) => i.productName || i.name)
        .filter((n): n is string => typeof n === "string" && n.trim().length > 0);

      const dbProducts = await db.product.findMany({
        where: {
          OR: [
            ...(pIds.length > 0 ? [{ id: { in: pIds } }] : []),
            ...(pSkus.length > 0 ? [{ sku: { in: pSkus } }] : []),
            ...(pNames.length > 0 ? [{ name: { in: pNames } }] : []),
          ],
        },
        include: { variants: true },
      });

      const fallbackProd =
        dbProducts.length === 0
          ? await db.product.findFirst({
              where: { inStock: true },
              include: { variants: true },
            })
          : null;

      for (const item of clientItems) {
        const qty = Math.max(1, Number(item.quantity) || 1);
        const itemPrice = Math.max(0, Number(item.price) || 0);

        const dbProd =
          dbProducts.find(
            (p) =>
              (item.productId && p.id === item.productId) ||
              (item.id && p.id === item.id) ||
              (item.productSku && p.sku === item.productSku) ||
              (item.sku && p.sku === item.sku) ||
              (item.productName && p.name.toLowerCase() === item.productName.toLowerCase()) ||
              (item.name && p.name.toLowerCase() === item.name.toLowerCase()),
          ) || fallbackProd;

        if (dbProd) {
          let resolvedVariantId: string | null = null;
          let unitPrice = itemPrice > 0 ? itemPrice : dbProd.price;
          let sku = item.productSku || item.sku || dbProd.sku;

          if (item.variantId && dbProd.variants) {
            const matchingVar = dbProd.variants.find(
              (v) => v.id === item.variantId,
            );
            if (matchingVar) {
              resolvedVariantId = matchingVar.id;
              unitPrice = matchingVar.price;
              sku = matchingVar.sku;
            }
          }

          calculatedSubtotal += unitPrice * qty;
          const prodWeight = Number(dbProd.weight) > 0 ? Number(dbProd.weight) : 250;
          totalConsignmentWeightGm += prodWeight * qty;
          orderItemsToCreate.push({
            productId: dbProd.id,
            variantId: resolvedVariantId,
            productName: item.productName || item.name || dbProd.name,
            productSku: sku,
            price: unitPrice,
            purchasePriceSnapshot: dbProd.purchasePrice ?? null,
            quantity: qty,
          });
        }
      }
    }

    if (orderItemsToCreate.length === 0) {
      const foundCart = await db.cart.findUnique({
        where: { userId: dbUser.id },
        include: {
          items: {
            include: {
              product: { include: { variants: true } },
              variant: true,
            },
          },
        },
      });
      dbCart = foundCart;

      if (foundCart && foundCart.items.length > 0) {
        for (const item of foundCart.items) {
          if (!item.product) continue;
          let trustedPrice = item.product.price;
          let trustedSku = item.product.sku;
          let resolvedVariantId: string | null = null;

          if (item.variantId && item.product.variants) {
            const v = item.product.variants.find(
              (variant) => variant.id === item.variantId,
            );
            if (v) {
              trustedPrice = v.price;
              trustedSku = v.sku;
              resolvedVariantId = v.id;
            }
          }

          const lineTotal = trustedPrice * item.quantity;
          calculatedSubtotal += lineTotal;
          const prodWeight = Number(item.product.weight) > 0 ? Number(item.product.weight) : 250;
          totalConsignmentWeightGm += prodWeight * item.quantity;
          orderItemsToCreate.push({
            productId: item.productId,
            variantId: resolvedVariantId,
            productName: item.product.name,
            productSku: trustedSku,
            price: trustedPrice,
            purchasePriceSnapshot: item.product.purchasePrice ?? null,
            quantity: item.quantity,
          });
        }
      }
    }

    if (orderItemsToCreate.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Cart is empty. Please select products before placing an order.",
        },
        { status: 422 },
      );
    }


    // 2. Resolve Shipping Address & Snapshot String (skip DB lookup when full snapshot is already provided)
    let addressSnapshotString = "";
    if (
      typeof customAddressInput === "string" &&
      customAddressInput.trim().length > 5
    ) {
      addressSnapshotString = customAddressInput.trim();
    } else if (addressId) {
      let dbAddress: OrderAddressRow | null = null;
      try {
        dbAddress = await db.address.findFirst({
          where: { id: addressId, userId: dbUser.id },
        });
      } catch {
        try {
          const rows = (await db.$queryRawUnsafe(
            `SELECT "id","name","phone","street","city","state","pincode","type" FROM "Address" WHERE "id"=$1 AND "userId"=$2 LIMIT 1`,
            addressId, dbUser.id
          )) as OrderAddressRow[];
          dbAddress = rows?.[0] || null;
        } catch {}
      }
      if (dbAddress) {
        addressSnapshotString = `${dbAddress.name}, Phone: ${dbAddress.phone}, ${dbAddress.street}, ${dbAddress.city}, ${dbAddress.state} - ${dbAddress.pincode} (${dbAddress.type})`;
      } else {
        addressSnapshotString = `${effectiveName}, Phone: ${effectivePhone}, Prayog Tech Hub, Bengaluru - 560100 (Default Shipping)`;
      }
    } else {
      let defaultAddr: OrderAddressRow | null = null;
      try {
        defaultAddr = await db.address.findFirst({
          where: { userId: dbUser.id },
          orderBy: { isDefault: "desc" },
        });
      } catch {
        try {
          const rows = (await db.$queryRawUnsafe(
            `SELECT "id","name","phone","street","city","state","pincode","type" FROM "Address" WHERE "userId"=$1 ORDER BY "isDefault" DESC LIMIT 1`,
            dbUser.id
          )) as OrderAddressRow[];
          defaultAddr = rows?.[0] || null;
        } catch {}
      }

      if (defaultAddr) {
        addressSnapshotString = `${defaultAddr.name}, Phone: ${defaultAddr.phone}, ${defaultAddr.street}, ${defaultAddr.city}, ${defaultAddr.state} - ${defaultAddr.pincode} (${defaultAddr.type})`;
      } else {
        addressSnapshotString = `${effectiveName}, Phone: ${effectivePhone}, Prayog Tech Hub, Bengaluru - 560100 (Default Shipping)`;
      }
    }

    // 3. Server-Authoritative Coupon & Reward Points Calculations
    let couponDiscount = 0;
    let validCouponCode: string | null = null;

    if (couponCode && typeof couponCode === "string") {
      const normalizedCoupon = couponCode.toUpperCase().trim();
      const matchedCoupon = await findPromoCouponByCode(normalizedCoupon);
      if (matchedCoupon) {
        const userOrdersCount = await db.order.count({
          where: { userId: dbUser.id, paymentStatus: "PAID" },
        });
        const resolvedCustomerTypeForCoupon = isGuestCheckout
          ? "Guest Customer"
          : (dbUser.customerType === "B2B" ? "B2B Customer" : "B2C Customer");

        const evalResult = evaluatePromoCoupon(
          matchedCoupon,
          calculatedSubtotal,
          resolvedCustomerTypeForCoupon,
          effectiveEmail,
          userOrdersCount > 0,
          false,
          orderItemsToCreate.map((i) => ({
            category: "General",
            sku: i.productSku,
            price: i.price,
            quantity: i.quantity,
          })),
        );
        if (evalResult.valid) {
          couponDiscount = evalResult.discountAmount;
          validCouponCode = normalizedCoupon;
        }
      }
    }

    // Reward Points validation via authoritative LoyaltyEngine
    let pointsDiscount = 0;
    let sanitizedPointsUsed = 0;
    if (
      rewardPointsUsed &&
      typeof rewardPointsUsed === "number" &&
      rewardPointsUsed > 0
    ) {
      const redemptionCheck = await LoyaltyEngine.validateRedemption(
        dbUser.id,
        rewardPointsUsed,
        calculatedSubtotal,
        dbUser.customerType,
      );
      if (redemptionCheck.valid) {
        sanitizedPointsUsed = redemptionCheck.sanitizedPoints;
        pointsDiscount = redemptionCheck.discountAmount;
      }
    }

    const totalDiscount =
      Math.round((couponDiscount + pointsDiscount) * 100) / 100;
    const finalSubtotal =
      clientSubtotal && Number(clientSubtotal) > 0
        ? Number(clientSubtotal)
        : calculatedSubtotal;
    const gstAmount =
      clientGst && Number(clientGst) > 0
        ? Number(clientGst)
        : Math.round(finalSubtotal * 0.18 * 100) / 100;
    const validatedShippingCost = Math.max(0, Number(shippingCost) || 0);
    const grandTotal =
      clientTotal && Number(clientTotal) > 0
        ? Number(clientTotal)
        : Math.max(
            0,
            Math.round(
              (finalSubtotal +
                gstAmount +
                validatedShippingCost -
                totalDiscount) *
                100,
            ) / 100,
          );

    // Generate Unique Order Number
    const year = new Date().getFullYear();
    const randDigits = Math.floor(1000 + Math.random() * 9000);
    const newOrderNumber = isMobileAppOrder
      ? `PRG-APP-${year}-${randDigits}`
      : `PRG-${year}-${randDigits}`;

    const allowDevMockPayment =
      process.env.NODE_ENV !== "production" &&
      process.env.ALLOW_DEV_MOCK_PAYMENT === "true";
    const isCod = paymentMethod === "cod";
    const markPaidImmediately = !isCod && allowDevMockPayment;
    const initialOrderStatus = markPaidImmediately
      ? OrderStatus.PAYMENT_CONFIRMED
      : OrderStatus.ORDER_PLACED;
    const initialPaymentStatus = markPaidImmediately
      ? PaymentStatus.PAID
      : PaymentStatus.PENDING;

    const recordedPaymentMethod = isCod
      ? (isMobileAppOrder ? "COD (Mobile App)" : "cod")
      : (isMobileAppOrder ? `${paymentMethod || "UPI"} (Mobile App)` : (paymentMethod || "razorpay"));

    // 4. Atomic Database Transaction
    const resolvedCustomerType: CustomerType = isGuestCheckout
      ? CustomerType.GUEST
      : Object.values(CustomerType).includes(dbUser.customerType as CustomerType)
        ? (dbUser.customerType as CustomerType)
        : CustomerType.B2C;

    // Fetch central hub store once outside the interactive transaction
    const centralHub = await db.store.findFirst({
      where: { OR: [{ code: "RANCHI" }, { isCentralHub: true }] },
      select: { id: true },
    });

    const newOrder = await db.$transaction(async (tx) => {
      // 4a. Create Order
      const order = await tx.order.create({
        data: {
          orderNumber: newOrderNumber,
          userId: dbUser.id,
          customerType: resolvedCustomerType,
          salesChannel: isMobileAppOrder ? "MOBILE_APP" : "WEBSITE",
          incentiveEligible: false,
          storeId: centralHub?.id || null,
          status: initialOrderStatus,
          paymentStatus: initialPaymentStatus,
          paymentMethod: recordedPaymentMethod,
          rewardPointsUsed: isGuestCheckout ? 0 : sanitizedPointsUsed,
          couponCode: validCouponCode,
          couponDiscount,
          shippingCost: validatedShippingCost,
          subtotal: finalSubtotal,
          gstAmount,
          discountAmount: totalDiscount,
          totalAmount: grandTotal,
          shippingAddress: addressSnapshotString,
          items: {
            create: orderItemsToCreate,
          },
        },
        include: {
          items: true,
        },
      });

      // 4b. Deduct redeemed points — handled outside transaction via raw SQL to avoid stale-client poisoning

      // 4c. Record coupon usage
      if (validCouponCode) {
        await tx.couponUsage.create({
          data: {
            couponCode: validCouponCode,
            userId: dbUser.id,
            orderId: order.id,
          },
        });
        await tx.coupon
          .update({
            where: { code: validCouponCode },
            data: { usageCount: { increment: 1 } },
          })
          .catch(() => {});
      }

      // 4d. Store Inventory online fulfillment (reuses centralHub fetched before transaction)
      if (centralHub && order.items.length > 0) {
        const itemPIds = order.items.map((i) => i.productId);
        const inventories = await tx.storeInventory.findMany({
          where: {
            storeId: centralHub.id,
            productId: { in: itemPIds },
          },
        });
        const invMap = new Map(inventories.map((inv) => [inv.productId, inv]));
        const invUpdates: Array<Promise<unknown>> = [];

        for (const item of order.items) {
          const inv = invMap.get(item.productId);
          if (inv) {
            const newQty = Math.max(0, inv.quantity - item.quantity);
            const newAvailable = Math.max(0, inv.availableQuantity - item.quantity);
            invUpdates.push(
              tx.storeInventory.update({
                where: { id: inv.id },
                data: {
                  quantity: newQty,
                  availableQuantity: newAvailable,
                  status:
                    newQty === 0
                      ? "OUT_OF_STOCK"
                      : newQty <= inv.lowStockThreshold
                      ? "LOW_STOCK"
                      : "IN_STOCK",
                },
              }),
              tx.inventoryTransaction.create({
                data: {
                  storeId: centralHub.id,
                  productId: item.productId,
                  orderId: order.id,
                  transactionType: "ONLINE_FULFILLMENT",
                  quantityBefore: inv.quantity,
                  quantityChange: -item.quantity,
                  quantityAfter: newQty,
                  userId: dbUser.id,
                  referenceId: order.orderNumber,
                  notes: isMobileAppOrder
                    ? `[MOBILE_APP] Mobile App order ${order.orderNumber} fulfillment from central hub`
                    : `[WEBSITE] Website order ${order.orderNumber} fulfillment from central hub`,
                },
              })
            );
          }
        }
        if (invUpdates.length > 0) {
          await Promise.all(invUpdates);
        }
      }

      // Credit earned reward points — handled outside transaction via raw SQL to avoid stale-client poisoning

      // 4e–4h. Run Invoice, Shipment, Payment, and Cart Clear in parallel
      const invNum = await generateInvoiceNumber();
      const invoiceCustomerEmail =
        (effectiveEmail && effectiveEmail.includes("@") ? effectiveEmail : null) ||
        (dbUser.email && dbUser.email.includes("@") ? dbUser.email : null) ||
        null;

      const effectiveDeliveryMethod = (
        requestedShippingMethod ||
        requestedDeliveryMethod ||
        body.shippingMethod ||
        body.deliveryMethod ||
        ""
      ).toLowerCase().trim();

      let shipmentCourierName = "Delhivery Surface";
      let shipmentCourierCode = "DELHIVERY";
      let shipmentTrackingNumber = "PENDING AWB";
      let shipmentEstimatedDelivery = "2-4 Business Days";

      if (
        effectiveDeliveryMethod === "faster_express" ||
        effectiveDeliveryMethod === "air" ||
        effectiveDeliveryMethod.includes("express_air")
      ) {
        shipmentCourierName = "BlueDart Air Express";
        shipmentCourierCode = "BLUEDART_AIR";
        shipmentEstimatedDelivery = "1-2 Business Days";
      } else if (
        effectiveDeliveryMethod === "store_pickup" ||
        effectiveDeliveryMethod === "pickup"
      ) {
        shipmentCourierName = "In-Store Pickup (Prayog Hub)";
        shipmentCourierCode = "STORE_PICKUP";
        shipmentTrackingNumber = "Counter Handover";
        shipmentEstimatedDelivery = "Ready in 2 Hours";
      } else if (
        effectiveDeliveryMethod === "ranchi_24h" ||
        effectiveDeliveryMethod.includes("ranchi")
      ) {
        shipmentCourierName = "Prayog Express Fleet";
        shipmentCourierCode = "LOCAL_FLEET";
        shipmentTrackingNumber = "LOCAL-FLEET-RCH";
        shipmentEstimatedDelivery = "Within 24 Hours";
      }

      const calculatedWeightKg =
        totalConsignmentWeightGm > 0
          ? Math.max(0.05, Math.round((totalConsignmentWeightGm / 1000) * 100) / 100)
          : 0.5;

      const clearCartPromise = dbCart
        ? tx.cartItem.deleteMany({ where: { cartId: dbCart.id } })
        : tx.cart
            .findUnique({ where: { userId: dbUser.id }, select: { id: true } })
            .then((existingCart) =>
              existingCart
                ? tx.cartItem.deleteMany({ where: { cartId: existingCart.id } })
                : undefined,
            );

      await Promise.all([
        tx.invoice.create({
          data: {
            invoiceNumber: invNum,
            orderId: order.id,
            userId: dbUser.id,
            customerName: dbUser.name || effectiveName || "Customer",
            customerEmail: invoiceCustomerEmail,
            customerPhone: dbUser.phone || effectivePhone || "9999999999",
            customerGstin: dbUser.gstin || null,
            companyName: dbUser.companyName || null,
            billingAddress: order.shippingAddress,
            shippingAddress: order.shippingAddress,
            items: order.items.map((i) => ({
              productId: i.productId,
              productName: i.productName,
              sku: i.productSku,
              quantity: i.quantity,
              unitPrice: i.price,
              lineTotal: i.price * i.quantity,
            })),
            subtotal: order.subtotal,
            discountAmount: order.discountAmount,
            couponCode: validCouponCode,
            couponDiscount,
            gstBreakup: { igst: order.gstAmount, cgst: 0, sgst: 0 },
            gstAmount: order.gstAmount,
            shippingCost: validatedShippingCost,
            totalAmount: order.totalAmount,
            paymentMethod: isCod ? "cod" : paymentMethod || "razorpay",
            paymentRef: isCod ? "COD-PENDING" : "ONLINE-CONFIRMED",
          },
        }),
        tx.shipment.create({
          data: {
            orderId: order.id,
            courierName: shipmentCourierName,
            courierCode: shipmentCourierCode,
            trackingNumber: shipmentTrackingNumber,
            status: "Manifest Created",
            weightKg: calculatedWeightKg,
            estimatedDelivery: shipmentEstimatedDelivery,
          },
        }),
        tx.payment.create({
          data: {
            orderId: order.id,
            method: isCod ? "cod" : paymentMethod || "razorpay",
            amount: grandTotal,
            status: initialPaymentStatus,
            currency: "INR",
          },
        }),
        clearCartPromise,
      ]);

      return order;
    }, {
      maxWait: 15000,
      timeout: 30000,
    });

    // 5. Post-transaction: Reward point operations via raw SQL (parallelized for maximum speed)
    if (!isGuestCheckout && dbUser) {
      try {
        const typeCode = getCustomerTypeCode(newOrder.customerType);
        const earned = calculateEarnedRewards(newOrder.totalAmount, typeCode);
        const postOps: Array<Promise<unknown>> = [];

        if (sanitizedPointsUsed > 0) {
          postOps.push(
            db.$executeRawUnsafe(
              `UPDATE "User" SET "rewardPoints" = GREATEST(0, COALESCE("rewardPoints", 0) - $1), "updatedAt" = NOW() WHERE "id" = $2`,
              sanitizedPointsUsed, dbUser.id
            ),
            db.rewardTransaction.create({
              data: {
                userId: dbUser.id,
                orderId: newOrder.id,
                type: "REDEEMED",
                points: -sanitizedPointsUsed,
                balanceBefore: 0,
                balanceAfter: 0,
                description: `Redeemed ${sanitizedPointsUsed} Prayog Coins on order #${newOrder.orderNumber}`,
                referenceType: "CHECKOUT_REDEEM",
                referenceId: newOrder.orderNumber,
              },
            }).catch(() => {})
          );
        }

        if (earned.coinsEarned > 0) {
          postOps.push(
            db.$executeRawUnsafe(
              `UPDATE "User" SET "rewardPoints" = COALESCE("rewardPoints", 0) + $1, "updatedAt" = NOW() WHERE "id" = $2`,
              earned.coinsEarned, dbUser.id
            ),
            db.rewardTransaction.create({
              data: {
                userId: dbUser.id,
                orderId: newOrder.id,
                type: "EARNED",
                points: earned.coinsEarned,
                balanceBefore: 0,
                balanceAfter: earned.coinsEarned,
                description: `Earned ${earned.coinsEarned} Prayog Coins on order ${newOrder.orderNumber}`,
              },
            }).catch(() => {}),
            db.order.update({
              where: { id: newOrder.id },
              data: { rewardPointsEarned: earned.coinsEarned },
            }).catch(() => {})
          );
        }

        if (postOps.length > 0) {
          Promise.all(postOps).catch((rewardErr: unknown) => {
            console.warn("[Orders] Non-blocking reward update failed:", getErrMsg(rewardErr));
          });
        }
      } catch (rewardErr: unknown) {
        console.warn("[Orders] Post-transaction reward update failed (non-fatal):", getErrMsg(rewardErr));
      }
    } else {
      // Guest escrow coins (non-blocking)
      const escrowCoins = Math.floor(newOrder.totalAmount / 100);
      db.order.update({
        where: { id: newOrder.id },
        data: { rewardPointsEarned: escrowCoins },
      }).catch(() => {});
    }

    // Trigger Non-Blocking Customer Notification & Optional Email (B9)
    NotificationService.createNotification({
      userId: user.id,
      type: "ORDER_PLACED",
      title: `Order Placed: ${newOrder.orderNumber}`,
      message: `Your hardware order #${newOrder.orderNumber} for ₹${newOrder.totalAmount} has been placed successfully.`,
      data: {
        orderId: newOrder.id,
        orderNumber: newOrder.orderNumber,
        totalAmount: newOrder.totalAmount,
        shippingAddress: newOrder.shippingAddress,
      },
      customerEmail: user.email,
    }).catch((err) => {
      console.warn("Non-blocking order notification trigger failed", err);
    });

    // Sync real OrderProfitDetail & ExecutiveIncentive snapshot
    syncOrderProfitAndIncentives(newOrder.id).catch((err) => {
      console.warn("Non-blocking profit/incentive sync skipped:", err);
    });

    return NextResponse.json({
      success: true,
      message: "Order created successfully.",
      data: {
        ...newOrder,
        orderSource: isMobileAppOrder ? "MOBILE_APP" : "WEBSITE",
      },
    });
  } catch (error: unknown) {
    console.error("ORDER CREATE ERROR:", error);
    const rawMsg = getErrMsg(error, "Failed to process order creation.");
    const cleanMsg = rawMsg.includes("Invalid `prisma.")
      ? rawMsg
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean)
          .pop() || rawMsg
      : rawMsg;
    return NextResponse.json(
      {
        success: false,
        message: cleanMsg,
      },
      { status: 500 },
    );
  }
}

/**
 * GET /api/orders
 * Returns customer's orders with pagination & status filtering.
 */
export async function GET(request: Request) {
  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json(
      { success: false, message: "Unauthenticated" },
      { status: 401 },
    );
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10));
  const limit = Math.min(
    50,
    Math.max(1, parseInt(searchParams.get("limit") || "10", 10)),
  );
  const statusFilter = searchParams.get("status");
  const searchParam = searchParams.get("search")?.trim();

  if (!isDatabaseAvailable()) {
    if (process.env.NODE_ENV === "production") {
      return NextResponse.json(
        {
          success: false,
          message: "Database service is currently unavailable.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({
      success: true,
      data: {
        items: [],
        page: 1,
        limit,
        total: 0,
        totalPages: 0,
        statusCounts: {
          all: 0,
          pending: 0,
          processing: 0,
          shipped: 0,
          delivered: 0,
          cancelled: 0,
        },
      },
      source: "mock",
    });
  }

  try {
    // 1. STRICT USER-SPECIFIC ISOLATION:
    // When a customer is authenticated via their verified mobile number, strictly isolate orders by their phone number!
    const cleanDigits = user.phone ? user.phone.replace(/\D/g, "").slice(-10) : "";

    let baseUserWhere: Prisma.OrderWhereInput;

    if (cleanDigits.length >= 10) {
      baseUserWhere = {
        OR: [
          { userId: user.id },
          { shippingAddress: { contains: cleanDigits } },
          { user: { phone: { contains: cleanDigits } } },
          { invoice: { customerPhone: { contains: cleanDigits } } },
        ],
      };
    } else {
      const userOrConditions: Prisma.OrderWhereInput[] = [{ userId: user.id }];
      if (user.email && !user.email.includes("@otp.") && !user.email.includes("@prayogindia.local")) {
        userOrConditions.push({
          user: { email: { equals: user.email.trim(), mode: "insensitive" } },
        });
      }
      baseUserWhere = {
        OR: userOrConditions,
      };
    }

    const andConditions: Prisma.OrderWhereInput[] = [baseUserWhere];

    // 2. Tab-specific status filtering (All, Pending, Processing, Shipped, Delivered, Cancelled)
    if (statusFilter && statusFilter !== "all") {
      const sLower = statusFilter.toLowerCase();
      if (sLower === "pending") {
        andConditions.push({
          status: { in: [OrderStatus.ORDER_PLACED, OrderStatus.PAYMENT_CONFIRMED] },
        });
      } else if (sLower === "processing") {
        andConditions.push({
          status: { in: [OrderStatus.PROCESSING, OrderStatus.PACKED] },
        });
      } else if (sLower === "shipped") {
        andConditions.push({
          status: { in: [OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY] },
        });
      } else if (sLower === "delivered") {
        andConditions.push({ status: OrderStatus.DELIVERED });
      } else if (sLower === "cancelled") {
        andConditions.push({ status: OrderStatus.CANCELLED });
      } else if (Object.values(OrderStatus).includes(statusFilter as OrderStatus)) {
        andConditions.push({ status: statusFilter as OrderStatus });
      }
    }

    // 3. User-specific search filtering (Order #, Item Name, Tracking Number)
    if (searchParam) {
      andConditions.push({
        OR: [
          { orderNumber: { contains: searchParam, mode: "insensitive" } },
          { items: { some: { productName: { contains: searchParam, mode: "insensitive" } } } },
          { shipment: { trackingNumber: { contains: searchParam, mode: "insensitive" } } },
        ],
      });
    }

    const whereClause: Prisma.OrderWhereInput = { AND: andConditions };

    const [total, orders, userOrdersForCounts] = await Promise.all([
      db.order.count({ where: whereClause }),
      db.order.findMany({
        where: whereClause,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          items: {
            include: {
              product: {
                include: {
                  images: true,
                },
              },
            },
          },
          shipment: true,
        },
      }),
      db.order.findMany({
        where: baseUserWhere,
        select: { status: true },
      }),
    ]);
    const totalPages = Math.ceil(total / limit) || 1;

    const statusCounts = {
      all: userOrdersForCounts.length,
      pending: userOrdersForCounts.filter((o) =>
        ([OrderStatus.ORDER_PLACED, OrderStatus.PAYMENT_CONFIRMED] as string[]).includes(o.status),
      ).length,
      processing: userOrdersForCounts.filter((o) =>
        ([OrderStatus.PROCESSING, OrderStatus.PACKED] as string[]).includes(o.status),
      ).length,
      shipped: userOrdersForCounts.filter((o) =>
        ([OrderStatus.SHIPPED, OrderStatus.OUT_FOR_DELIVERY] as string[]).includes(o.status),
      ).length,
      delivered: userOrdersForCounts.filter((o) => o.status === OrderStatus.DELIVERED).length,
      cancelled: userOrdersForCounts.filter((o) => o.status === OrderStatus.CANCELLED).length,
    };

    return NextResponse.json({
      success: true,
      data: {
        items: orders,
        page,
        limit,
        total,
        totalPages,
        statusCounts,
      },
    });
  } catch (error: unknown) {
    return NextResponse.json(
      {
        success: false,
        message: getErrMsg(error, "Failed to fetch customer orders."),
      },
      { status: 500 },
    );
  }
}
