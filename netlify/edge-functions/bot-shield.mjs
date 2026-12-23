// bot-shield.mjs - Netlify Edge Function (PROPOSAL, not deployed)
//
// Blocks declared crawlers (search engines, AI crawlers, SEO/scraper bots) and
// challenges suspicious clients with Cloudflare Turnstile. Normal browser
// traffic passes through untouched.
//
// Env vars:
//   TURNSTILE_SECRET   required for challenges (already configured on the site)
//   BOT_SHIELD_SECRET  recommended dedicated HMAC secret (falls back to JWT_SECRET)
//   BOT_SHIELD_MODE    "risk" (default) or "all" (challenge every new visitor)

const COOKIE_NAME = 'td_bot_pass';
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const TURNSTILE_SITEKEY = '0x4AAAAAAG90FeVg_CUu15XG';
const TURNSTILE_VERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// Declared crawlers: blocked on every path. User-Agent matching is spoofable,
// which is why suspicious clients also get a Turnstile challenge below.
const BOT_UA = [
  // Google
  /googlebot/i, /google-inspectiontool/i, /googleother/i, /storebot-google/i,
  /mediapartners-google/i, /adsbot-google/i, /apis-google/i, /feedfetcher-google/i,
  /google-read-aloud/i, /google-agent/i, /google-gemini/i,
  // Microsoft / Bing
  /bingbot/i, /bingpreview/i, /msnbot/i, /adidxbot/i, /copilot/i,
  // Other search engines
  /duckduckbot/i, /baiduspider/i, /yandex/i, /sogou/i, /exabot/i, /seznambot/i,
  /naver/i, /applebot/i, /petalbot/i, /bytespider/i, /amazonbot/i,
  // OpenAI
  /gptbot/i, /oai-searchbot/i, /chatgpt/i, /openai/i,
  // Anthropic
  /claudebot/i, /claude-user/i, /claude-searchbot/i, /claude/i, /anthropic/i,
  // Other AI / LLM crawlers
  /cohere-ai/i, /perplexity/i, /mistralai/i, /meta-externalagent/i,
  /meta-externalfetcher/i, /facebookbot/i, /facebookexternalhit/i,
  /imagesiftbot/i, /youbot/i, /omgili/i,
  // Common Crawl / archives
  /ccbot/i, /commoncrawl/i, /ia_archiver/i, /archive\.org_bot/i, /neevabot/i,
  // SEO / scraping / social unfurlers
  /semrushbot/i, /ahrefsbot/i, /mj12bot/i, /dotbot/i, /rogerbot/i,
  /screaming ?frog/i, /sitebulb/i, /serpstat/i, /dataforseo/i, /zoominfobot/i,
  /diffbot/i, /tiktokspider/i, /bitdiscovery/i, /biglotron/i, /vkshare/i,
  /twitterbot/i, /linkedinbot/i, /slackbot/i, /telegrambot/i, /discordbot/i,
  /whatsapp/i, /pinterestbot/i, /redditbot/i, /tumblr/i, /embedly/i, /iframely/i,
];

// Non-browser / automation clients: blocked.
const AUTOMATION_UA = [
  /headless/i, /puppeteer/i, /playwright/i, /selenium/i, /phantomjs/i, /slimerjs/i,
  /electron\//i, /nightmare/i, /lighthouse/i, /pagespeed/i, /gtmetrix/i,
  /pingdom/i, /uptimerobot/i, /statuscake/i, /newrelic/i, /datadogsynthetics/i,
  /curl\//i, /wget\//i, /libcurl/i, /python-requests/i, /python-urllib/i,
  /aiohttp/i, /\bhttpx\//i, /axios\//i, /node-fetch/i, /undici/i,
  /go-http-client/i, /okhttp/i, /java\//i, /libwww-perl/i, /httpclient/i,
  /apache-httpclient/i, /guzzle/i, /postmanruntime/i, /insomnia/i, /scrapy/i,
  /mechanize/i, /ruby/i, /lua-resty/i, /powershell/i, /winhttp/i,
  /masscan/i, /nmap/i, /zgrab/i, /nikto/i, /sqlmap/i, /nuclei/i,
  /feroxbuster/i, /gobuster/i, /dirbuster/i, /wfuzz/i, /ffuf/i, /whatweb/i, /wpscan/i,
];

const encoder = new TextEncoder();

function env(name) {
  return (
    globalThis.Netlify?.env?.get?.(name) ??
    globalThis.Deno?.env?.get?.(name) ??
    globalThis.process?.env?.[name] ??
    ''
  );
}

function log(action, reason, path, ua) {
  try {
    console.log(JSON.stringify({
      tag: 'bot-shield',
      action,
      reason,
      path: String(path || '').slice(0, 200),
      ua: String(ua || '').slice(0, 120),
    }));
  } catch (_) { /* logging must never break a request */ }
}

function parseCookies(raw) {
  const out = {};
  for (const part of String(raw || '').split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

function getSecret() {
  // Dedicated secret recommended; JWT_SECRET is an acceptable fallback because
  // the HMAC input is domain-separated with the "bot-shield:" prefix.
  return env('BOT_SHIELD_SECRET') || env('JWT_SECRET') || 'dev-only-bot-shield-secret';
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(payload) {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode('bot-shield:' + payload));
  return b64url(new Uint8Array(sig));
}

export async function createPass() {
  const exp = Math.floor(Date.now() / 1000) + COOKIE_MAX_AGE;
  const payload = `v1.${exp}`;
  return `${payload}.${await sign(payload)}`;
}

export async function verifyPass(value) {
  if (!value) return false;
  const parts = String(value).split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = await sign(`v1.${exp}`);
  return timingSafeEqual(expected, parts[2]);
}

function timingSafeEqual(a, b) {
  const x = String(a);
  const y = String(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return diff === 0;
}

async function verifyTurnstile(token) {
  const secret = env('TURNSTILE_SECRET');
  if (!secret || !token) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    const r = await fetch(TURNSTILE_VERIFY, { method: 'POST', body });
    const d = await r.json();
    return !!d.success;
  } catch (_) {
    return false;
  }
}

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function challengePage(next, error = '') {
  return new Response(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>Verifying your browser</title>
  <style>
    *{box-sizing:border-box}
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;background:#f4f6f9;color:#1a1a2e;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}
    .card{width:100%;max-width:440px;background:#fff;border:1px solid #e5e9f0;border-radius:14px;box-shadow:0 8px 24px rgba(10,46,92,.08);padding:28px}
    h1{margin:0 0 8px;font-size:1.4rem;color:#0a2e5c}
    p{margin:0 0 18px;color:#5a6a7a;font-size:.95rem;line-height:1.5}
    .cf-turnstile{margin:16px 0}
    button{width:100%;padding:12px 16px;border:0;border-radius:8px;background:#0a2e5c;color:#fff;font-size:1rem;font-weight:700;cursor:pointer}
    button:hover{background:#083055}
    .err{margin:14px 0 0;padding:10px 12px;border-radius:8px;background:#fef2f2;color:#b42318;border:1px solid #fecaca;font-size:.9rem}
    .note{margin:16px 0 0;font-size:.8rem;color:#6b7280}
  </style>
</head>
<body>
  <main class="card">
    <h1>Verifying your browser</h1>
    <p>This quick check keeps automated traffic away. It only takes a moment.</p>
    <form method="POST" action="/bot-check">
      <input type="hidden" name="next" value="${escapeHtml(next)}">
      <div class="cf-turnstile" data-sitekey="${TURNSTILE_SITEKEY}" data-theme="light"></div>
      <button type="submit">Continue</button>
    </form>
    ${error ? `<p class="err">${escapeHtml(error)}</p>` : ''}
    <p class="note">If you have cookies or scripts disabled, this check cannot complete.</p>
  </main>
  <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>
</body>
</html>`, {
    status: error ? 403 : 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
    },
  });
}

async function handleBotCheck(request) {
  let form;
  try {
    form = await request.formData();
  } catch (_) {
    return challengePage('/', 'Invalid request. Please try again.');
  }
  const token = String(form.get('cf-turnstile-response') || '');
  const rawNext = String(form.get('next') || '/');
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/';
  const ok = await verifyTurnstile(token);
  if (!ok) {
    log('challenge-failed', 'turnstile', next, '');
    return challengePage(next, 'Verification failed. Please try again.');
  }
  const pass = await createPass();
  return new Response(null, {
    status: 303,
    headers: {
      Location: next,
      'Set-Cookie': `${COOKIE_NAME}=${pass}; Path=/; Max-Age=${COOKIE_MAX_AGE}; HttpOnly; Secure; SameSite=Lax`,
      'Cache-Control': 'no-store',
    },
  });
}

// Pure decision logic, exported so it can be tested locally.
export function classify({ ua, headers, mode = 'risk' }) {
  const u = String(ua || '').trim();

  if (BOT_UA.some((re) => re.test(u))) return { action: 'block', reason: 'declared-bot' };
  if (AUTOMATION_UA.some((re) => re.test(u))) return { action: 'block', reason: 'automation-client' };

  // Only page navigations are ever challenged; assets, APIs and form POSTs
  // must keep working or the site breaks.
  const isNavigation =
    (headers.get('sec-fetch-mode') || '') === 'navigate' ||
    (headers.get('accept') || '').includes('text/html');

  if (!isNavigation) return { action: 'allow', reason: 'non-navigation' };
  if (mode === 'all') return { action: 'challenge', reason: 'mode-all' };

  if (!u) return { action: 'challenge', reason: 'empty-ua' };
  if (!headers.get('sec-fetch-mode')) return { action: 'challenge', reason: 'missing-sec-fetch' };
  if (!headers.get('accept-language')) return { action: 'challenge', reason: 'missing-accept-language' };
  if (!/mozilla/i.test(u)) return { action: 'challenge', reason: 'non-browser-ua' };
  if (/chrome\//i.test(u) && !headers.get('sec-ch-ua') && !/(edg|opr|brave)\//i.test(u)) {
    return { action: 'challenge', reason: 'chrome-without-client-hints' };
  }
  return { action: 'allow', reason: 'looks-human' };
}

export default async (request, context) => {
  const url = new URL(request.url);
  const path = url.pathname;

  // robots.txt is always served so cooperative crawlers can read the rules.
  if (path === '/robots.txt') return context.next();

  if (path === '/bot-check') {
    if (request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    return handleBotCheck(request);
  }

  const ua = request.headers.get('user-agent') || '';
  const mode = (env('BOT_SHIELD_MODE') || 'risk').toLowerCase();
  const decision = classify({ ua, headers: request.headers, mode });

  if (decision.action === 'block') {
    log('block', decision.reason, path, ua);
    return new Response('Access denied', {
      status: 403,
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex, nofollow',
      },
    });
  }

  // Never challenge non-GET navigations (form submissions) - that could lose
  // a visitor's submitted data if their pass cookie expired mid-session.
  if (decision.action === 'challenge' && (request.method === 'GET' || request.method === 'HEAD')) {
    const cookies = parseCookies(request.headers.get('cookie'));
    if (!(await verifyPass(cookies[COOKIE_NAME]))) {
      log('challenge', decision.reason, path, ua);
      return challengePage(path + url.search);
    }
  }

  return context.next();
};

export const config = {
  path: '/*',
};
