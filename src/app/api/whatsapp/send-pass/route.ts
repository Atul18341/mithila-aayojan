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
    const passImageUrl = typeof body.passImageUrl === 'string' ? body.passImageUrl.trim() : '';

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

    // 3. Load guest record from public.guests (matches numeric id or qr_token)
    const guestRes = await dbClient.query(
      `SELECT
         g.id,
         g.event_id,
         g.name,
         g.phone,
         g.qr_token,
         g.type,
         g.whatsapp_opt_in,
         g.whatsapp_status,
         e.title AS event_title
       FROM public.guests g
       LEFT JOIN public.events e ON e.id = g.event_id
       WHERE g.event_id = $1
         AND (g.id::text = $2 OR g.qr_token = $2)
       LIMIT 1;`,
      [eventId, passId]
    );

    if (guestRes.rowCount === 0) {
      return NextResponse.json({ success: false, message: 'Guest pass not found.' }, { status: 404 });
    }

    const guest = guestRes.rows[0];
    const passCode = String(guest.qr_token || guest.id);

    const toPhone = normalizeWaPhone(guest.phone);
    if (!/^\d{10,15}$/.test(toPhone)) {
      return NextResponse.json({ success: false, message: 'Invalid recipient phone number.' }, { status: 400 });
    }

    const components: Array<Record<string, unknown>> = [];
    if (passImageUrl.startsWith('https://')) {
      components.push({
        type: 'header',
        parameters: [{ type: 'image', image: { link: passImageUrl } }],
      });
    }

    components.push({
      type: 'body',
      parameters: [
        { type: 'text', text: String(guest.name) },
        { type: 'text', text: String(guest.event_title || `Event #${guest.event_id}`) },
        { type: 'text', text: passCode },
      ],
    });

    // 4. Send approved Utility template via Meta Cloud API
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
          template: {
            name: WHATSAPP_TEMPLATE_NAME,
            language: { code: WHATSAPP_TEMPLATE_LANG },
            
          },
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
           whatsapp_status_rank = GREATEST(COALESCE(whatsapp_status_rank, 0), 1),
           whatsapp_sent_at = NOW(),
           whatsapp_error = NULL,
           server_updated_at = NOW()
       WHERE id = $1;`,
      [guest.id, wamid]
    );

    return NextResponse.json({
      success: true,
      guestId: guest.id,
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
