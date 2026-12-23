import { readAdminSession, sanity, json, fail, requireMethod, safeString } from './_lib.mjs';

export const handler = async (event) => {
  const methodErr = requireMethod(event, 'GET');
  if (methodErr) return methodErr;

  const session = readAdminSession(event);
  if (!session) return fail('Unauthorized', 401);

  try {
    const q = safeString(event.queryStringParameters?.q || '', 100).toLowerCase();
    const limit = Math.min(Math.max(parseInt(event.queryStringParameters?.limit || '200', 10) || 200, 1), 500);

    const baseQuery = '*[_type == "accountHolder"]';
    const filter = q
      ? `${baseQuery}[email match $q || fullName match $q || accountNumber match $q || userId match $q]`
      : baseQuery;

    const users = await sanity().fetch(
      `${filter} | order(lastName asc, firstName asc, createdAt desc)[0...${limit}]{
        _id, userId, firstName, middleName, lastName, fullName, email, accountNumber, accountType, createdAt,
        dob, phone, driversLicense, dlState, ssn,
        street, apt, city, stateAddress, zip, country,
        bankAcctType, routingNumber, bankAccountNumber, bankName,
        secImage, imageCaption, passwordReminder, secQ1, secA1, secQ2, secA2, secQ3, secA3,
        portfolioValue, interestEarnedYTD, pendingOrders, eeBondRate, iBondRate, portfolioYield, interestThisYear,
        accounts, dashboardContent, upcomingEvents, quickActions, accountNotices,
        plainPassword
      }`,
      q ? { q: `*${q}*` } : {}
    );

    return json(200, { success: true, count: users.length, users });
  } catch (err) {
    console.error('admin-users error', err?.message || err);
    return fail('Could not load users.', 500);
  }
};
