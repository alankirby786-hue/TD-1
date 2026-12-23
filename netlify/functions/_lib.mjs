import { createClient } from '@sanity/client';
import jwt from 'jsonwebtoken';
import * as cookie from 'cookie';

export const COOKIE_NAME = 'td_session';
export const ADMIN_COOKIE_NAME = 'td_admin_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;
const ADMIN_SESSION_MAX_AGE = 60 * 60 * 8;

export function sanity() {
  return createClient({
    projectId: process.env.SANITY_PROJECT_ID,
    dataset: process.env.SANITY_DATASET || 'production',
    apiVersion: '2024-10-01',
    token: process.env.SANITY_API_TOKEN,
    useCdn: false,
  });
}

function secret() {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 16) return s;
  // Fallback only for local/dev; production should always set JWT_SECRET.
  return 'dev-only-insecure-jwt-secret-change-me-please';
}

export function signSession(payload) {
  return jwt.sign(payload, secret(), { expiresIn: '30d' });
}

export function signAdminSession(payload) {
  return jwt.sign({ ...payload, role: 'admin' }, secret(), { expiresIn: '8h' });
}

export function getHeader(event, name) {
  const headers = event.headers || {};
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key];
  }
  return '';
}

function parseCookie(event) {
  const raw = getHeader(event, 'cookie');
  if (!raw) return {};
  try { return cookie.parse(raw); } catch { return {}; }
}

export function readSession(event) {
  const parsed = parseCookie(event);
  const token = parsed[COOKIE_NAME];
  if (!token) return null;
  try {
    return jwt.verify(token, secret());
  } catch (_) {
    return null;
  }
}

export function readAdminSession(event) {
  const parsed = parseCookie(event);
  const token = parsed[ADMIN_COOKIE_NAME];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, secret());
    if (payload?.role !== 'admin') return null;
    return payload;
  } catch (_) {
    return null;
  }
}

export function isSecure(event) {
  const proto = getHeader(event, 'x-forwarded-proto');
  if (proto) return proto.split(',')[0].trim() === 'https';
  // Netlify always serves over https in prod; default to secure.
  return true;
}

export function sessionCookie(token, event) {
  return cookie.serialize(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure(event),
    path: '/',
    maxAge: SESSION_MAX_AGE,
  });
}

export function adminSessionCookie(token, event) {
  return cookie.serialize(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecure(event),
    path: '/',
    maxAge: ADMIN_SESSION_MAX_AGE,
  });
}

export function clearCookie(event) {
  return cookie.serialize(COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure(event),
    path: '/',
    maxAge: 0,
  });
}

export function clearAdminCookie(event) {
  return cookie.serialize(ADMIN_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: isSecure(event),
    path: '/',
    maxAge: 0,
  });
}

export function json(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
    body: JSON.stringify(body),
  };
}

export function fail(message, statusCode = 400) {
  return json(statusCode, { success: false, error: message });
}

export function randomAccountNumber() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return 'ADVP' + out;
}

export function randomUserId() {
  return 'user_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
}

export async function verifyTurnstile(token) {
  const secretKey = process.env.TURNSTILE_SECRET;
  // If no Turnstile secret is configured, don't block (site may not use it).
  if (!secretKey) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret: secretKey, response: token });
    const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body,
    }).then((r) => r.json());
    return !!result.success;
  } catch (_) {
    return false;
  }
}

export function safeString(v, max = 500) {
  return String(v ?? '').trim().slice(0, max);
}

export function requireMethod(event, method) {
  if (event.httpMethod !== method) return fail('Method not allowed', 405);
  return null;
}
