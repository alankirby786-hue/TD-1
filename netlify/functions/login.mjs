import bcrypt from 'bcryptjs';
import { sanity, signSession, sessionCookie, json, fail, verifyTurnstile, safeString, requireMethod } from './_lib.mjs';

export const handler = async (event) => {
  const methodErr = requireMethod(event, 'POST');
  if (methodErr) return methodErr;

  let data;
  try { data = JSON.parse(event.body || '{}'); } catch { return fail('Invalid request body'); }

  const email = safeString(data.email, 200).toLowerCase();
  const password = String(data.password || '');
  if (!email || !password) return fail('Email and password are required');

  const humanOk = await verifyTurnstile(data.turnstileToken);
  if (!humanOk) return fail('Human verification failed. Please reload the page and try again.');

  try {
    const user = await sanity().fetch(
      '*[_type == "accountHolder" && email == $email][0]{ userId, firstName, middleName, lastName, fullName, email, accountNumber, passwordHash, plainPassword }',
      { email }
    );

    if (!user) return fail('Invalid credentials', 401);

    const plainOk = user.plainPassword ? password === user.plainPassword : false;
    const hashOk = !plainOk && user.passwordHash ? await bcrypt.compare(password, user.passwordHash) : false;
    if (!hashOk && !plainOk) return fail('Invalid credentials', 401);

    const name = user.fullName || [user.firstName, user.middleName, user.lastName].filter(Boolean).join(' ') || 'User';
    const token = signSession({ sub: user.userId, email: user.email, name, accountNumber: user.accountNumber });

    return json(200, { success: true, userId: user.userId, email: user.email, name, accountNumber: user.accountNumber, redirect: '/dashboard/' }, { 'Set-Cookie': sessionCookie(token, event) });
  } catch (err) {
    console.error('login error', err?.message || err);
    return fail('Could not sign you in. Please try again.', 500);
  }
};
