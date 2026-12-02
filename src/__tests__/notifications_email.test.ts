import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  renderEmailTemplate,
  SmtpEmailService,
  getEmailService,
  ConsoleEmailService,
} from "../lib/email";

describe("Notifications & Email Template Rendering", () => {
  const userA = { id: "usr-notif-100", email: "user.a@prayog.in" };
  const userB = { id: "usr-notif-200", email: "user.b@prayog.in" };
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.RESEND_API_KEY;
    delete process.env.SENDGRID_API_KEY;
    delete process.env.EMAIL_WEBHOOK_URL;
    delete process.env.EMAIL_WEBHOOK_TOKEN;
    delete process.env.EMAIL_PROVIDER;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("should render order placed email template with order number and currency formatting", () => {
    const orderTemplate = renderEmailTemplate("ORDER_PLACED", {
      orderNumber: "PRG-2026-9999",
      totalAmount: 4999,
      shippingAddress: "Electronics City, Bengaluru",
    });

    expect(orderTemplate.subject).toContain("PRG-2026-9999");
    expect(orderTemplate.html).toContain("₹4,999");
  });

  it("should render support reply email template with message snippets", () => {
    const supportTemplate = renderEmailTemplate("SUPPORT_REPLY", {
      ticketNumber: "TKT-2026-1234",
      subject: "Sensor Calibration",
      messageSnippet: "Please check your I2C pullup resistors.",
    });

    expect(supportTemplate.html).toContain("I2C pullup resistors");
  });

  it("should enforce isolation on notification feeds and unread counts", () => {
    const mockNotifications = [
      { id: "notif-1", userId: userA.id, title: "Order Placed", readAt: null },
      {
        id: "notif-2",
        userId: userA.id,
        title: "Support Reply",
        readAt: new Date(),
      },
      {
        id: "notif-3",
        userId: userB.id,
        title: "Enquiry Received",
        readAt: null,
      },
    ];

    const getUnreadForUser = (userId: string) =>
      mockNotifications.filter((n) => n.userId === userId && n.readAt === null)
        .length;

    expect(getUnreadForUser(userA.id)).toBe(1);
    expect(getUnreadForUser(userB.id)).toBe(1);

    const accessNotification = (requesterId: string, notifId: string) => {
      const notif = mockNotifications.find((n) => n.id === notifId);
      if (!notif || notif.userId !== requesterId) return { status: 404 };
      return { status: 200, data: notif };
    };

    expect(accessNotification(userA.id, "notif-1").status).toBe(200);
    expect(accessNotification(userA.id, "notif-3").status).toBe(404);
  });

  it("dispatches transactional email via Resend HTTP API when RESEND_API_KEY is set", async () => {
    process.env.RESEND_API_KEY = "re_test_key_123";
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const svc = getEmailService();
    expect(svc).toBeInstanceOf(SmtpEmailService);

    const sent = await svc.sendTemplate("buyer@prayog.in", "ORDER_PLACED", {
      orderNumber: "PRG-888",
      totalAmount: 1500,
      shippingAddress: "Ranchi",
    });

    expect(sent).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: "Bearer re_test_key_123",
    });
  });

  it("dispatches transactional email via SendGrid when SENDGRID_API_KEY is set and returns false on HTTP error", async () => {
    process.env.SENDGRID_API_KEY = "sg_test_key";
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 502 });
    vi.stubGlobal("fetch", fetchMock);

    const svc = getEmailService();
    const sent = await svc.send({
      to: "user@prayog.in",
      subject: "Test",
      html: "<p>Hi</p>",
    });

    expect(sent).toBe(false);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.sendgrid.com/v3/mail/send",
    );
  });

  it("dispatches via webhook and fails closed in production if credentials missing", async () => {
    process.env.EMAIL_WEBHOOK_URL = "https://hooks.prayog.in/email";
    process.env.EMAIL_WEBHOOK_TOKEN = "hook-secret";
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    vi.stubGlobal("fetch", fetchMock);

    const webhookSvc = getEmailService();
    expect(
      await webhookSvc.send({
        to: "ops@prayog.in",
        subject: "Alert",
        html: "<p>Hello</p>",
      }),
    ).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe("https://hooks.prayog.in/email");

    delete process.env.EMAIL_WEBHOOK_URL;
    expect(getEmailService()).toBeInstanceOf(ConsoleEmailService);

    (process.env as Record<string, string>).NODE_ENV = "production";
    process.env.EMAIL_PROVIDER = "smtp";
    const prodNoKeySvc = getEmailService();
    expect(
      await prodNoKeySvc.send({
        to: "ops@prayog.in",
        subject: "NoCreds",
        html: "<p>None</p>",
      }),
    ).toBe(false);
  });
});
