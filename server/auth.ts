import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { isD1Configured } from './d1.ts';
import { getEnv } from './env.ts';
import { refreshDbFromD1, type StoredUser } from './store.ts';

let fallbackSessionSecret: Buffer | null = null;

function getSessionSecret(): Buffer {
  const envSecret = getEnv('SESSION_SECRET')?.trim();
  if (envSecret && envSecret.length > 0) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!fallbackSessionSecret) {
    fallbackSessionSecret = crypto.randomBytes(32);
  }
  return fallbackSessionSecret;
}

export function getSessionSigningKey(): Buffer {
  return getSessionSecret();
}

const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface TokenPayload {
  uid: string;
  email: string;
  exp: number;
}

export function signSessionToken(user: StoredUser): string {
  const payload: TokenPayload = {
    uid: user.id,
    email: user.email,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: StoredUser;
}

export function authenticateSignedSessionHeader(
  authHeader: string | null | undefined
):
  | { ok: true; uid: string; email: string }
  | { ok: false; status: number; error: string } {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Authentication required. Please sign in.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    return { ok: false, status: 401, error: 'Session expired or invalid. Please sign in again.' };
  }
  return { ok: true, uid: payload.uid, email: payload.email };
}

export async function authenticateUserHeader(
  authHeader: string | null | undefined
): Promise<
  | { ok: true; user: StoredUser }
  | { ok: false; status: number; error: string; approvalStatus?: string }
> {
  const signed = authenticateSignedSessionHeader(authHeader);
  if (signed.ok === false) {
    return signed;
  }
  const payload = { uid: signed.uid };

  const db = await refreshDbFromD1();
  const user = db.users.find((u) => u.id === payload.uid);
  if (!user) {
    return { ok: false, status: 401, error: 'User account not found.' };
  }
  if (user.approvalStatus !== 'approved') {
    return {
      ok: false,
      status: 403,
      error:
        user.approvalStatus === 'rejected'
          ? 'Your account access was declined by an administrator.'
          : 'Your account is awaiting administrator approval.',
      approvalStatus: user.approvalStatus,
    };
  }

  return { ok: true, user };
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const auth = await authenticateUserHeader(req.headers.authorization);
    if (auth.ok === false) {
      res.status(auth.status).json(
        auth.approvalStatus
          ? { error: auth.error, approvalStatus: auth.approvalStatus }
          : { error: auth.error }
      );
      return;
    }

    req.user = auth.user;
    next();
  } catch (err) {
    next(err);
  }
}

interface AdminTokenPayload {
  role: 'admin';
  email: string;
  exp: number;
}

export function signAdminToken(email: string): string {
  const payload: AdminTokenPayload = {
    role: 'admin',
    email,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (parsed.role !== 'admin' || !parsed.email || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AdminRequest extends Request {
  adminEmail?: string;
}

export function authenticateAdminHeader(
  authHeader: string | null | undefined
): { ok: true; email: string } | { ok: false; status: number; error: string } {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Admin authentication required.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const payload = verifyAdminToken(token);
  if (!payload) {
    return { ok: false, status: 401, error: 'Admin session expired or invalid.' };
  }
  return { ok: true, email: payload.email };
}

export function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const auth = authenticateAdminHeader(req.headers.authorization);
  if (auth.ok === false) {
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  req.adminEmail = auth.email;
  next();
}

