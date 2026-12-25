// src/app/api/whatsapp/send-pass/route.ts
import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';

export const runtime = 'nodejs';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secure-jwt-secret-key';
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WHATSAPP_TEMPLATE_NAME = process.env.WHATSAPP_PASS_TEMPLATE_NAME || 'event_pass_utility';
const WHATSAPP_TEMPLATE_LANG = process.env.WHATSAPP_PASS_TEMPLATE_LANG || 'en';
const GRAPH_API_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v21.0';

interface SessionPayload {
  id: string | number;
  identifier: string;
  role: string;
}

function normalizeWaPhone(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export async function POST(request: Request) {
  let dbClient;

  try {
    if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
      return NextResponse.json(
        { success: false, message: 'WhatsApp Cloud API environment variables are not configured.' },
        { status: 500 }
      );
    }

    // 1. Verify HTTP-only JWT session cookie
    const cookieStore = await cookies();
    const token = cookieStore.get('auth_token')?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: 'Unauthorized.' }, { status: 401 });
    }

    let session: SessionPayload;
    try {
      session = jwt.verify(token, JWT_SECRET) as SessionPayload;
    } catch {
      return NextResponse.json({ success: false, message: 'Invalid or expired session.' }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const passId = String(body.passId ?? '').trim();
    const eventId = Number(body.eventId);
    const requireOptIn = Boolean(body.requireOptIn);
    const templateComponents = Array.isArray(body.components) ? body.components : undefined;

    if (!passId || !Number.isFinite(eventId) || eventId <= 0) {
      return NextResponse.json(
        { success: false, message: 'passId and valid eventId are required.' },
        { status: 400 }
      );
    }

    dbClient = await pool.connect();

    // 2. Verify manager assignment for this event
    const accessCheck = await dbClient.query(
      `SELECT 1 FROM manager_events
       WHERE event_id = $1 AND LOWER(manager_identifier) = LOWER($2)
       LIMIT 1;`,
      [eventId, session.identifier]
    );

    if (accessCheck.rowCount === 0 && session.role !== 'admin') {
      return NextResponse.json(
        { success: false, message: 'Forbidden: operator is not assigned to this event.' },
        { status: 403 }
      );
    }

    // 3. Load guest record from public.guests (matches integer id or qr_token)
    const guestRes = await dbClient.query(
      `SELECT
         id,
         event_id,
         name,
         type,
         qr_token,
         phone,
         whatsapp_opt_in,
         whatsapp_status
       FROM public.guests
       WHERE event_id = $1
         AND (id::text = $2 OR LOWER(qr_token) = LOWER($2))
       LIMIT 1;`,
      [eventId, passId]
    );

    if (guestRes.rowCount === 0) {
      console.warn('WhatsApp send-pass lookup missed:', { eventId, passId });
      return NextResponse.json(
        { success: false, message: 'Guest pass not found.', debug: { eventId, passId } },
        { status: 404 }
      );
    }

    const guest = guestRes.rows[0];

    if (requireOptIn && !guest.whatsapp_opt_in) {
      return NextResponse.json(
        { success: false, message: 'Guest has not opted in for WhatsApp messages.' },
        { status: 409 }
      );
    }

    const toPhone = normalizeWaPhone(guest.phone);
    if (!/^\d{10,15}$/.test(toPhone)) {
      return NextResponse.json({ success: false, message: 'Invalid recipient phone number.' }, { status: 400 });
    }

    // 4. Send template via Meta Cloud API
    const templatePayload: Record<string, unknown> = {
      name: WHATSAPP_TEMPLATE_NAME,
      language: { code: WHATSAPP_TEMPLATE_LANG },
    };
    if (templateComponents && templateComponents.length > 0) {
      templatePayload.components = templateComponents;
    }

    const graphRes = await fetch(
      `https://graph.facebook.com/${GRAPH_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: toPhone,
          type: 'template',
          template: templatePayload,
        }),
        cache: 'no-store',
      }
    );

    const graphData = await graphRes.json().catch(() => ({}));
    const wamid: string | undefined = graphData?.messages?.[0]?.id;

    if (!graphRes.ok || !wamid) {
      const errCode = graphData?.error?.code ? String(graphData.error.code) : 'API_ERROR';
      const errMsg = String(graphData?.error?.message || `Meta API error (${graphRes.status})`).slice(0, 500);

      await dbClient.query(
        `UPDATE public.guests
         SET whatsapp_status = 'failed',
             whatsapp_error = $2,
             server_updated_at = NOW()
         WHERE id = $1;`,
        [guest.id, `${errCode}: ${errMsg}`]
      );

      return NextResponse.json(
        { success: false, message: 'WhatsApp dispatch failed.', errorCode: errCode, detail: errMsg },
        { status: 502 }
      );
    }

    // 5. Persist WAMID and 'sent' status on public.guests
    await dbClient.query(
      `UPDATE public.guests
       SET whatsapp_message_id = $2,
           whatsapp_status = 'sent',
           whatsapp_sent_at = NOW(),
           whatsapp_error = NULL,
           server_updated_at = NOW()
       WHERE id = $1;`,
      [guest.id, wamid]
    );

    return NextResponse.json({
      success: true,
      guestId: guest.id,
      qrToken: guest.qr_token,
      wamid,
      status: 'sent',
    });
  } catch (error: any) {
    console.error('WhatsApp send-pass error:', error?.message);
    return NextResponse.json({ success: false, message: 'Internal gateway error.' }, { status: 500 });
  } finally {
    if (dbClient) dbClient.release();
  }
}
