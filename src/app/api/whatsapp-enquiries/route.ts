import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getAuthenticatedStaff } from "@/lib/staffAuth";
import { getSecurityHeaders } from "@/lib/security";
import type { Prisma } from "@prisma/client";

const ALLOWED_CHANNELS = new Set(["WEBSITE", "MOBILE_APP", "WALK_IN"]);
const ALLOWED_STATUSES = new Set(["NEW", "CONTACTED", "RESOLVED", "CLOSED"]);

export async function GET(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();
  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const channel = searchParams.get("channel")?.toUpperCase();
    const status = searchParams.get("status")?.toUpperCase();
    const search = searchParams.get("search")?.trim();

    const where: Prisma.WhatsAppEnquiryWhereInput = {};
    if (channel && ALLOWED_CHANNELS.has(channel)) where.channel = channel;
    if (status && ALLOWED_STATUSES.has(status)) where.status = status;
    if (search) {
      where.OR = [
        { customerName: { contains: search, mode: "insensitive" } },
        { mobileNumber: { contains: search, mode: "insensitive" } },
        { productName: { contains: search, mode: "insensitive" } },
        { productSku: { contains: search, mode: "insensitive" } },
        { enquiryMessage: { contains: search, mode: "insensitive" } },
      ];
    }

    const records = await db.whatsAppEnquiry.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    return NextResponse.json({ success: true, data: records }, { headers });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load enquiries";
    return NextResponse.json(
      { success: false, message },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
  const headers = getSecurityHeaders();
  try {
    const body = await request.json();
    const channelRaw = String(body?.channel || "WEBSITE").toUpperCase();
    const channel = ALLOWED_CHANNELS.has(channelRaw) ? channelRaw : "WEBSITE";
    const customerName = String(body?.customerName || "Customer").trim();
    const mobileNumber = String(body?.mobileNumber || "").trim();
    const productName = String(body?.productName || "").trim();
    const productSku = body?.productSku ? String(body.productSku).trim() : null;
    const enquiryMessage = String(body?.enquiryMessage || "").trim();

    if (!mobileNumber || !productName || !enquiryMessage) {
      return NextResponse.json(
        {
          success: false,
          message:
            "mobileNumber, productName, and enquiryMessage are required.",
        },
        { status: 400, headers },
      );
    }

    const record = await db.whatsAppEnquiry.create({
      data: {
        channel,
        customerName,
        mobileNumber,
        productName,
        productSku,
        enquiryMessage,
        status: "NEW",
      },
    });

    return NextResponse.json(
      { success: true, data: record },
      { status: 201, headers },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to save enquiry";
    return NextResponse.json(
      { success: false, message },
      { status: 500, headers },
    );
  }
}

export async function PATCH(request: Request) {
  const headers = getSecurityHeaders();
  const staff = await getAuthenticatedStaff();
  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401, headers },
    );
  }

  try {
    const body = await request.json();
    const id = String(body?.id || "").trim();
    const status = String(body?.status || "").toUpperCase();

    if (!id || !ALLOWED_STATUSES.has(status)) {
      return NextResponse.json(
        { success: false, message: "Valid id and status are required." },
        { status: 400, headers },
      );
    }

    const updated = await db.whatsAppEnquiry.update({
      where: { id },
      data: { status },
    });

    return NextResponse.json({ success: true, data: updated }, { headers });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update status";
    return NextResponse.json(
      { success: false, message },
      { status: 500, headers },
    );
  }
}
