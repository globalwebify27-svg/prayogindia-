/**
 * Prayog India Provider-Independent Email Service (B9)
 * Supports HTTP transactional email delivery (Resend, SendGrid, or Webhook)
 * with development console logging fallback.
 */

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export type EmailTemplateData = Record<string, unknown>;

export interface EmailService {
  send(message: EmailMessage): Promise<boolean>;
  sendTemplate(
    to: string,
    templateType: string,
    data: EmailTemplateData,
  ): Promise<boolean>;
}

// 1. Development / Console Email Service Implementation
export class ConsoleEmailService implements EmailService {
  async send(message: EmailMessage): Promise<boolean> {
    console.log(
      `[EMAIL DISPATCH] To: ${message.to} | Subject: "${message.subject}"`,
    );
    return true;
  }

  async sendTemplate(
    to: string,
    templateType: string,
    data: EmailTemplateData,
  ): Promise<boolean> {
    const rendered = renderEmailTemplate(templateType, data);
    return await this.send({
      to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  }
}

// 2. Production HTTP / Transactional Email Service Implementation
export class SmtpEmailService implements EmailService {
  private fromAddress: string;

  constructor() {
    this.fromAddress = process.env.EMAIL_FROM || "support@prayogindia.com";
  }

  async send(message: EmailMessage): Promise<boolean> {
    try {
      const resendKey = process.env.RESEND_API_KEY?.trim();
      if (resendKey) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: this.fromAddress,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
          }),
        });
        if (!res.ok) {
          console.error(
            `[RESEND EMAIL FAILURE] HTTP ${res.status} sending to ${message.to}`,
          );
          return false;
        }
        return true;
      }

      const sendgridKey = process.env.SENDGRID_API_KEY?.trim();
      if (sendgridKey) {
        const content: Array<{ type: string; value: string }> = [];
        if (message.text) {
          content.push({ type: "text/plain", value: message.text });
        }
        content.push({ type: "text/html", value: message.html });

        const res = await fetch("https://api.sendgrid.com/v3/mail/send", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${sendgridKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            personalizations: [{ to: [{ email: message.to }] }],
            from: { email: this.fromAddress },
            subject: message.subject,
            content,
          }),
        });
        if (!res.ok) {
          console.error(
            `[SENDGRID EMAIL FAILURE] HTTP ${res.status} sending to ${message.to}`,
          );
          return false;
        }
        return true;
      }

      const webhookUrl = process.env.EMAIL_WEBHOOK_URL?.trim();
      if (webhookUrl) {
        const webhookToken = process.env.EMAIL_WEBHOOK_TOKEN?.trim();
        const res = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(webhookToken ? { Authorization: `Bearer ${webhookToken}` } : {}),
          },
          body: JSON.stringify({
            from: this.fromAddress,
            to: message.to,
            subject: message.subject,
            html: message.html,
            text: message.text,
          }),
        });
        if (!res.ok) {
          console.error(
            `[EMAIL WEBHOOK FAILURE] HTTP ${res.status} sending to ${message.to}`,
          );
          return false;
        }
        return true;
      }

      if (process.env.NODE_ENV === "production") {
        console.error(
          "[EMAIL SERVICE ERROR] No RESEND_API_KEY, SENDGRID_API_KEY, or EMAIL_WEBHOOK_URL configured.",
        );
        return false;
      }

      console.warn(
        `[EMAIL DEV FALLBACK] From: ${this.fromAddress} -> To: ${message.to} | "${message.subject}"`,
      );
      return true;
    } catch (err) {
      console.error("[EMAIL DISPATCH FAILURE] Failed to send email", err);
      return false; // Never throw so callers / DB transactions do not roll back
    }
  }

  async sendTemplate(
    to: string,
    templateType: string,
    data: EmailTemplateData,
  ): Promise<boolean> {
    const rendered = renderEmailTemplate(templateType, data);
    return await this.send({
      to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  }
}

function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

function asFormattedAmount(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value.toLocaleString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed.toLocaleString() : value;
  }
  return "0";
}

// 3. Email Template Renderer
export function renderEmailTemplate(
  templateType: string,
  data: EmailTemplateData,
): { subject: string; html: string; text: string } {
  switch (templateType) {
    case "ORDER_PLACED": {
      const orderNumber = asString(data.orderNumber);
      const formattedAmount = asFormattedAmount(data.totalAmount);
      const rawAmount = asString(data.totalAmount, "0");
      const shippingAddress = asString(data.shippingAddress);
      return {
        subject: `Order Confirmation #${orderNumber} - Prayog India`,
        html: `
          <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; color: #333;">
            <h2 style="color: #2563EB;">Thank you for your order!</h2>
            <p>Your order <strong>#${orderNumber}</strong> has been received and logged in our system.</p>
            <p><strong>Grand Total:</strong> ₹${formattedAmount}</p>
            <p><strong>Shipping Address:</strong> ${shippingAddress}</p>
            <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
            <p style="font-size: 12px; color: #888;">Prayog India — Educational STEM & Hardware Ecosystem</p>
          </div>
        `,
        text: `Order Confirmation #${orderNumber}\nGrand Total: ₹${rawAmount}\nShipping Address: ${shippingAddress}`,
      };
    }

    case "SUPPORT_REPLY": {
      const ticketNumber = asString(data.ticketNumber);
      const subject = asString(data.subject);
      const messageSnippet = asString(data.messageSnippet);
      return {
        subject: `New Reply on Support Ticket #${ticketNumber} - Prayog India`,
        html: `
          <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; color: #333;">
            <h3 style="color: #2563EB;">Support Ticket Update</h3>
            <p>There is a new reply on your ticket <strong>#${ticketNumber}</strong> ("${subject}"):</p>
            <blockquote style="background: #f9f9f9; border-left: 4px solid #2563EB; padding: 10px; font-style: italic;">
              ${messageSnippet}
            </blockquote>
            <p>Log in to your Prayog India customer account to view the full thread.</p>
          </div>
        `,
        text: `New Reply on Support Ticket #${ticketNumber}: "${messageSnippet}"`,
      };
    }

    case "SERVICE_ENQUIRY_RECEIVED": {
      const name = asString(data.name, "Customer");
      const serviceName = asString(data.serviceName);
      return {
        subject: `Service Enquiry Received - Prayog India`,
        html: `
          <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 20px; color: #333;">
            <h3 style="color: #2563EB;">Institutional Service Enquiry Received</h3>
            <p>Dear ${name},</p>
            <p>We have received your enquiry for <strong>"${serviceName}"</strong>.</p>
            <p>Our mechatronics & lab setup engineering team will contact you shortly.</p>
          </div>
        `,
        text: `Service Enquiry Received for "${serviceName}". Our engineering team will contact you shortly.`,
      };
    }

    case "STAFF_INVITE": {
      const storeName = asString(data.storeName, "Prayog India");
      const roleLabel = asString(data.roleLabel, "Staff");
      const name = asString(data.name);
      const username = asString(data.username);
      const setupUrl = asString(data.setupUrl);
      return {
        subject: `Activate Your ${storeName} ${roleLabel} Account`,
        html: `
          <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #1e293b;">
            <h2 style="color: #2563EB;">Welcome to Prayog India Operations</h2>
            <p>Hello <strong>${name}</strong>,</p>
            <p>You have been invited as <strong>${roleLabel}</strong> for <strong>${storeName}</strong> (Username: <code>${username}</code>).</p>
            <p>Please set your own password using the secure single-use activation link below (valid for 48 hours):</p>
            <p style="margin: 20px 0;">
              <a href="${setupUrl}" style="background:#2563EB;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Set Password &amp; Activate Account</a>
            </p>
            <p style="font-size: 12px; color: #64748b;">Or copy this link: ${setupUrl}</p>
          </div>
        `,
        text: `Hello ${name}, activate your ${storeName} account (${username}) by setting your password here: ${setupUrl}`,
      };
    }

    case "STAFF_PASSWORD_RESET": {
      const name = asString(data.name);
      const resetUrl = asString(data.resetUrl);
      return {
        subject: `Password Reset Request - Prayog India Staff Portal`,
        html: `
          <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 24px; color: #1e293b;">
            <h2 style="color: #2563EB;">Staff Password Reset</h2>
            <p>Hello <strong>${name}</strong>,</p>
            <p>Use this secure single-use link to reset your password (expires in 1 hour):</p>
            <p style="margin: 20px 0;">
              <a href="${resetUrl}" style="background:#2563EB;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;">Reset Password</a>
            </p>
            <p style="font-size: 12px; color: #64748b;">If you did not request this, you can safely ignore this message.</p>
          </div>
        `,
        text: `Hello ${name}, reset your Prayog India staff password using this link: ${resetUrl}`,
      };
    }

    default: {
      const msg = asString(data.message, "You have a new update.");
      return {
        subject: `Notification from Prayog India`,
        html: `<p>${msg}</p>`,
        text: msg,
      };
    }
  }
}

// 4. Factory Getter
export function getEmailService(): EmailService {
  const provider = (process.env.EMAIL_PROVIDER || "").toLowerCase();
  const hasTransportCredentials = Boolean(
    process.env.RESEND_API_KEY?.trim() ||
      process.env.SENDGRID_API_KEY?.trim() ||
      process.env.EMAIL_WEBHOOK_URL?.trim(),
  );

  if (
    hasTransportCredentials ||
    provider === "smtp" ||
    provider === "sendgrid" ||
    provider === "resend" ||
    provider === "webhook"
  ) {
    return new SmtpEmailService();
  }
  return new ConsoleEmailService();
}

/** Convenience helper function to dispatch emails */
export async function sendEmail(message: EmailMessage): Promise<boolean> {
  return getEmailService().send(message);
}
