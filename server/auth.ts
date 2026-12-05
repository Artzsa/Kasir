import crypto from 'node:crypto';
import type {NextFunction, Request, Response} from 'express';
import {getSetting} from './db.ts';
import type {StaffRole} from '../src/types.ts';

export const STAFF_COOKIE_NAME = 'tokokita_staff_session';

function getSecret(): string {
  return getSetting('auth_secret') || 'tokokita-local-dev-secret';
}

function getTokenVersion(): number {
  return Number(getSetting('token_version') || '1');
}

export function createStaffToken(role: StaffRole): string {
  const payload = Buffer.from(
    JSON.stringify({
      role,
      tv: getTokenVersion(),
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyStaffToken(token: string | undefined): StaffRole | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
      tv?: number;
    };
    if (
      (parsed.role !== 'admin' && parsed.role !== 'kitchen' && parsed.role !== 'cashier') ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now() ||
      parsed.tv !== getTokenVersion()
    ) {
      return null;
    }
    return parsed.role;
  } catch {
    return null;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export function extractStaffToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization;
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  const cookieToken = parseCookie(req.headers.cookie, STAFF_COOKIE_NAME);
  return bearer || cookieToken;
}

export function requireStaffAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractStaffToken(req);
  const role = verifyStaffToken(token);
  if (!role) {
    res.status(401).json({error: 'Sesi staf tidak valid atau sudah berakhir. Silakan masukkan PIN.'});
    return;
  }
  (req as Request & {staffRole?: StaffRole}).staffRole = role;
  next();
}

export function requireRole(...roles: StaffRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const role = verifyStaffToken(extractStaffToken(req));
    if (!role) {
      res.status(401).json({error: 'Sesi staf tidak valid atau sudah berakhir. Silakan masukkan PIN.'});
      return;
    }
    if (!roles.includes(role)) {
      res.status(403).json({error: 'Role staf ini tidak memiliki akses ke fitur tersebut.'});
      return;
    }
    (req as Request & {staffRole?: StaffRole}).staffRole = role;
    next();
  };
}

const orderBuckets = new Map<string, number[]>();

/** Simple in-memory rate limiter to prevent accidental double-taps or spam orders. */
export function orderRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 60_000;
  const maxRequests = 12;

  const timestamps = (orderBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    res.status(429).json({error: 'Terlalu banyak permintaan pesanan dalam 1 menit. Tunggu sebentar.'});
    return;
  }
  timestamps.push(now);
  orderBuckets.set(key, timestamps);
  next();
}

const loginFailures = new Map<string, number[]>();

/** Brute-force protection for staff PIN login: max 5 wrong attempts per 15 minutes per IP. */
export function loginRateLimit(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60_000;
  const maxAttempts = 5;

  const timestamps = (loginFailures.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxAttempts) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan PIN salah. Silakan tunggu 15 menit.',
    });
    return;
  }
  loginFailures.set(key, timestamps);
  next();
}

export function recordLoginFailure(ip: string | undefined): void {
  const key = ip || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60_000;
  const timestamps = (loginFailures.get(key) ?? []).filter((t) => now - t < windowMs);
  timestamps.push(now);
  loginFailures.set(key, timestamps);
}

export function clearLoginFailures(ip: string | undefined): void {
  loginFailures.delete(ip || 'unknown');
}
