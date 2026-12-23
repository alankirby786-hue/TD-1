export default async (request, context) => {
  const url = new URL(request.url);
  const p = url.pathname;

  // Allow admin and APIs (admin APIs enforce auth themselves)
  if (p === '/admin' || p.startsWith('/admin/') || p.startsWith('/api/') || p === '/bot-check' || p === '/robots.txt') {
    return context.next();
  }

  // Allow static assets so admin panel and this page can render
  if (
    p.startsWith('/images/') ||
    p.startsWith('/styles/') ||
    p.startsWith('/scripts/') ||
    p.startsWith('/fonts/') ||
    p === '/favicon.ico'
  ) {
    return context.next();
  }

  const statusUrl = new URL('/api/site-status?public=1', url.origin);
  let locked = false;
  try {
    const resp = await fetch(statusUrl.toString(), {
      headers: { 'cache-control': 'no-store' }
    });
    if (resp.ok) {
      const data = await resp.json();
      locked = !!data?.locked;
    }
  } catch (_) {
    // fail open on status-check errors
    locked = false;
  }

  if (!locked) return context.next();

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connection Problem</title>
  <style>
    body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif;background:#fff;color:#202124;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}
    .box{max-width:560px;width:100%}
    .icon{font-size:52px;line-height:1;margin-bottom:18px;color:#5f6368}
    h1{margin:0 0 12px;font-size:24px;font-weight:500;color:#202124}
    p{margin:0 0 10px;color:#5f6368;font-size:15px;line-height:1.6}
    .code{margin-top:22px;color:#70757a;font-size:13px}
    .btn{margin-top:24px;display:inline-block;padding:10px 16px;border:1px solid #dadce0;border-radius:6px;background:#f8f9fa;color:#3c4043;font-size:14px;cursor:pointer}
  </style>
</head>
<body>
  <div class="box">
    <div class="icon">&#9888;</div>
    <h1>No internet</h1>
    <p>Try:</p>
    <p>• Checking the network cables, modem, and router<br>• Reconnecting to Wi-Fi<br>• <span style="color:#1a73e8">Running Windows Network Diagnostics</span></p>
    <div class="code">ERR_INTERNET_DISCONNECTED</div>
    <button class="btn" onclick="location.reload()">Reload</button>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate',
      'x-robots-tag': 'noindex, nofollow'
    }
  });
};

export const config = {
  path: '/*'
};
