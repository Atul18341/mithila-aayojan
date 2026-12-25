// src/app/api/webhooks/whatsapp/route.ts
import crypto from "node:crypto";
import { NextRequest, NextResponse, after } from "next/server";
import { Pool } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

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

const STATUS_RANK: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 0,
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
  const appSecret =
    process.env.META_APP_SECRET || process.env.WHATSAPP_APP_SECRET;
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
  let client;
  try {
    client = await pool.connect();

    for (const entry of payload.entry ?? []) {
      const wabaId = entry.id;

      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        const phoneNumberId = value.metadata?.phone_number_id;

        // 1. Delivery / read / failed status updates -> public.guests
        for (const status of value.statuses ?? []) {
          const wamid = status?.id;
          const nextStatus = status?.status;
          if (!wamid || !nextStatus) continue;

          const nextRank = STATUS_RANK[nextStatus] ?? 0;
          const errText =
            nextStatus === "failed"
              ? String(
                  status?.errors?.[0]?.title ||
                    status?.errors?.[0]?.message ||
                    status?.errors?.[0]?.code ||
                    "Delivery failed"
                ).slice(0, 500)
              : null;

          await client.query(
            `UPDATE public.guests
             SET whatsapp_status = CASE
                   WHEN $2 = 'failed' AND COALESCE(whatsapp_status_rank, 0) < 2 THEN 'failed'
                   WHEN COALESCE(whatsapp_status_rank, 0) <= $3 THEN $2
                   ELSE whatsapp_status
                 END,
                 whatsapp_status_rank = GREATEST(COALESCE(whatsapp_status_rank, 0), $3),
                 whatsapp_delivered_at = CASE
                   WHEN $2 = 'delivered' THEN COALESCE(whatsapp_delivered_at, NOW())
                   ELSE whatsapp_delivered_at
                 END,
                 whatsapp_read_at = CASE
                   WHEN $2 = 'read' THEN COALESCE(whatsapp_read_at, NOW())
                   ELSE whatsapp_read_at
                 END,
                 whatsapp_error = CASE
                   WHEN $2 = 'failed' THEN $4
                   WHEN $2 IN ('delivered', 'read') THEN NULL
                   ELSE whatsapp_error
                 END,
                 server_updated_at = NOW()
             WHERE whatsapp_message_id = $1`,
            [wamid, nextStatus, nextRank, errText]
          );

          console.log("[WA status]", {
            wabaId,
            phoneNumberId,
            messageId: wamid,
            status: nextStatus,
            errors: status.errors,
          });
        }

        // 2. Inbound messages & STOP / opt-out handling -> public.guests
        for (const message of value.messages ?? []) {
          const fromDigits = String(message?.from || "").replace(/\D/g, "");
          const textBody = String(message?.text?.body || "")
            .trim()
            .toUpperCase();

          if (
            fromDigits &&
            (textBody === "STOP" ||
              textBody === "UNSUBSCRIBE" ||
              textBody === "OPT OUT")
          ) {
            const last10 = fromDigits.slice(-10);
            await client.query(
              `UPDATE public.guests
               SET whatsapp_opt_in = false,
                   whatsapp_status = 'opted_out',
                   server_updated_at = NOW()
               WHERE right(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 10) = $1`,
              [last10]
            );
          }

          console.log("[WA inbound]", {
            wabaId,
            phoneNumberId,
            messageId: message.id,
            from: message.from,
            type: message.type,
          });
        }
      }
    }
  } catch (err: any) {
    console.error("[WA webhook DB error]", err?.message || err);
  } finally {
    if (client) client.release();
  }
}
