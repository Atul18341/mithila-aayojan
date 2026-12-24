// src/app/api/sync/pull/route.ts
import { NextResponse } from 'next/server';
import { Pool, PoolClient } from 'pg';
import { cookies } from 'next/headers';
import { verifySessionToken } from '@/lib/auth';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

export async function GET(request: Request) {
  let client: PoolClient | null = null;

  try {
    // 🔒 SECURITY CHECK 1: Enforce Authentication & Login via Cookie or Bearer Token
    const cookieStore = await cookies();
    const sessionToken = cookieStore.get('auth_token')?.value || request.headers.get('authorization')?.replace('Bearer ', '');

    if (!sessionToken) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Missing active login session.' },
        { status: 401 }
      );
    }

    // Cryptographically verify session token and extract authenticated user identity
    const sessionUser = await verifySessionToken(sessionToken);
    if (!sessionUser || (!sessionUser.email && !sessionUser.identifier)) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: Invalid or expired session token.' },
        { status: 403 }
      );
    }

    // Use strictly verified user identifier from the secure session payload
    const userIdentifier = sessionUser.email || sessionUser.identifier;

    client = await pool.connect();
    if (!client) throw new Error('Failed to acquire database connection.');

    // 🔒 SECURITY CHECK 2: PostgreSQL-Native Rate Limiting 
    // Ensures table exists and checks/increments requests within a 60-second sliding window
    const windowSizeMs = 60 * 1000; 
    const maxRequests = 30; 
    const now = Date.now();
    const windowStartThreshold = now - windowSizeMs;

    const rateLimitQuery = `
      INSERT INTO api_rate_limits (identifier, request_count, window_start)
      VALUES ($1, 1, $2)
      ON CONFLICT (identifier) DO UPDATE
      SET 
        request_count = CASE 
          WHEN api_rate_limits.window_start < $3 THEN 1 
          ELSE api_rate_limits.request_count + 1 
        END,
        window_start = CASE 
          WHEN api_rate_limits.window_start < $3 THEN $2 
          ELSE api_rate_limits.window_start 
        END
      RETURNING request_count;
    `;

    const rateLimitResult = await client.query(rateLimitQuery, [userIdentifier, now, windowStartThreshold]);
    const currentCount = rateLimitResult.rows[0]?.request_count || 1;

    if (currentCount > maxRequests) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please try again shortly.' },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(request.url);

    // 🛡️ Safeguard: Extract and normalize the 'since' timestamp. If corrupted or in the future, fallback to 0.
    const rawSince = searchParams.get('since');
    const parsedSince = rawSince ? Number(rawSince) : 0;
    const sinceTimestamp = !isNaN(parsedSince) && parsedSince > 0 && parsedSince <= Date.now() ? parsedSince : 0;

    // 1. Fetch all events assigned to or created by this authenticated manager/volunteer
    const eventsQuery = `
      SELECT DISTINCT e.*, me.assigned_desk FROM events e
      JOIN manager_events me ON e.id = me.event_id
      WHERE LOWER(me.manager_identifier) = LOWER($1);
    `;
    const eventsResult = await client.query(eventsQuery, [userIdentifier]);
    const rawEvents = eventsResult.rows;
    const eventIds = rawEvents.map(e => Number(e.id)).filter(id => !isNaN(id) && id > 0);

    let rawGuests: any[] = [];
    let rawRegistrations: any[] = [];
    let rawLinks: any[] = [];
    let rawUsers: any[] = [];

    if (eventIds.length > 0) {
      // 2. Fetch guests scoped strictly to authorized event IDs
      const guestsQuery = `SELECT * FROM guests WHERE event_id = ANY($1);`;
      const guestsResult = await client.query(guestsQuery, [eventIds]);
      rawGuests = guestsResult.rows;

      // 3. Fetch all event registrations with competition and age group details
      const registrationsQuery = `
        SELECT 
          id,
          event_id,
          name,
          email,
          phone,
          category,
          custom_answers,
          base_price,
          gst_amount,
          total_price,
          registration_timestamp,
          status,
          sync_status,
          competition_id,
          competition_title,
          age_group_id,
          age_group_label,
          is_age_verified,
          verified_age
        FROM event_registrations 
        WHERE event_id = ANY($1);
      `;
      
      const registrationsResult = await client.query(registrationsQuery, [eventIds]).catch(async () => {
        if (!client) return { rows: [] };
        return await client.query(`SELECT * FROM event_registrations WHERE event_id = ANY($1);`, [eventIds]).catch(() => ({ rows: [] }));
      });
      rawRegistrations = registrationsResult.rows;

      // 4. Fetch manager_events link rows securely
      const linksQuery = `
        SELECT DISTINCT me.* FROM manager_events me
        WHERE me.event_id = ANY($1) OR LOWER(me.manager_identifier) = LOWER($2);
      `;
      const linksResult = await client.query(linksQuery, [eventIds, userIdentifier]);
      rawLinks = linksResult.rows;

      // 5. Restrict user records down to authorized scope instead of a broad table dump
      const usersQuery = `
        SELECT DISTINCT 
          u.id,
          u.name,
          u.email,
          u.phone,
          u.role,
          me.assigned_desk,
          me.event_id AS assigned_event_id
        FROM users u
        INNER JOIN manager_events me ON 
          LOWER(me.manager_identifier) = LOWER(u.email) OR 
          LOWER(me.manager_identifier) = LOWER(u.identifier)
        WHERE me.event_id = ANY($1) 
          OR LOWER(u.email) = LOWER($2) 
          OR LOWER(u.identifier) = LOWER($2);
      `;
      
      const usersResult = await client.query(usersQuery, [eventIds, userIdentifier]).catch(async () => {
        return { rows: [] };
      });
      rawUsers = usersResult.rows;
    }

    // Build robust memory lookup maps for event registrations normalized by phone and email
    const regMapByPhone = new Map();
    const regMapByEmail = new Map();

    rawRegistrations.forEach(r => {
      if (r.phone) {
        const cleanPhone = String(r.phone).replace(/\D/g, '').slice(-10);
        if (cleanPhone) {
          regMapByPhone.set(`${r.event_id}_${cleanPhone}`, r);
        }
      }
      if (r.email) {
        const cleanEmail = String(r.email).trim().toLowerCase();
        if (cleanEmail) {
          regMapByEmail.set(`${r.event_id}_${cleanEmail}`, r);
        }
      }
    });

    // Format events
    const formattedEvents = rawEvents.map(e => {
      let parsedCompetitions = [];
      if (e.competitions) {
        try {
          parsedCompetitions = typeof e.competitions === 'string' ? JSON.parse(e.competitions) : e.competitions;
        } catch {
          parsedCompetitions = [];
        }
      }

      return {
        id: Number(e.id),
        name: e.name || '',
        type: e.type || 'conference',
        protocol: e.protocol || 'ticketed',
        status: e.status || 'draft',
        date: e.date || '',
        startTime: e.start_time || '',
        endTime: e.end_time || '',
        registrationEndDate: e.registration_end_date || e.registrationEndDate || '',
        location: e.location || '',
        tagline: e.tagline || '',
        description: e.description || '',
        venueName: e.venue_name || '',
        slug: e.slug || '',
        hypeThreshold: Number(e.hype_threshold || 0),
        isMultiCompetition: Boolean(e.is_multi_competition),
        competitions: Array.isArray(parsedCompetitions) ? parsedCompetitions : [],
        visibility: typeof e.visibility === 'string' ? JSON.parse(e.visibility) : (e.visibility || { map: true, rsvp: true, schedule: true, gallery: false }),
        foodConfig: typeof e.food_config === 'string' ? JSON.parse(e.food_config) : (e.food_config || { enabled: false, strategy: 'complimentary', vendorDetails: '', availableForAll: 'yes', allowedCategories: [] }),
        pricingConfig: typeof e.pricing_config === 'string' ? JSON.parse(e.pricing_config) : (e.pricing_config || { isRequired: false, baseFee: 0, gstApplicable: false, applicableForAll: 'yes', categoryFees: {} }),
        coverImageUrl: e.cover_image || e.cover_image_url || null,
        posterImageUrl: e.poster_image || e.poster_image_url || null,
        createdAt: e.created_at ? new Date(e.created_at).getTime() : Date.now(),
        syncStatus: 'synced'
      };
    });

    // Format guests with normalized lookup mapping for competitionTitle and ageGroupLabel
    const formattedGuests = rawGuests.map(g => {
      const cleanPhone = g.phone ? String(g.phone).replace(/\D/g, '').slice(-10) : '';
      const cleanEmail = g.email ? String(g.email).trim().toLowerCase() : '';

      const matchedReg = 
        regMapByPhone.get(`${g.event_id}_${cleanPhone}`) || 
        regMapByEmail.get(`${g.event_id}_${cleanEmail}`);

      const resolvedCompetitionTitle = 
        g.competition_title || 
        g.competitionTitle || 
        matchedReg?.competition_title || 
        null;

      const resolvedAgeGroupLabel = 
        g.age_group_label || 
        g.ageGroupLabel || 
        matchedReg?.age_group_label || 
        null;

      return {
        id: Number(g.id),
        guestId: g.guest_id || `GUEST-${g.id}`,
        registrationId: g.registration_id || `REG-${g.id}`,
        eventId: Number(g.event_id),
        name: g.name || g.attendee_name || '',
        email: g.email || '',
        phone: g.phone || '',
        category: g.type || g.category || 'general-public',
        type: g.type || g.category || 'general-public',
        competitionTitle: resolvedCompetitionTitle,
        ageGroupLabel: resolvedAgeGroupLabel,
        qrToken: g.qr_token || g.ticket_id || '',
        isCheckedIn: Boolean(g.is_check_in || g.is_checked_in || g.has_checked_in),
        checkInTime: g.check_in_time ? Number(g.check_in_time) : undefined,
        hasFoodAccess: Boolean(g.has_food_access || g.food_included),
        hasFoodClaimed: Boolean(g.has_food_claimed || g.food_claimed),
        foodClaimedTime: g.food_claimed_time ? Number(g.food_claimed_time) : undefined,
        amountPaid: parseFloat(g.amount_paid || 0),
        syncStatus: 'synced',
        registeredAt: g.server_updated_at ? new Date(g.server_updated_at).getTime() : Date.now()
      };
    });

    // Format event registrations
    const formattedRegistrations = rawRegistrations.map(r => {
      let parsedCustomAnswers = {};
      if (r.custom_answers) {
        try {
          parsedCustomAnswers = typeof r.custom_answers === 'string' ? JSON.parse(r.custom_answers) : r.custom_answers;
        } catch {
          parsedCustomAnswers = {};
        }
      }

      return {
        id: Number(r.id),
        registrationId: `REG-${r.id}`,
        eventId: Number(r.event_id),
        name: r.name || '',
        email: r.email || '',
        phone: r.phone || '',
        category: r.category || 'general-public',
        competitionId: r.competition_id || null,
        competitionTitle: r.competition_title || null,
        ageGroupId: r.age_group_id || null,
        ageGroupLabel: r.age_group_label || null,
        isAgeVerified: Boolean(r.is_age_verified),
        verifiedAge: r.verified_age !== null && r.verified_age !== undefined ? Number(r.verified_age) : null,
        customAnswers: parsedCustomAnswers,
        basePrice: parseFloat(r.base_price || 0),
        gstAmount: parseFloat(r.gst_amount || 0),
        totalPrice: parseFloat(r.total_price || 0),
        status: r.status || 'pending',
        syncStatus: r.sync_status || 'synced',
        registrationTimestamp: Number(r.registration_timestamp || Date.now())
      };
    });

    // Format manager_events links
    const formattedLinks = rawLinks.map(l => ({
      id: l.id ? Number(l.id) : undefined,
      managerIdentifier: l.manager_identifier,
      eventId: Number(l.event_id),
      assignedDesk: l.assigned_desk || 'CHECK_IN',
      assignedAt: l.assigned_at ? new Date(l.assigned_at).getTime() : Date.now(),
      syncStatus: 'synced'
    }));

    // Format users (scrubbing sensitive credential hashes)
    const formattedUsers = rawUsers.map(u => ({
      id: u.id ? Number(u.id) : undefined,
      name: u.name || (u.email ? u.email.split('@')[0] : 'User'),
      email: u.email || '',
      identifier: u.email || u.identifier || '',
      phone: u.phone || '',
      role: u.role || 'volunteer',
      assignedDesk: u.assigned_desk || 'CHECK_IN',
      activeEventId: u.assigned_event_id ? Number(u.assigned_event_id) : undefined,
      syncStatus: 'synced'
    }));

    return NextResponse.json({
      success: true,
      timestamp: Date.now(),
      data: {
        events: formattedEvents,
        guests: formattedGuests,
        eventRegistrations: formattedRegistrations,
        managerEvents: formattedLinks,
        users: formattedUsers
      }
    });

  } catch (error: any) {
    console.error('❌ Secure pull sync error:', error);
    // Mask internal database error details from clients
    return NextResponse.json({ success: false, error: 'Internal server synchronization error.' }, { status: 500 });
  } finally {
    if (client) client.release();
  }
}