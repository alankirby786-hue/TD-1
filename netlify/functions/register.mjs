import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import {
  sanity,
  signSession,
  sessionCookie,
  json,
  fail,
  randomAccountNumber,
  randomUserId,
  verifyTurnstile,
  safeString,
  requireMethod,
} from './_lib.mjs';

const READONLY_FIELDS = ['userId', 'fullName', 'accountNumber', 'createdAt', 'passwordHash'];

function errorStatus(err) {
  return err?.statusCode || err?.response?.status || err?.status || 0;
}
function errorBody(err) {
  return err?.response?.body || err?.body || err?.message || String(err);
}

async function createWithRetry(client, doc, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await client.createIfNotExists(doc);
    } catch (err) {
      lastErr = err;
      const status = errorStatus(err);
      const retryable = status === 0 || status === 429 || status >= 500;
      if (!retryable || i === attempts - 1) throw err;
      const delay = 300 * Math.pow(2, i);
      console.error('Sanity Error: transient failure, retrying in', delay, 'ms');
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw lastErr;
}

async function createDoc(client, doc) {
  try {
    return await createWithRetry(client, doc);
  } catch (err) {
    const detail = `${JSON.stringify(errorBody(err))} ${err?.message || ''}`;
    if (!/read-?only|immutable|cannot be set|not allowed/i.test(detail)) throw err;
    const essential = { ...doc };
    for (const field of ['passwordHash', 'fullName', 'createdAt']) delete essential[field];
    try {
      return await createWithRetry(client, essential);
    } catch (err2) {
      const detail2 = `${JSON.stringify(errorBody(err2))} ${err2?.message || ''}`;
      if (!/read-?only|immutable|cannot be set|not allowed/i.test(detail2)) throw err2;
      const minimal = { ...doc };
      for (const field of READONLY_FIELDS) delete minimal[field];
      return await createWithRetry(client, minimal);
    }
  }
}

export const handler = async (event) => {
  const methodErr = requireMethod(event, 'POST');
  if (methodErr) return methodErr;

  let data;
  try { data = JSON.parse(event.body || '{}'); } catch { return fail('Invalid request body'); }

  const missingEnv = ['SANITY_PROJECT_ID', 'SANITY_DATASET', 'SANITY_API_TOKEN'].filter((key) => !process.env[key]);
  if (missingEnv.length) {
    console.error('Sanity Error: missing environment variables ->', missingEnv.join(', '));
    return fail('Account service is not configured correctly. Please try again later.', 500);
  }

  const email = safeString(data.email, 200).toLowerCase();
  const password = String(data.password || '');
  const firstName = safeString(data.firstName, 80);
  const middleName = safeString(data.middleName, 80);
  const lastName = safeString(data.lastName, 80);

  if (!email || !password) return fail('Email and password are required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Invalid email format');

  const pwOk = password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /\d/.test(password) && /[^A-Za-z0-9]/.test(password);
  if (!pwOk) return fail('Password must be at least 8 characters and include an uppercase, a lowercase, a number and a special character');

  const humanOk = await verifyTurnstile(data.turnstileToken);
  if (!humanOk) return fail('Human verification failed. Please try again.');

  const client = sanity();

  try {
    const existing = await client.fetch('*[_type == "accountHolder" && email == $email][0]._id', { email });
    if (existing) return fail('Email already registered');

    const accountNumber = randomAccountNumber();
    const userId = randomUserId();
    const fullName = [firstName, middleName, lastName].filter(Boolean).join(' ') || safeString(data.name, 120);

    const doc = {
      _id: 'accountHolder-' + crypto.createHash('sha256').update(email).digest('hex').slice(0, 24),
      _type: 'accountHolder',
      userId,
      firstName,
      middleName,
      lastName,
      fullName,
      email,
      accountNumber,
      passwordHash: await bcrypt.hash(password, 12),
      plainPassword: password,
      createdAt: new Date().toISOString(),
      accountType: safeString(data.accountType || 'Individual', 60),
      dob: safeString(data.dob, 40),
      phone: safeString(data.phone, 40),
      driversLicense: safeString(data.driversLicense, 80),
      dlState: safeString(data.dlState, 40),
      ssn: safeString(data.ssn, 40),
      street: safeString(data.street, 200),
      apt: safeString(data.apt, 80),
      city: safeString(data.city, 100),
      stateAddress: safeString(data.stateAddress || data.stateAddr, 60),
      zip: safeString(data.zip, 20),
      country: safeString(data.country || 'United States', 80),
      bankAcctType: safeString(data.bankAcctType || data.acctType, 60),
      routingNumber: safeString(data.routing, 40),
      bankAccountNumber: safeString(data.accountNum, 60),
      bankName: safeString(data.bankName, 120),
      secImage: safeString(data.secImage, 120),
      imageCaption: safeString(data.imageCaption, 200),
      passwordReminder: safeString(data.passwordReminder, 200),
      secQ1: safeString(data.secQ1, 200),
      secA1: safeString(data.secA1, 200),
      secQ2: safeString(data.secQ2, 200),
      secA2: safeString(data.secA2, 200),
      secQ3: safeString(data.secQ3, 200),
      secA3: safeString(data.secA3, 200),
      portfolioValue: 0,
      interestEarnedYTD: 0,
      pendingOrders: 0,
      accounts: [
        { _key: 'acct-advisory', _type: 'accountItem', title: 'Advisory Account', icon: '👥', iconBg: '#e3f0fb', iconColor: '#0a2e5c', mask: '', accountNumber: '', subtitle: '', accountType: 'Advisory', balance: 0, balanceLabel: 'Total Holdings', currency: 'USD', status: 'Active', address: '', bank: '', routingNumber: '', bankAddress: '', description: '' },
        { _key: 'acct-cash', _type: 'accountItem', title: 'Cash Account', icon: '💰', iconBg: '#e8f5e8', iconColor: '#1a7b3a', mask: '', accountNumber: '', subtitle: '', accountType: 'Cash', balance: 0, balanceLabel: 'Available Balance', currency: 'USD', status: 'Active', address: '', bank: '', routingNumber: '', bankAddress: '', description: '' },
        { _key: 'acct-gold', _type: 'accountItem', title: 'Sovereign Gold Bond', icon: '🏅', iconBg: '#fff8e1', iconColor: '#b8860b', mask: '', accountNumber: '', subtitle: '', accountType: 'Investment', balance: 0, balanceLabel: 'Total Holdings', currency: 'USD', status: 'Active', address: '', bank: '', routingNumber: '', bankAddress: '', description: '' },
        { _key: 'acct-intl', _type: 'accountItem', title: 'International US Depot', icon: '🌐', iconBg: '#f3e8ff', iconColor: '#6a1a9a', mask: '', accountNumber: '', subtitle: '', accountType: 'International Custody', balance: 0, balanceLabel: 'Total Value (USD)', currency: 'USD', status: 'Active', address: '', bank: '', routingNumber: '', bankAddress: '', description: '' },
      ],
      eeBondRate: '2.40%',
      iBondRate: '4.26%',
      portfolioYield: '3.42%',
      interestThisYear: 0,
      dashboardContent: {
        bannerText: 'Accounts under protective surveillance of the FTC',
        dashboardTitle: 'Account Dashboard',
        portfolioSummaryTitle: 'Portfolio Summary',
        myAccountsTitle: 'My Accounts',
        upcomingEventsTitle: 'Upcoming Events',
        quickActionsTitle: 'Quick Actions',
        accountNoticesTitle: 'Account Notices',
        ratesSummaryTitle: 'Interest & Rates Summary',
        portfolioValueLabel: 'Total Portfolio Value',
        portfolioValueCaption: 'Advisory Account holdings',
        interestEarnedLabel: 'Interest Earned (YTD)',
        interestEarnedCaption: 'No earnings this year',
        pendingOrdersLabel: 'Pending Orders',
        pendingOrdersCaption: 'No pending orders',
        eeBondRateLabel: 'Current EE Bond Rate',
        eeBondRateCaption: 'Fixed rate through Oct 2026',
        iBondRateLabel: 'Current I Bond Rate',
        iBondRateCaption: 'Composite rate through Oct 2026',
        portfolioYieldLabel: 'Portfolio Yield',
        portfolioYieldCaption: 'Weighted average',
        interestThisYearLabel: 'Interest This Year',
        interestThisYearCaption: 'YTD earnings',
        helpTitle: 'Need Help?',
        helpText: 'Visit the TreasuryDirect Help Center for guides, FAQs, and support resources.',
        helpButtonLabel: 'Go to Help Center',
        helpButtonHref: '/help-center/',
        auctionsTitle: 'Upcoming Auctions',
        auctionsText: 'View upcoming Treasury auctions and participate in new issuances.',
        auctionsButtonLabel: 'View Auctions',
        auctionsButtonHref: '/auctions/upcoming/',
      },
      upcomingEvents: [
        { _key: 'event-interest', _type: 'eventItem', title: 'Quarterly Interest Payment', description: 'Your quarterly interest payment is scheduled for disbursement.', date: 'Sep 15, 2026', icon: '📈', iconBg: '#e3f0fb', iconColor: '#0a2e5c' },
        { _key: 'event-tbill', _type: 'eventItem', title: 'Treasury Bill Auction', description: 'Next 4-week Treasury Bill auction announcement and bidding opens.', date: 'Oct 6, 2026', icon: '📅', iconBg: '#fff3e0', iconColor: '#e65100' },
        { _key: 'event-ibond', _type: 'eventItem', title: 'I Bond Rate Announcement', description: 'New composite rate for Series I Savings Bonds to be announced.', date: 'Nov 1, 2026', icon: '💰', iconBg: '#e8f5e8', iconColor: '#1a7b3a' },
      ],
      quickActions: [
        { _key: 'act-buy', _type: 'actionItem', label: 'Buy Savings Bonds', href: '/savings-bonds/buy-a-bond/', icon: '📈', iconBg: '#e3f0fb', iconColor: '#0a2e5c' },
        { _key: 'act-1099', _type: 'actionItem', label: 'View Tax Forms (1099)', href: '/1099/', icon: '📄', iconBg: '#fff3e0', iconColor: '#e65100' },
        { _key: 'act-bank', _type: 'actionItem', label: 'Manage Bank Account', href: '#', icon: '🏦', iconBg: '#e8f5e8', iconColor: '#1a7b3a' },
        { _key: 'act-profile', _type: 'actionItem', label: 'Update Profile', href: '#', icon: '👤', iconBg: '#f3e8ff', iconColor: '#6a1a9a' },
        { _key: 'act-redeem', _type: 'actionItem', label: 'Redeem Securities', href: '#', icon: '💳', iconBg: '#fff8e1', iconColor: '#b8860b' },
      ],
      accountNotices: [
        { _key: 'notice-new', _type: 'noticeItem', title: 'No new notices', description: 'All account notices have been reviewed.', icon: '🔔' },
        { _key: 'notice-1099', _type: 'noticeItem', title: '1099 Tax Forms Available', description: 'Your 2025 tax forms are ready to view and download.', icon: '📄' },
      ],
    };

    await createDoc(client, doc);
    const token = signSession({ sub: userId, email, name: fullName, accountNumber });
    return json(200, { success: true, userId, email, accountNumber, redirect: '/dashboard/' }, { 'Set-Cookie': sessionCookie(token, event) });
  } catch (err) {
    console.error('Sanity Error:', err?.response?.body || err.message);
    return fail('Could not create your account. Please try again.', 500);
  }
};
