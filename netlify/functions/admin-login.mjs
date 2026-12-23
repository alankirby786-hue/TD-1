import { sanity, signAdminSession, adminSessionCookie, clearAdminCookie, json, fail, safeString, requireMethod, readAdminSession } from './_lib.mjs';

const ADMIN_USER = 'admin';
const ADMIN_PASS = 'SECURE786$';

export const handler = async (event) => {
  // Logout
  if (event.httpMethod === 'GET' && event.queryStringParameters?.action === 'logout') {
    return {
      statusCode: 303,
      headers: { Location: '/admin/', 'Set-Cookie': clearAdminCookie(event), 'Cache-Control': 'no-store' },
      body: '',
    };
  }

  // Session check
  if (event.httpMethod === 'GET') {
    const session = readAdminSession(event);
    return json(200, { authenticated: !!session, user: session?.sub || null });
  }

  const methodErr = requireMethod(event, 'POST');
  if (methodErr) return methodErr;

  let data;
  try { data = JSON.parse(event.body || '{}'); } catch { return fail('Invalid request body'); }

  const username = safeString(data.username, 100);
  const password = String(data.password || '');

  if (username !== ADMIN_USER || password !== ADMIN_PASS) {
    return fail('Invalid admin credentials', 401);
  }

  // Verify Sanity connectivity (optional but useful)
  try {
    await sanity().fetch('count(*[_type == "accountHolder"])');
  } catch (e) {
    console.error('Admin login: sanity check failed', e?.message || e);
    // Still allow login; dashboard will show error if data can't load
  }

  const token = signAdminSession({ sub: ADMIN_USER });
  return json(200, { success: true, redirect: '/admin/dashboard.html' }, { 'Set-Cookie': adminSessionCookie(token, event) });
};
