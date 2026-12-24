// src/app/api/auth/signup/route.ts
import { NextResponse } from 'next/server';
import { Pool } from 'pg';
import argon2 from 'argon2';

export const runtime = 'nodejs';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: true },
});

export async function POST(request: Request) {
  let dbClient;
  try {
    const body = await request.json().catch(() => ({}));
    const cleanIdentifier = String(body.identifier || '').trim().toLowerCase();
    const cleanName = String(body.name || '').trim();
    const password = String(body.password || '');

    if (!cleanIdentifier || !cleanName || password.length < 6) {
      return NextResponse.json(
        { success: false, message: 'Invalid registration parameters.' },
        { status: 400 }
      );
    }

    dbClient = await pool.connect();

    const existing = await dbClient.query(
      'SELECT id FROM users WHERE LOWER(identifier) = $1 LIMIT 1;',
      [cleanIdentifier]
    );
    if (existing.rowCount && existing.rowCount > 0) {
      return NextResponse.json(
        { success: false, message: 'This executive identity string is already registered.' },
        { status: 409 }
      );
    }

    // Argon2id PHC string (starts with "$argon2id$v=19$...")
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536, // 64 MiB
      timeCost: 3,
      parallelism: 4,
    });

    const inserted = await dbClient.query(
      `INSERT INTO users (identifier, name, password_hash, role, created_at)
       VALUES ($1, $2, $3, 'manager', NOW())
       RETURNING id, identifier, name, role;`,
      [cleanIdentifier, cleanName, passwordHash]
    );

    return NextResponse.json(
      {
        success: true,
        user: inserted.rows[0],
        passwordHash, // Safe to mirror locally only if your Dexie schema expects a hash; omit if not needed
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('Signup Argon2id error:', err?.message);
    return NextResponse.json(
      { success: false, message: 'Unable to provision manager workspace.' },
      { status: 500 }
    );
  } finally {
    if (dbClient) dbClient.release();
  }
}
