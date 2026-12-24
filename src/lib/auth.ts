// src/lib/auth.ts
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secure-jwt-secret-key';

export interface SessionUser {
  id?: number;
  email?: string;
  identifier?: string;
  role?: string;
}

/**
 * Verifies the session token string and returns the decoded user payload.
 */
export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as SessionUser;
    return decoded;
  } catch (error) {
    // Token is invalid, expired, or malformed
    return null;
  }
}