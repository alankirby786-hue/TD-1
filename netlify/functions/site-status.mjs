import { readAdminSession, sanity, json, fail, requireMethod } from './_lib.mjs';

const SETTINGS_ID = 'siteSettings';

async function getSettings() {
  const doc = await sanity().fetch('*[_id == $id][0]{ _id, locked }', { id: SETTINGS_ID });
  return { locked: !!doc?.locked };
}

export const handler = async (event) => {
  // Public status check
  if (event.httpMethod === 'GET' && event.queryStringParameters?.public === '1') {
    try {
      const settings = await getSettings();
      return json(200, { success: true, ...settings });
    } catch (err) {
      console.error('site-status public error', err?.message || err);
      // Fail open to avoid accidental lockout from config issues
      return json(200, { success: true, locked: false });
    }
  }

  const session = readAdminSession(event);
  if (!session) return fail('Unauthorized', 401);

  if (event.httpMethod === 'GET') {
    try {
      const settings = await getSettings();
      return json(200, { success: true, ...settings });
    } catch (err) {
      console.error('site-status admin get error', err?.message || err);
      return fail('Could not load site status.', 500);
    }
  }

  if (event.httpMethod === 'POST') {
    let data;
    try { data = JSON.parse(event.body || '{}'); } catch { return fail('Invalid request body'); }
    const locked = !!data.locked;
    try {
      await sanity().createIfNotExists({ _id: SETTINGS_ID, _type: 'siteSettings', locked: false });
      await sanity().patch(SETTINGS_ID).set({ locked, updatedAt: new Date().toISOString() }).commit();
      return json(200, { success: true, locked });
    } catch (err) {
      console.error('site-status admin set error', err?.message || err);
      return fail('Could not update site status.', 500);
    }
  }

  return fail('Method not allowed', 405);
};
