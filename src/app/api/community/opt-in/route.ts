import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { db } from "@/lib/db";
import { getSecurityHeaders } from "@/lib/security";
import { getStaffOrAdminSession } from "@/lib/adminAuth";

const COMMUNITY_TOPICS = [
  "INTERNSHIP_UPDATES",
  "WORKSHOP_UPDATES",
  "NEW_PRODUCT_LAUNCHES",
  "DRONE_TRAINING",
  "LEARNING_HUB",
  "PROMOTIONAL_UPDATES",
] as const;

const FALLBACK_PATH = path.join("/tmp", "prayog_community_optins.json");

interface FallbackSubscriber {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  storeCode: string | null;
  source: string;
  orderNumber: string | null;
  optedIn: boolean;
  topics: string[];
  consentedAt: string;
}

function readFallbackSubscribers(): FallbackSubscriber[] {
  try {
    if (fs.existsSync(FALLBACK_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(FALLBACK_PATH, "utf-8"));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function writeFallbackSubscriber(entry: FallbackSubscriber) {
  try {
    const existing = readFallbackSubscribers();
    const filtered = existing.filter(
      (s) =>
        !(entry.phone && s.phone === entry.phone) &&
        !(entry.email && s.email === entry.email),
    );
    filtered.unshift(entry);
    fs.writeFileSync(FALLBACK_PATH, JSON.stringify(filtered, null, 2), "utf-8");
  } catch {
    // ignore
  }
}

// GET /api/community/opt-in - Admin/Staff authenticated list of consented subscribers
export async function GET() {
  const headers = getSecurityHeaders();
  const staff = await getStaffOrAdminSession();
  if (!staff) {
    return NextResponse.json(
      { success: false, message: "Authentication required." },
      { status: 401, headers },
    );
  }

  if (process.env.DATABASE_URL) {
    try {
      const subscribers = await db.communitySubscriber.findMany({
        where: { optedIn: true },
        orderBy: { consentedAt: "desc" },
        take: 250,
      });
      return NextResponse.json({ success: true, data: subscribers }, { headers });
    } catch {
      // fall back to /tmp store
    }
  }

  return NextResponse.json(
    { success: true, data: readFallbackSubscribers().filter((s) => s.optedIn) },
    { headers },
  );
}

// POST /api/community/opt-in - Consent-based community opt-in (walk-in or storefront)
export async function POST(req: NextRequest) {
  const headers = getSecurityHeaders();
  try {
    const body = (await req.json()) as {
      name?: string;
      phone?: string;
      email?: string;
      storeCode?: string;
      source?: string;
      orderNumber?: string;
      topics?: string[];
    };

    const name = (body.name || "Walk-in Customer").trim();
    const cleanPhone = (body.phone || "").replace(/\D/g, "").slice(-10) || null;
    const cleanEmail = (body.email || "").trim().toLowerCase() || null;

    if (!cleanPhone && !cleanEmail) {
      return NextResponse.json(
        {
          success: false,
          message: "Mobile number or email is required to join PRAYOG INDIA Community.",
        },
        { status: 400, headers },
      );
    }

    const requestedTopics = Array.isArray(body.topics)
      ? body.topics.filter((t) =>
          (COMMUNITY_TOPICS as readonly string[]).includes(t),
        )
      : [];
    const topics =
      requestedTopics.length > 0 ? requestedTopics : [...COMMUNITY_TOPICS];

    const storeCode = body.storeCode ? body.storeCode.toUpperCase().trim() : null;
    const source = (body.source || "WALK_IN").toUpperCase().trim();
    const orderNumber = body.orderNumber ? body.orderNumber.trim() : null;

    if (process.env.DATABASE_URL) {
      try {
        const existing = await db.communitySubscriber.findFirst({
          where: {
            OR: [
              ...(cleanPhone ? [{ phone: cleanPhone }] : []),
              ...(cleanEmail ? [{ email: cleanEmail }] : []),
            ],
          },
        });

        const saved = existing
          ? await db.communitySubscriber.update({
              where: { id: existing.id },
              data: {
                name,
                phone: cleanPhone || existing.phone,
                email: cleanEmail || existing.email,
                storeCode: storeCode || existing.storeCode,
                source,
                orderNumber: orderNumber || existing.orderNumber,
                optedIn: true,
                topics,
                consentedAt: new Date(),
              },
            })
          : await db.communitySubscriber.create({
              data: {
                name,
                phone: cleanPhone,
                email: cleanEmail,
                storeCode,
                source,
                orderNumber,
                optedIn: true,
                topics,
              },
            });

        return NextResponse.json(
          {
            success: true,
            message: "Successfully joined PRAYOG INDIA Community.",
            data: saved,
          },
          { status: 201, headers },
        );
      } catch (dbErr) {
        console.warn("[community/opt-in] DB unavailable, using fallback store:", dbErr);
      }
    }

    const fallbackEntry: FallbackSubscriber = {
      id: `comm-${Date.now()}`,
      name,
      phone: cleanPhone,
      email: cleanEmail,
      storeCode,
      source,
      orderNumber,
      optedIn: true,
      topics,
      consentedAt: new Date().toISOString(),
    };
    writeFallbackSubscriber(fallbackEntry);

    return NextResponse.json(
      {
        success: true,
        message: "Successfully joined PRAYOG INDIA Community.",
        data: fallbackEntry,
      },
      { status: 201, headers },
    );
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid request payload." },
      { status: 400, headers },
    );
  }
}
