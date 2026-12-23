import { readAdminSession, sanity, json, fail, requireMethod, safeString } from './_lib.mjs';

export const handler = async (event) => {
  const methodErr = requireMethod(event, 'POST');
  if (methodErr) return methodErr;

  const session = readAdminSession(event);
  if (!session) return fail('Unauthorized', 401);

  let data;
  try { data = JSON.parse(event.body || '{}'); } catch { return fail('Invalid request body'); }

  const id = safeString(data._id, 200);
  if (!id) return fail('Missing document _id');

  // Only allow updating known safe fields
  const allowed = new Set([
    'firstName','middleName','lastName','fullName','email','accountType','dob','phone','driversLicense','dlState','ssn',
    'street','apt','city','stateAddress','zip','country',
    'bankAcctType','routingNumber','bankAccountNumber','bankName',
    'secImage','imageCaption','passwordReminder','secQ1','secA1','secQ2','secA2','secQ3','secA3',
    'portfolioValue','interestEarnedYTD','pendingOrders','eeBondRate','iBondRate','portfolioYield','interestThisYear',
    'accounts','dashboardContent','upcomingEvents','quickActions','accountNotices'
  ]);

  const patch = {};
  for (const [k, v] of Object.entries(data)) {
    if (!allowed.has(k)) continue;
    if (typeof v === 'number') patch[k] = v;
    else if (typeof v === 'string') patch[k] = safeString(v, 2000);
    else if (Array.isArray(v) || (v && typeof v === 'object')) patch[k] = v; // allow structured fields (accounts etc.)
  }

  // Keep fullName in sync whenever name parts are edited, so the user's
  // dashboard (which prefers fullName) shows the updated name immediately.
  if (data.firstName !== undefined || data.middleName !== undefined || data.lastName !== undefined) {
    const current = await sanity().fetch('*[_id == $id][0]{firstName,middleName,lastName}', { id });
    const first = data.firstName !== undefined ? safeString(data.firstName, 80) : (current?.firstName || '');
    const middle = data.middleName !== undefined ? safeString(data.middleName, 80) : (current?.middleName || '');
    const last = data.lastName !== undefined ? safeString(data.lastName, 80) : (current?.lastName || '');
    patch.fullName = [first, middle, last].filter(Boolean).join(' ');
  }

  if (Object.keys(patch).length === 0) return fail('No valid fields to update');

  try {
    const updated = await sanity().patch(id).set(patch).commit({ returnDocuments: true });
    const { passwordHash, plainPassword, ...safe } = updated || {};
    return json(200, { success: true, user: safe });
  } catch (err) {
    console.error('admin-update-user error', err?.message || err);
    return fail('Could not update user.', 500);
  }
};
