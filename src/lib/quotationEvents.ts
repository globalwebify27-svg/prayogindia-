import { Prisma, QuotationEventType } from "@prisma/client";
import { db } from "@/lib/db";

export const QUOTATION_ADMIN_INCLUDE = {
  store: { select: { id: true, name: true, code: true, city: true } },
  items: true,
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      invoice: {
        select: {
          id: true,
          invoiceNumber: true,
          status: true,
          paidAmount: true,
          totalAmount: true,
          createdAt: true,
        },
      },
    },
  },
  revisions: { orderBy: { revisionNumber: "desc" as const } },
  proformaInvoices: { orderBy: { createdAt: "desc" as const } },
  invoices: {
    select: {
      id: true,
      invoiceNumber: true,
      status: true,
      paidAmount: true,
      totalAmount: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  _count: { select: { revisions: true } },
} satisfies Prisma.QuotationInclude;

export type QuotationEventInput = {
  quotationId: string;
  quoteNumber?: string | null;
  storeId?: string | null;
  type: QuotationEventType;
  payload?: Prisma.InputJsonValue;
};

type DbOrTx = Prisma.TransactionClient | typeof db;

/**
 * Write a quotation outbox event inside the SAME database transaction
 * as the quotation mutation so events are atomic with source-of-truth writes.
 */
export async function recordQuotationEvent(
  tx: DbOrTx,
  input: QuotationEventInput,
) {
  return tx.quotationEvent.create({
    data: {
      quotationId: input.quotationId,
      quoteNumber: input.quoteNumber ?? null,
      storeId: input.storeId ?? null,
      type: input.type,
      ...(input.payload !== undefined ? { payload: input.payload } : {}),
    },
  });
}

/**
 * Safely emit an outbox event (non-blocking helper for legacy non-tx paths).
 * Prefer recordQuotationEvent(tx, ...) inside db.$transaction whenever possible.
 */
export async function recordQuotationEventSafe(input: QuotationEventInput) {
  try {
    await recordQuotationEvent(db, input);
  } catch (err) {
    console.warn("[QuotationEvent] Failed to record event:", err);
  }
}

export async function getLatestQuotationEventId(
  storeIds?: string[] | null,
): Promise<number> {
  const where: Prisma.QuotationEventWhereInput =
    storeIds && storeIds.length > 0 ? { storeId: { in: storeIds } } : {};
  const latest = await db.quotationEvent.findFirst({
    where,
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return latest?.id ?? 0;
}
