import { NextResponse } from "next/server";
import { db, isDatabaseAvailable } from "@/lib/db";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { recordAuditLog } from "@/lib/auditLogger";
import {
  getStoredServiceEnquiries,
  updateStoredServiceEnquiry,
} from "@/lib/serviceEnquiriesStore";

type WhatsAppStatus = "New Enquiry" | "Quotation Sent" | "Closed" | "Replied";
type StoredEnquiryStatus = "NEW" | "CONTACTED" | "IN_PROGRESS" | "CLOSED";

function toWhatsAppStatus(raw?: string | null): WhatsAppStatus {
  const s = (raw || "").toUpperCase();
  if (s === "CLOSED") return "Closed";
  if (s === "IN_PROGRESS") return "Quotation Sent";
  if (s === "CONTACTED") return "Replied";
  return "New Enquiry";
}

function toServiceStatus(status: WhatsAppStatus): StoredEnquiryStatus {
  switch (status) {
    case "Closed":
      return "CLOSED";
    case "Quotation Sent":
      return "IN_PROGRESS";
    case "Replied":
      return "CONTACTED";
    default:
      return "NEW";
  }
}

// GET /api/admin/whatsapp — Fetch live enquiries & integration status
export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  const stored = getStoredServiceEnquiries();
  let dbRows: Array<{
    id: string;
    name: string;
    phone: string;
    message: string;
    createdAt: Date;
    service?: { name: string; slug: string } | null;
  }> = [];

  if (isDatabaseAvailable()) {
    try {
      dbRows = await db.serviceEnquiry.findMany({
        take: 100,
        orderBy: { createdAt: "desc" },
        include: {
          service: { select: { name: true, slug: true } },
        },
      });
    } catch (err) {
      console.warn("[AdminWhatsApp] DB query failed, using stored enquiries:", err);
    }
  }

  const storedStatusById = new Map(stored.map((s) => [s.id, s.status]));
  const seen = new Set<string>();
  const enquiries = [...stored, ...dbRows]
    .filter((row) => {
      if (!row.id || seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    })
    .map((row) => {
      const status =
        "status" in row
          ? row.status
          : storedStatusById.get(row.id) || "NEW";
      return {
        id: row.id,
        customerName: row.name || "Customer",
        mobileNumber: row.phone || "+91 8709789641",
        productName: row.service?.name || "Technical Enquiry",
        sku: row.service?.slug || "WA-ENQ",
        timestamp: new Date(row.createdAt).toLocaleString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        }),
        status: toWhatsAppStatus(status),
        messageText: row.message || "Customer requested product or lab details.",
      };
    });

  return NextResponse.json({
    success: true,
    data: {
      enquiries,
      config: {
        phone: process.env.WHATSAPP_PHONE_NUMBER || "+91 8709789641",
        businessAccountId: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || "",
        apiTokenConfigured: Boolean(process.env.WHATSAPP_API_TOKEN),
      },
    },
  });
}

// PATCH /api/admin/whatsapp — Persist enquiry status updates & config audit
export async function PATCH(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json(
      { success: false, message: "Forbidden" },
      { status: 403 },
    );
  }

  try {
    const body = (await request.json()) as {
      id?: string;
      status?: WhatsAppStatus;
      phone?: string;
      businessAccountId?: string;
    };

    if (body.id && body.status) {
      const mappedStatus = toServiceStatus(body.status);
      updateStoredServiceEnquiry(body.id, { status: mappedStatus });

      await recordAuditLog({
        actionCategory: "CRM_RELATIONSHIPS",
        action: "WHATSAPP_ENQUIRY_STATUS_UPDATED",
        entityType: "ServiceEnquiry",
        entityId: body.id,
        description: `Updated WhatsApp enquiry ${body.id} status to ${body.status}`,
        actor: admin,
        newValue: { status: body.status },
      });

      return NextResponse.json({ success: true });
    }

    await recordAuditLog({
      actionCategory: "SYSTEM_SECURITY",
      action: "WHATSAPP_CONFIG_UPDATED",
      entityType: "WhatsAppConfig",
      entityId: "whatsapp-business",
      description: "Reviewed/updated WhatsApp Business configuration settings",
      actor: admin,
      newValue: {
        phone: body.phone || null,
        businessAccountId: body.businessAccountId || null,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        "Settings audit logged. Update WHATSAPP_* environment variables for production credentials.",
    });
  } catch (err: unknown) {
    return NextResponse.json(
      {
        success: false,
        message:
          err instanceof Error
            ? err.message
            : "Failed to update WhatsApp state",
      },
      { status: 400 },
    );
  }
}
