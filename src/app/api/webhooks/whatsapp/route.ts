import crypto from "node:crypto";
import { NextRequest, NextResponse, after } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WhatsAppWebhookPayload = {
  object?: string;
  entry?: Array<{
    id?: string;
    changes?: Array<{
      field?: string;
      value?: {
        messaging_product?: string;
        metadata?: {
          phone_number_id?: string;
          display_phone_number?: string;
        };
        messages?: Array<{
          id: string;
          from: string;
          timestamp: string;
          type: string;
          text?: { body?: string };
        }>;
        statuses?: Array<{
          id: string;
          recipient_id: string;
          status: "sent" | "delivered" | "read" | "failed";
          timestamp: string;
          errors?: Array<{ code: number; title: string; message?: string }>;
        }>;
      };
    }>;
  }>;
};

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  const receivedHex = signatureHeader.slice("sha256=".length).trim();
  const expectedHex = crypto
    .createHmac("sha256", appSecret)
    .update(rawBody, "utf8")
    .digest("hex");

  const receivedBuf = Buffer.from(receivedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  if (
    receivedBuf.length === 0 ||
    receivedBuf.length !== expectedBuf.length
  ) {
    return false;
  }

  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

/**
 * GET /api/webhooks/whatsapp
 * One-time webhook verification handshake from Meta App Dashboard.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const mode = searchParams.get("hub.mode");
  const verifyToken = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  const expectedToken = process.env.WHATSAPP_VERIFY_TOKEN;
  if (!expectedToken) {
    return NextResponse.json(
      { error: "Webhook verify token not configured" },
      { status: 500 }
    );
  }

  if (mode === "subscribe" && verifyToken === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

/**
 * POST /api/webhooks/whatsapp
 * Verifies X-Hub-Signature-256 over the exact raw bytes, returns 200 quickly,
 * and processes inbound messages / delivery statuses asynchronously.
 */
export async function POST(req: NextRequest) {
  const appSecret = process.env.META_APP_SECRET;
  if (!appSecret) {
    return NextResponse.json(
      { error: "Meta app secret not configured" },
      { status: 500 }
    );
  }

  // Must read raw bytes BEFORE JSON.parse so HMAC matches Meta's wire payload.
  const rawBody = await req.text();
  const signature = req.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature, appSecret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let payload: WhatsAppWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as WhatsAppWebhookPayload;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  if (payload.object !== "whatsapp_business_account") {
    return NextResponse.json({ received: true }, { status: 200 });
  }

  after(async () => {
    await processWhatsAppPayload(payload);
  });

  return NextResponse.json({ received: true }, { status: 200 });
}

async function processWhatsAppPayload(payload: WhatsAppWebhookPayload) {
  for (const entry of payload.entry ?? []) {
    const wabaId = entry.id;

    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      const phoneNumberId = value.metadata?.phone_number_id;

      for (const message of value.messages ?? []) {
        // 1. Deduplicate by message.id in PostgreSQL / Prisma (unique constraint)
        // 2. Update last_inbound_at for the 24-hour customer service window
        console.log("[WA inbound]", {
          wabaId,
          phoneNumberId,
          messageId: message.id,
          from: message.from,
          type: message.type,
        });
      }

      for (const status of value.statuses ?? []) {
        // 1. Deduplicate / order monotonically using status.id + status.timestamp
        // 2. Map status.id (wamid) back to your outbound notification row
        console.log("[WA status]", {
          wabaId,
          phoneNumberId,
          messageId: status.id,
          status: status.status,
          errors: status.errors,
        });
      }
    }
  }
}
