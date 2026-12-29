import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { db, isDatabaseAvailable } from "@/lib/db";
import { recordQuotationEvent } from "@/lib/quotationEvents";
import { AuthSessionUser } from "@/lib/authUtils";
import { getSecurityHeaders } from "@/lib/security";
import { verifySessionToken } from "@/lib/jwt";
import { verifyEmailVerificationToken } from "@/lib/unifiedAuthService";
import {
  saveStoredQuotation,
  StoredQuotation,
} from "@/data/quotationsStore";
import {
  resolveServiceMeta,
  saveStoredServiceEnquiry,
} from "@/lib/serviceEnquiriesStore";
import { ServiceSlug } from "@prisma/client";

const LAB_OR_SERVICE_RE =
  /(lab\b|setup|atl\b|tinkering|avionics|prototyping|consultancy|service requirement|\/services\/)/i;

async function syncLabOrServiceEnquiry(params: {
  serviceId?: string;
  serviceName?: string;
  companyName: string;
  customerName: string;
  email: string;
  phone: string;
  institutionType?: string;
  notes?: string | null;
  items: Array<{ productName?: string; productLink?: string }>;
  user?: AuthSessionUser | null;
}) {
  const itemText = params.items
    .map((i) => `${i.productName || ""} ${i.productLink || ""}`)
    .join(" ");
  const combined = `${params.serviceId || ""} ${params.serviceName || ""} ${params.institutionType || ""} ${params.notes || ""} ${itemText}`;

  if (!params.serviceId && !params.serviceName && !LAB_OR_SERVICE_RE.test(combined)) {
    return;
  }

  const serviceMeta = resolveServiceMeta(
    params.serviceId,
    params.serviceName || params.items[0]?.productName || params.notes,
  );
  const message = (
    params.notes ||
    `Service Quote Request: ${serviceMeta.name} (${params.companyName})`
  ).trim();
  const displayName =
    params.companyName &&
    params.companyName.toLowerCase() !== params.customerName.toLowerCase()
      ? `${params.customerName} (${params.companyName})`
      : params.customerName;

  saveStoredServiceEnquiry({
    serviceId: serviceMeta.id,
    serviceName: serviceMeta.name,
    name: displayName,
    email: params.email.trim().toLowerCase(),
    phone: params.phone.trim(),
    message,
    notes: message,
    user: params.user
      ? {
          id: params.user.id,
          name: params.user.name || params.customerName,
          email: params.user.email || params.email,
        }
      : null,
  });

  if (isDatabaseAvailable()) {
    try {
      const slugMatch = Object.values(ServiceSlug).includes(
        serviceMeta.slug as ServiceSlug,
      )
        ? [{ slug: serviceMeta.slug as ServiceSlug }]
        : [];
      const matchedService =
        (await db.service.findFirst({
          where: {
            OR: [
              { id: serviceMeta.id },
              ...slugMatch,
              { name: { contains: serviceMeta.name, mode: "insensitive" } },
            ],
          },
        })) || (await db.service.findFirst());

      if (matchedService) {
        await db.serviceEnquiry.create({
          data: {
            serviceId: matchedService.id,
            userId: params.user?.id || null,
            name: displayName,
            email: params.email.trim().toLowerCase(),
            phone: params.phone.trim(),
            message,
          },
        });
      }
    } catch (err) {
      console.warn("ServiceEnquiry DB mirror skipped:", err);
    }
  }
}

async function getCustomerSession(): Promise<AuthSessionUser | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get("prayog_customer_session");
  if (!sessionCookie?.value) return null;
  return await verifySessionToken<AuthSessionUser>(sessionCookie.value);
}

// Generate unique Quote Number: PRG-QT-YYYY-XXXX
async function generateQuoteNumber(): Promise<string> {
  const year = new Date().getFullYear();
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `PRG-QT-${year}-${randomSuffix}`;
}

// POST /api/quotations/request — Customer or guest submits a B2B quote request
export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  const user = await getCustomerSession();

  try {
    const body = await request.json();
    const {
      companyName,
      customerName,
      customerEmail,
      customerPhone,
      gstin,
      institutionType = "Corporate",
      billingAddress,
      shippingAddress,
      notes,
      preferredDeliveryDate,
      storeId: requestedStoreId,
      items = [], // Array of { productId?, productName, productSku?, quantity, unitPrice?, notes? }
    } = body;

    const finalCompanyName = companyName || body.institutionName;
    const finalCustomerName = customerName || user?.name || body.fullName;
    const finalEmail = customerEmail || user?.email;
    const finalPhone = customerPhone || user?.phone;
    const emailVerificationToken =
      typeof body.emailVerificationToken === "string"
        ? body.emailVerificationToken.trim()
        : "";

    if (!finalCompanyName || !finalCustomerName || !finalEmail || !finalPhone) {
      return NextResponse.json(
        {
          success: false,
          message: "Company name, contact name, email, and phone are required.",
        },
        { status: 400, headers },
      );
    }

    const isEmailVerified = await verifyEmailVerificationToken(
      emailVerificationToken,
      finalEmail,
    );
    if (!isEmailVerified) {
      return NextResponse.json(
        {
          success: false,
          code: "EMAIL_VERIFICATION_REQUIRED",
          message:
            "Please verify your email address with OTP before submitting your quotation request.",
        },
        { status: 400, headers },
      );
    }

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Please specify at least one product requirement.",
        },
        { status: 400, headers },
      );
    }

    if (isDatabaseAvailable()) {
      try {
        // 1. Resolve servicing store (requested storeId, or Ranchi Central Hub by default)
      let store = null;
      if (requestedStoreId) {
        store = await db.store.findFirst({
          where: {
            OR: [
              { id: requestedStoreId },
              { code: requestedStoreId.toUpperCase() },
            ],
          },
        });
      }
      if (!store) {
        store = await db.store.findFirst({
          where: { OR: [{ isCentralHub: true }, { code: "RANCHI" }] },
        });
      }
      if (!store) {
        store = await db.store.findFirst();
      }

      if (!store) {
        return NextResponse.json(
          {
            success: false,
            message: "No operational store found to service this quote.",
          },
          { status: 500, headers },
        );
      }

      const quoteNumber = await generateQuoteNumber();
      const validUntil = new Date();
      validUntil.setDate(validUntil.getDate() + 30); // 30 days validity default

      // 2. Resolve items with current catalog pricing as baseline
      let computedSubtotal = 0;
      const quotationItemCreates: Array<{
        productId: string | null;
        variantId: string | null;
        productName: string;
        productSku: string;
        quantity: number;
        unitPrice: number;
        discountPct: number;
        taxRate: number;
        total: number;
      }> = [];

      for (const itm of items) {
        let prodName = itm.productName || "Custom B2B Hardware Component";
        let sku = itm.productSku || "PRG-CUSTOM";
        let unitPrice =
          typeof itm.unitPrice === "number" && itm.unitPrice > 0
            ? itm.unitPrice
            : 0;
        const qty = Math.max(1, parseInt(itm.quantity, 10) || 1);

        if (itm.productId) {
          const dbProd = await db.product.findUnique({
            where: { id: itm.productId },
          });
          if (dbProd) {
            prodName = dbProd.name;
            sku = dbProd.sku;
            if (unitPrice === 0) unitPrice = dbProd.price;
          }
        }

        const lineTotal = unitPrice * qty;
        computedSubtotal += lineTotal;

        quotationItemCreates.push({
          productId: itm.productId || null,
          variantId: itm.variantId || null,
          productName: prodName,
          productSku: sku,
          quantity: qty,
          unitPrice,
          discountPct: 0,
          taxRate: 18,
          total: lineTotal,
        });
      }

      const taxAmount = Math.round(computedSubtotal * 0.18 * 100) / 100;
      const grandTotal = computedSubtotal + taxAmount;

      const quotation = await db.$transaction(async (tx) => {
        const created = await tx.quotation.create({
          data: {
            quoteNumber,
            userId: user?.id || null,
            storeId: store.id,
            institutionType,
            companyName: finalCompanyName,
            customerName: finalCustomerName,
            customerEmail: finalEmail,
            customerPhone: finalPhone,
            gstin: gstin || null,
            billingAddress: billingAddress || null,
            shippingAddress: shippingAddress || null,
            status: "REQUESTED",
            validUntil,
            subtotal: computedSubtotal,
            taxRate: 18,
            taxAmount,
            discountAmount: 0,
            shippingCharge: 0,
            grandTotal,
            notes: notes
              ? `${notes}${preferredDeliveryDate ? ` (Preferred delivery: ${preferredDeliveryDate})` : ""}`
              : preferredDeliveryDate
                ? `Preferred delivery: ${preferredDeliveryDate}`
                : null,
            terms:
              "1. Quotation valid for 30 days from date of issue.\n2. Official GST invoice provided upon dispatch.\n3. Standard Prayog India OEM replacement warranty applies.",
            items: {
              create: quotationItemCreates,
            },
            revisions: {
              create: {
                revisionNumber: 1,
                snapshotJson: JSON.stringify({
                  status: "REQUESTED",
                  companyName: finalCompanyName,
                  items: quotationItemCreates,
                  grandTotal,
                }),
                changedByRole: user ? "CUSTOMER" : "GUEST",
                changeNotes: "Initial quote request submitted by customer",
              },
            },
          },
          include: {
            items: true,
            store: { select: { id: true, name: true, code: true } },
          },
        });

        await recordQuotationEvent(tx, {
          quotationId: created.id,
          quoteNumber: created.quoteNumber,
          storeId: created.storeId,
          type: "CREATED",
          payload: {
            status: created.status,
            companyName: created.companyName,
            grandTotal: created.grandTotal,
          },
        });

        return created;
      });

      // 3. Automatically register or update B2B CRM Account in /admin/relationships
      try {
        let b2bCompany = await db.b2BCompany.findFirst({
          where: {
            OR: [
              { name: { equals: finalCompanyName, mode: "insensitive" } },
              {
                email: finalEmail
                  ? { equals: finalEmail, mode: "insensitive" }
                  : undefined,
              },
            ],
          },
        });

        if (!b2bCompany) {
          b2bCompany = await db.b2BCompany.create({
            data: {
              name: finalCompanyName,
              companyType: institutionType || "Corporate",
              email: finalEmail,
              phone: finalPhone,
              gstin: gstin || null,
              shippingAddress: shippingAddress || null,
              billingAddress: billingAddress || null,
              status: "PROSPECT",
              assignedStoreId: store.id,
              notes: notes
                ? `Quote #${quoteNumber} notes: ${notes}`
                : `Auto-created from B2B Quote Request #${quoteNumber}`,
              contacts: {
                create: {
                  name: finalCustomerName,
                  phone: finalPhone,
                  email: finalEmail,
                  designation: "Procurement / Contact Person",
                  isPrimary: true,
                },
              },
              activities: {
                create: {
                  activityType: "QUOTE_EVENT",
                  title: `New B2B Quotation Request (#${quoteNumber})`,
                  description: `Submitted quotation request for ${items.length} line item(s). Status: REQUESTED.`,
                },
              },
            },
          });
        } else {
          // Log activity on existing company
          await db.b2BActivity.create({
            data: {
              companyId: b2bCompany.id,
              activityType: "QUOTE_EVENT",
              title: `New Quotation Request Submitted (#${quoteNumber})`,
              description: `Submitted quotation request for ${items.length} line item(s).`,
            },
          });
        }
      } catch (crmErr) {
        console.warn("B2B CRM Auto-Sync Notice:", crmErr);
      }

      // Ensure each line item preserves its user-provided productLink for admin review
      interface QuotationResponseShape extends Record<string, unknown> {
        items?: Array<Record<string, unknown>>;
      }
      const typedQuotation = quotation as unknown as QuotationResponseShape;
      if (typedQuotation && Array.isArray(typedQuotation.items)) {
        typedQuotation.items = typedQuotation.items.map((dbItem, idx) => ({
          ...dbItem,
          productLink: items[idx]?.productLink || undefined,
        }));
      }

      saveStoredQuotation(quotation as unknown as StoredQuotation);

      await syncLabOrServiceEnquiry({
        serviceId: body.serviceId,
        serviceName: body.serviceName,
        companyName: finalCompanyName,
        customerName: finalCustomerName,
        email: finalEmail,
        phone: finalPhone,
        institutionType,
        notes: quotation.notes,
        items,
        user,
      });

      return NextResponse.json(
        {
          success: true,
          message:
            "Quotation request submitted successfully. Our B2B desk will review and send formal pricing.",
          data: quotation,
        },
        { status: 201, headers },
      );
    } catch (dbErr: unknown) {
      console.warn("Database quotation creation failed, falling back to stored mode:", (dbErr instanceof Error ? dbErr.message : undefined));
    }
  }

  // Persistent Fallback Mode: save to persistent store so admin can view and process
  const fallbackQuoteNumber = await generateQuoteNumber();
  const fallbackQuoteId = `qt-${Date.now()}`;
  const validUntilDate = new Date();
  validUntilDate.setDate(validUntilDate.getDate() + 30);

  interface IncomingRequestItem {
    quantity: string | number;
    unitPrice?: number;
    productName?: string;
    productLink?: string;
    productSku?: string;
  }

  const quotationItems = (items as IncomingRequestItem[]).map((itm, idx) => {
    const qty = Math.max(1, parseInt(String(itm.quantity), 10) || 1);
    const price = typeof itm.unitPrice === "number" && itm.unitPrice > 0 ? itm.unitPrice : 0;
    return {
      id: `itm-${Date.now()}-${idx}`,
      productName: itm.productName || "Custom Robotics / STEM Component",
      productLink: itm.productLink || undefined,
      productSku: itm.productSku || "PRG-CUSTOM",
      unitPrice: price,
      quantity: qty,
      discountPct: 0,
      taxRate: 18,
      total: price * qty,
    };
  });

  const subtotal = quotationItems.reduce((acc, item) => acc + (item.total || 0), 0);
  const taxAmount = Math.round(subtotal * 0.18 * 100) / 100;
  const grandTotal = subtotal + taxAmount;

  const fallbackQuotation: StoredQuotation = {
    id: fallbackQuoteId,
    quoteNumber: fallbackQuoteNumber,
    userId: user?.id || null,
    storeId: "str-ranchi-01",
    store: {
      id: "str-ranchi-01",
      name: "Prayog India Ranchi Main Branch & Central Hub",
      code: "RANCHI",
      city: "Ranchi",
    },
    institutionType: institutionType || "Corporate",
    companyName: finalCompanyName,
    customerName: finalCustomerName,
    customerEmail: finalEmail,
    customerPhone: finalPhone,
    gstin: gstin || null,
    billingAddress: billingAddress || null,
    shippingAddress: shippingAddress || null,
    status: "REQUESTED",
    createdAt: new Date().toISOString(),
    validUntil: validUntilDate.toISOString(),
    items: quotationItems,
    subtotal,
    discountAmount: 0,
    taxRate: 18,
    taxAmount,
    shippingCharge: 0,
    grandTotal,
    notes: notes
      ? `${notes}${preferredDeliveryDate ? ` (Preferred delivery: ${preferredDeliveryDate})` : ""}`
      : preferredDeliveryDate
        ? `Preferred delivery: ${preferredDeliveryDate}`
        : null,
    terms:
      "1. Quotation valid for 30 days from date of issue.\n2. Official GST invoice provided upon dispatch.\n3. Standard Prayog India OEM replacement warranty applies.",
  };

  saveStoredQuotation(fallbackQuotation);

  await syncLabOrServiceEnquiry({
    serviceId: body.serviceId,
    serviceName: body.serviceName,
    companyName: finalCompanyName,
    customerName: finalCustomerName,
    email: finalEmail,
    phone: finalPhone,
    institutionType: fallbackQuotation.institutionType,
    notes: fallbackQuotation.notes,
    items,
    user,
  });

  return NextResponse.json(
    {
      success: true,
      message:
        "Quotation request submitted successfully. Our B2B desk will review and send formal pricing.",
      data: fallbackQuotation,
    },
    { status: 201, headers },
  );
  } catch (error: unknown) {
    return NextResponse.json(
      { success: false, message: (error instanceof Error ? error.message : String(error)) },
      { status: 500, headers },
    );
  }
}
