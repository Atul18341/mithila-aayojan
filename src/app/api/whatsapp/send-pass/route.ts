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

function normalizeWaPhone(raw: string): string {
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
    const passId = String(body.passId || '').trim();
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

    // 3. Load guest pass & enforce explicit WhatsApp opt-in
    const passRes = await dbClient.query(
      `SELECT id, event_id, pass_code, guest_name, phone, whatsapp_opt_in, whatsapp_status
       FROM passes
       WHERE id = $1 AND event_id = $2
       LIMIT 1;`,
      [passId, eventId]
    );

    if (passRes.rowCount === 0) {
      return NextResponse.json({ success: false, message: 'Pass not found.' }, { status: 404 });
    }

    const pass = passRes.rows[0];
    if (!pass.whatsapp_opt_in) {
      return NextResponse.json(
        {
          success: false,
          code: 'OPT_IN_REQUIRED',
          message: 'Guest has not opted in for WhatsApp API messages. Use manual share instead.',
        },
        { status: 409 }
      );
    }

    const toPhone = normalizeWaPhone(pass.phone);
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
        { type: 'text', text: String(pass.guest_name) },
        { type: 'text', text: String(pass.pass_code) },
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
            components,
          },
        }),
        cache: 'no-store',
      }
    );

    const graphData = await graphRes.json().catch(() => ({}));
    const wamid: string | undefined = graphData?.messages?.[0]?.id;

    if (!graphRes.ok || !wamid) {
      const errCode = graphData?.error?.code ? String(graphData.error.code) : 'API_ERROR';
      await dbClient.query(
        `UPDATE passes
         SET whatsapp_status = 'failed', whatsapp_last_error = $2, updated_at = NOW()
         WHERE id = $1;`,
        [passId, errCode]
      );

      return NextResponse.json(
        { success: false, message: 'WhatsApp dispatch failed.', errorCode: errCode },
        { status: 502 }
      );
    }

    // 5. Persist WAMID and 'sent' status (rank 1)
    await dbClient.query(
      `UPDATE passes
       SET whatsapp_wamid = $2,
           whatsapp_status = 'sent',
           whatsapp_status_rank = GREATEST(COALESCE(whatsapp_status_rank, 0), 1),
           whatsapp_sent_at = NOW(),
           whatsapp_last_error = NULL,
           updated_at = NOW()
       WHERE id = $1;`,
      [passId, wamid]
    );

    return NextResponse.json({
      success: true,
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
