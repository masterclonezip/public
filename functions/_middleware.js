import staticData from '../src/lib/staticData.json';

const EDGE_CLD_TRANSFORM_REGEX =
  /\/upload\/(?:(?:(?:w|h|c|f|q|b|g|r|e|t|ar|dpr|fl|bo|co|l|u|o|a|x|y|z|dn|dl|cs|pg|ac|af|br|du|eo|fps|ki|so|sp|vc|vs)_[a-zA-Z0-9_.:%-]+)(?:,(?:(?:w|h|c|f|q|b|g|r|e|t|ar|dpr|fl|bo|co|l|u|o|a|x|y|z|dn|dl|cs|pg|ac|af|br|du|eo|fps|ki|so|sp|vc|vs)_[a-zA-Z0-9_.:%-]+))*\/)*/;

function getEdgeSizedLogoUrl(url, size = 192) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return '';
  if (trimmed.includes('res.cloudinary.com') && trimmed.includes('/upload/')) {
    const cleanUrl = trimmed.replace(EDGE_CLD_TRANSFORM_REGEX, '/upload/');
    if (size > 0) {
      return cleanUrl.replace('/upload/', `/upload/f_png,q_auto:best,w_${size},h_${size},c_pad,b_transparent/`);
    }
    return cleanUrl.replace('/upload/', '/upload/f_png,q_auto:best/');
  }
  return trimmed;
}

function getEdgeHeaderLogoUrl(url, size = 240) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return '';
  if (trimmed.includes('res.cloudinary.com') && trimmed.includes('/upload/')) {
    const cleanUrl = trimmed.replace(EDGE_CLD_TRANSFORM_REGEX, '/upload/');
    if (size > 0) {
      return cleanUrl.replace('/upload/', `/upload/f_auto,q_auto:best,w_${size},h_${size},c_fit/`);
    }
    return cleanUrl.replace('/upload/', '/upload/f_auto,q_auto:best/');
  }
  return trimmed;
}

function escapeEdgeHtml(unsafe) {
  return String(unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isPngBytesEdge(bytes) {
  return Boolean(
    bytes &&
      bytes.byteLength > 64 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
  );
}

function wrapPngInIcoEdge(pngBytes, size = 48) {
  const len = pngBytes.byteLength;
  const ico = new Uint8Array(22 + len);
  const view = new DataView(ico.buffer);
  view.setUint16(0, 0, true); // Reserved = 0
  view.setUint16(2, 1, true); // Type = 1 (ICO)
  view.setUint16(4, 1, true); // Count = 1
  const dim = size >= 256 || size <= 0 ? 0 : size;
  ico[6] = dim;
  ico[7] = dim;
  ico[8] = 0;
  ico[9] = 0;
  view.setUint16(10, 1, true); // Planes = 1
  view.setUint16(12, 32, true); // BitCount = 32
  view.setUint32(14, len, true); // BytesInRes
  view.setUint32(18, 22, true); // ImageOffset = 22
  ico.set(pngBytes, 22);
  return ico;
}

function fromEdgeRestValueSimple(field) {
  if (!field || typeof field !== 'object') return undefined;
  if ('stringValue' in field) return field.stringValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return Number(field.doubleValue);
  if ('booleanValue' in field) return Boolean(field.booleanValue);
  return undefined;
}

const SENSITIVE_EDGE_KEYS = new Set([
  'turnstile_secret_key',
  'cloudinary_api_secret',
  'gemini_api_key',
  'admin_password',
  'admin_totp_secret',
  '_rest_admin_bypass'
]);

async function fetchEdgeSettingsDoc(projectId, databaseId, apiKey, docId) {
  const dbs = databaseId && databaseId !== '(default)' ? [databaseId, '(default)'] : ['(default)'];
  for (const dbId of dbs) {
    try {
      const readUrl = new URL(`https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/store_data/${encodeURIComponent(docId)}`);
      if (apiKey) readUrl.searchParams.set('key', apiKey);
      const res = await fetch(readUrl.toString(), { headers: { Accept: 'application/json' } });
      if (res.ok) {
        const json = await res.json().catch(() => null);
        if (json && json.fields) return json.fields;
      }
    } catch (_) {}
  }
  return null;
}

async function getEdgePublicSettings(envObj) {
  const base = (staticData && staticData.settings) || {};
  const now = Date.now();
  if (globalThis.__EDGE_MW_SETTINGS_CACHE__ && now < globalThis.__EDGE_MW_SETTINGS_CACHE__.expiresAt) {
    return globalThis.__EDGE_MW_SETTINGS_CACHE__.data;
  }
  const projectId = String(envObj?.VITE_FIREBASE_PROJECT_ID || envObj?.FIREBASE_PROJECT_ID || '').trim();
  const apiKey = String(envObj?.VITE_FIREBASE_API_KEY || envObj?.FIREBASE_API_KEY || '').trim();
  const databaseId = String(envObj?.VITE_FIREBASE_DATABASE_ID || envObj?.FIREBASE_DATABASE_ID || '(default)').trim() || '(default)';
  let merged = { ...base };
  const applyFields = (fields) => {
    if (!fields) return;
    for (const [k, f] of Object.entries(fields)) {
      if (SENSITIVE_EDGE_KEYS.has(k)) continue;
      const val = fromEdgeRestValueSimple(f);
      if (val !== undefined && val !== '') {
        merged[k] = val;
      }
    }
  };
  if (projectId) {
    const [pubFields, settingsFields] = await Promise.all([
      fetchEdgeSettingsDoc(projectId, databaseId, apiKey, 'public_settings'),
      fetchEdgeSettingsDoc(projectId, databaseId, apiKey, 'settings')
    ]);
    // Apply public_settings first as baseline, then authoritative settings second (ignoring empty strings)
    applyFields(pubFields);
    applyFields(settingsFields);
  }
  if (!String(merged.logo_url || '').trim() && String(merged.favicon_url || '').trim()) {
    merged.logo_url = merged.favicon_url;
  }
  if (!String(merged.favicon_url || '').trim() && String(merged.logo_url || '').trim()) {
    merged.favicon_url = merged.logo_url;
  }
  globalThis.__EDGE_MW_SETTINGS_CACHE__ = { data: merged, expiresAt: now + 60 * 1000 };
  return merged;
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const rawHost = url.hostname.toLowerCase();

  // 1. Strict 301 Redirect from www. to non-www
  if (rawHost.startsWith('www.')) {
    url.hostname = rawHost.replace(/^www\./i, '');
    url.protocol = 'https:';
    return new Response(null, {
      status: 301,
      headers: {
        Location: url.toString(),
        'Cache-Control': 'public, max-age=31536000',
        'Access-Control-Allow-Origin': '*'
      }
    });
  }

  const pathname = url.pathname;
  const lowerPath = pathname.toLowerCase();

  // 1b. Edge Brand Icon & Web App Manifest Resolution (Ensures /sitemap*.xml tab icons & PWA manifest always show the high-res brand logo)
  const isIconOrManifest =
    lowerPath === '/favicon.ico' ||
    lowerPath === '/favicon.png' ||
    lowerPath === '/favicon.svg' ||
    lowerPath === '/favicon-16x16.png' ||
    lowerPath === '/favicon-32x32.png' ||
    lowerPath === '/favicon-48x48.png' ||
    lowerPath === '/favicon-96x96.png' ||
    lowerPath === '/favicon-144x144.png' ||
    lowerPath === '/apple-touch-icon.png' ||
    lowerPath === '/apple-touch-icon-precomposed.png' ||
    lowerPath === '/android-chrome-192x192.png' ||
    lowerPath === '/android-chrome-512x512.png' ||
    lowerPath === '/logo.png' ||
    lowerPath === '/site.webmanifest';

  if (isIconOrManifest && !rawHost.startsWith('admin.') && !rawHost.startsWith('masterworld.')) {
    const envObj = context.env || {};
    const settings = await getEdgePublicSettings(envObj);
    const rawLogo = String(
      settings.logo_url ||
        settings.favicon_url ||
        envObj.VITE_SITE_LOGO_URL ||
        envObj.VITE_SITE_FAVICON_URL ||
        ''
    ).trim();
    const rawFavicon = String(
      settings.favicon_url ||
        settings.logo_url ||
        envObj.VITE_SITE_FAVICON_URL ||
        envObj.VITE_SITE_LOGO_URL ||
        rawLogo
    ).trim();

    if (lowerPath === '/site.webmanifest') {
      const siteTitle = String(settings.site_title || envObj.VITE_SITE_NAME || '').trim();
      const manifestJson = JSON.stringify(
        {
          id: '/',
          start_url: '/',
          scope: '/',
          name: siteTitle,
          short_name: siteTitle,
          display: 'standalone',
          orientation: 'portrait',
          lang: 'en-IN',
          icons: [
            { src: '/favicon-48x48.png', sizes: '48x48', type: 'image/png', purpose: 'any' },
            { src: '/favicon-96x96.png', sizes: '96x96', type: 'image/png', purpose: 'any' },
            { src: '/favicon-144x144.png', sizes: '144x144', type: 'image/png', purpose: 'any' },
            { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
            { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
          ],
          theme_color: '#2563eb',
          background_color: '#ffffff',
          shortcuts: [{ name: 'News', url: '/news' }]
        },
        null,
        2
      );
      return new Response(manifestJson, {
        status: 200,
        headers: {
          'Content-Type': 'application/manifest+json; charset=utf-8',
          'Cache-Control': 'public, max-age=3600, s-maxage=3600',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    if (rawFavicon.startsWith('http://') || rawFavicon.startsWith('https://')) {
      let size = 192;
      let sourceUrl = rawFavicon;
      if (lowerPath === '/favicon-16x16.png') size = 16;
      else if (lowerPath === '/favicon-32x32.png') size = 32;
      else if (lowerPath === '/favicon-48x48.png' || lowerPath === '/favicon.ico') size = 48;
      else if (lowerPath === '/favicon-96x96.png') size = 96;
      else if (lowerPath === '/favicon-144x144.png') size = 144;
      else if (lowerPath === '/apple-touch-icon.png' || lowerPath === '/apple-touch-icon-precomposed.png') size = 180;
      else if (lowerPath === '/android-chrome-192x192.png' || lowerPath === '/favicon.png' || lowerPath === '/favicon.svg') size = 192;
      else if (lowerPath === '/android-chrome-512x512.png') size = 512;
      else if (lowerPath === '/logo.png') {
        size = 512;
        sourceUrl = rawLogo || rawFavicon;
      }

      const targetIconUrl = getEdgeSizedLogoUrl(sourceUrl, size);
      if (targetIconUrl) {
        try {
          const iconRes = await fetch(targetIconUrl, {
            cf: { cacheEverything: true, cacheTtl: 86400 }
          });
          if (iconRes.ok) {
            const upstreamContentType = iconRes.headers.get('content-type') || 'image/png';
            if (lowerPath === '/favicon.ico') {
              const rawBytes = new Uint8Array(await iconRes.arrayBuffer());
              if (rawBytes.byteLength > 64) {
                const isIco = rawBytes[0] === 0 && rawBytes[1] === 0 && rawBytes[2] === 1 && rawBytes[3] === 0;
                const bodyBytes = isPngBytesEdge(rawBytes) ? wrapPngInIcoEdge(rawBytes, 48) : rawBytes;
                const contentType = isPngBytesEdge(rawBytes) || isIco ? 'image/x-icon' : upstreamContentType;
                return new Response(bodyBytes, {
                  status: 200,
                  headers: {
                    'Content-Type': contentType,
                    'Cache-Control': 'public, max-age=3600, s-maxage=86400',
                    'Access-Control-Allow-Origin': '*',
                    'Timing-Allow-Origin': '*'
                  }
                });
              }
            }
            return new Response(iconRes.body, {
              status: 200,
              headers: {
                'Content-Type': upstreamContentType,
                'Cache-Control': 'public, max-age=3600, s-maxage=86400',
                'Access-Control-Allow-Origin': '*',
                'Timing-Allow-Origin': '*'
              }
            });
          }
        } catch (_) {}
      }
    }
  }

  const response = await context.next();

  // Do not rewrite Admin portal responses or API routes
  if (
    rawHost.startsWith('admin.') ||
    rawHost.startsWith('masterworld.') ||
    pathname.startsWith('/api/')
  ) {
    return response;
  }

  // Enforce strict no-store, crawler/desktop/cloud 404 block, and SPA template fallback on /moreinfo gateway routes at the edge
  if (pathname.toLowerCase().startsWith('/moreinfo')) {
    const ua = (context.request.headers.get('user-agent') || '').toLowerCase();
    const chMobile = (context.request.headers.get('sec-ch-ua-mobile') || '').trim();
    const chPlat = (context.request.headers.get('sec-ch-ua-platform') || '')
      .trim()
      .replace(/^"|"$/g, '')
      .toLowerCase();
    const asn = Number(context.request.cf?.asn || 0);
    const asOrg = String(context.request.cf?.asOrganization || '').toLowerCase();

    const isCrawlerOrBot =
      /googlebot|bingbot|yandexbot|baiduspider|duckduckbot|slurp|ahrefsbot|semrushbot|dotbot|mj12bot|petalbot|bytespider|gptbot|claudebot|perplexitybot|ccbot|curl\/|wget\/|python|scrapy|httpx|aiohttp|headlesschrome|puppeteer|playwright|selenium|phantomjs/.test(
        ua
      );

    const isDesktopOrDesktopMode =
      chMobile === '?0' ||
      /^(windows|macos|chrome os|chromium os|linux)$/.test(chPlat) ||
      /windows nt|win64|wow64|cros|x11;\s*linux\s+(x86_64|i[3-6]86)|linux\s+(x86_64|i[3-6]86)|macintosh/.test(
        ua
      ) ||
      !/android|iphone|ipad|ipod/.test(ua);

    const isCloudServerAsn =
      [16509, 14618, 396982, 8075, 14061, 24940, 16276, 63949, 20473, 12876, 31898].includes(
        asn
      ) ||
      /amazon|aws|digitalocean|hetzner|ovh|linode|vultr|choopa|contabo|leaseweb|alibaba|tencent|azure|microsoft/.test(
        asOrg
      );

    if (isCrawlerOrBot || isDesktopOrDesktopMode || isCloudServerAsn) {
      const disguised404Html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>404 — Page Not Found</title><meta name="robots" content="noindex,nofollow,noarchive,nosnippet"><style>body{margin:0;font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;background:#fafafa;color:#18181b;text-align:center;padding:24px}.box{max-width:380px}.badge{width:64px;height:64px;border-radius:16px;background:#f4f4f5;color:#71717a;display:inline-flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;margin-bottom:20px}h1{font-size:22px;margin:0 0 8px}p{font-size:14px;color:#71717a;margin:0 0 24px;line-height:1.5}a{display:inline-block;padding:10px 24px;background:#2563eb;color:#fff;text-decoration:none;border-radius:14px;font-weight:600;font-size:14px}</style></head><body><div class="box"><div class="badge">404</div><h1>404 — Page Not Found</h1><p>The page you are looking for does not exist or is unavailable.</p><a href="/">Home</a></div></body></html>`;
      return new Response(disguised404Html, {
        status: 404,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate, private, max-age=0',
          'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet',
          'Referrer-Policy': 'no-referrer'
        }
      });
    }

    let gatewayRes = response;
    if (gatewayRes.status === 404 && context.env && context.env.ASSETS) {
      const tplUrl = new URL('/template.html', url.origin);
      const tplRes = await context.env.ASSETS.fetch(new Request(tplUrl.toString(), context.request)).catch(() => null);
      if (tplRes && tplRes.ok) {
        gatewayRes = tplRes;
      } else {
        const idxUrl = new URL('/index.html', url.origin);
        const idxRes = await context.env.ASSETS.fetch(new Request(idxUrl.toString(), context.request)).catch(() => null);
        if (idxRes && idxRes.ok) {
          gatewayRes = idxRes;
        }
      }
    }

    const headers = new Headers(gatewayRes.headers);
    headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
    headers.set('CDN-Cache-Control', 'no-store, private');
    headers.set('Cloudflare-CDN-Cache-Control', 'no-store, private');
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    headers.set('Referrer-Policy', 'no-referrer');

    // Inject live Cloudflare Pages runtime Turnstile Site Key directly into /moreinfo HTML at the Edge
    // so even when the site is compiled into static code or env vars are marked Encrypted/Secret,
    // the browser receives the exact 24-character 0x4... Site Key at 0ms on page load.
    const envObj = context.env || {};
    const rawEdgeCandidates = [
      envObj.VITE_TURNSTILE_SITE_KEY,
      envObj.TURNSTILE_SITE_KEY,
      envObj.CF_TURNSTILE_SITE_KEY,
      envObj.CLOUDFLARE_TURNSTILE_SITE_KEY,
      envObj.PUBLIC_TURNSTILE_SITE_KEY,
      envObj.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
      envObj.VITE_TURNSTILE_KEY,
      envObj.TURNSTILE_KEY,
    ];
    let edgeSiteKey = '';
    for (const raw of rawEdgeCandidates) {
      if (typeof raw !== 'string') continue;
      const cleaned = raw
        .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
        .trim()
        .replace(/^[A-Za-z0-9_]+\s*=\s*/, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .trim();
      const m = cleaned.match(/^(0x4[A-Za-z0-9_-]{16,25})$/);
      if (m) {
        edgeSiteKey = m[1];
        break;
      }
    }

    const gwContentType = (gatewayRes.headers.get('content-type') || '').toLowerCase();
    if (edgeSiteKey && gwContentType.includes('text/html')) {
      const htmlText = await gatewayRes.text();
      const edgeScript = `<script>window.__CF_EDGE_TURNSTILE_SITE_KEY__=${JSON.stringify(edgeSiteKey)};</script>`;
      const injectedHtml = htmlText.includes('</head>')
        ? htmlText.replace('</head>', `${edgeScript}</head>`)
        : `${edgeScript}${htmlText}`;
      headers.delete('content-length');
      headers.delete('etag');
      return new Response(injectedHtml, {
        status: gatewayRes.ok ? 200 : gatewayRes.status,
        statusText: gatewayRes.ok ? 'OK' : gatewayRes.statusText,
        headers
      });
    }

    return new Response(gatewayRes.body, {
      status: gatewayRes.ok ? 200 : gatewayRes.status,
      statusText: gatewayRes.ok ? 'OK' : gatewayRes.statusText,
      headers
    });
  }

  const bareHost = rawHost.replace(/^(?:www\.|admin\.|masterworld\.)+/i, '');
  const isLocal =
    bareHost === 'localhost' ||
    bareHost === '127.0.0.1' ||
    bareHost.endsWith('.local');
  if (isLocal || !bareHost) {
    return response;
  }

  const canonicalOrigin = `https://${bareHost}`;
  const escapedBareHost = bareHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  // 2. Dynamic Edge Normalization for XML Sitemaps, RSS, OpenSearch, Robots.txt, LLMs.txt & AI Catalog
  const isSeoAsset =
    pathname.endsWith('.xml') ||
    pathname === '/robots.txt' ||
    pathname === '/llms.txt' ||
    pathname === '/ai-catalog.json' ||
    pathname === '/.well-known/ai-catalog.json';

  if (isSeoAsset) {
    let text = '';
    let status = response.status;
    let contentTypeHeader = 'application/xml; charset=utf-8';
    const apps = (staticData?.apps || []).filter(
      (a) => a && a.sync_to_public !== false && a.sync_to_public !== 'false' && a.is_published !== false && a.is_draft !== true && a.is_hidden !== true
    );
    const news = (staticData?.news || []).filter(
      (n) => n && n.sync_to_public !== false && n.sync_to_public !== 'false' && n.is_published !== false && n.is_draft !== true
    );
    const latestDate = new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');

    if (response.ok) {
      text = await response.text();
    }

    // Self-heal if static file was missing OR if sitemaps were built empty while staticData is populated
    if (
      !text ||
      (lowerPath === '/sitemap-apps.xml' && apps.length > 0 && !text.includes('/app/')) ||
      (lowerPath === '/sitemap-news.xml' && news.length > 0 && !text.includes('/news/'))
    ) {
      if (lowerPath === '/sitemap.xml') {
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap><loc>${canonicalOrigin}/sitemap-apps.xml</loc><lastmod>${latestDate}</lastmod></sitemap>\n  <sitemap><loc>${canonicalOrigin}/sitemap-static.xml</loc><lastmod>${latestDate}</lastmod></sitemap>\n  <sitemap><loc>${canonicalOrigin}/sitemap-news.xml</loc><lastmod>${latestDate}</lastmod></sitemap>\n  <sitemap><loc>${canonicalOrigin}/sitemap-videos.xml</loc><lastmod>${latestDate}</lastmod></sitemap>\n  <sitemap><loc>${canonicalOrigin}/sitemap-developers.xml</loc><lastmod>${latestDate}</lastmod></sitemap>\n</sitemapindex>`;
        status = 200;
      } else if (lowerPath === '/sitemap-apps.xml') {
        const urlEntries = apps.map(a => {
          const s = a.slug || a.id;
          const img = a.og_image_url || a.icon_url || `${canonicalOrigin}/logo.png`;
          const title = (a.seo_title || a.name || '').replace(/[<>&'"]/g, '');
          return `  <url>\n    <loc>${canonicalOrigin}/app/${s}</loc>\n    <lastmod>${a.updated_at || latestDate}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n    <image:image>\n      <image:loc>${img.replace(/&/g, '&amp;')}</image:loc>\n      <image:title>${title}</image:title>\n    </image:image>\n  </url>`;
        }).join('\n');
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urlEntries}\n</urlset>`;
        status = 200;
      } else if (lowerPath === '/sitemap-news.xml') {
        const urlEntries = news.map(n => {
          const s = n.slug || n.id;
          const img = n.og_image_url || n.image_url || n.logo_url || `${canonicalOrigin}/logo.png`;
          const title = (n.title || '').replace(/[<>&'"]/g, '');
          return `  <url>\n    <loc>${canonicalOrigin}/news/${s}</loc>\n    <lastmod>${n.updated_at || latestDate}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.8</priority>\n    <image:image>\n      <image:loc>${img.replace(/&/g, '&amp;')}</image:loc>\n      <image:title>${title}</image:title>\n    </image:image>\n  </url>`;
        }).join('\n');
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urlEntries}\n</urlset>`;
        status = 200;
      } else if (lowerPath === '/sitemap-static.xml') {
        const staticPages = ['', 'news', 'videos', 'categories', 'new-apps', 'developers', 'about', 'contact', 'privacy', 'terms', 'disclaimer', 'faq'];
        const urlEntries = staticPages.map(p => {
          const loc = p ? `${canonicalOrigin}/${p}` : canonicalOrigin;
          return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${latestDate}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>${p === '' ? '1.0' : '0.7'}</priority>\n  </url>`;
        }).join('\n');
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>`;
        status = 200;
      } else if (lowerPath === '/sitemap-videos.xml') {
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${canonicalOrigin}/videos</loc><lastmod>${latestDate}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n</urlset>`;
        status = 200;
      } else if (lowerPath === '/sitemap-developers.xml') {
        text = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${canonicalOrigin}/developers</loc><lastmod>${latestDate}</lastmod><changefreq>weekly</changefreq><priority>0.7</priority></url>\n</urlset>`;
        status = 200;
      } else if (lowerPath === '/robots.txt') {
        text = `User-agent: *\nAllow: /\nAllow: /api/v1/public/\nDisallow: /api/\nDisallow: /admin/\nDisallow: /login/\nDisallow: /moreinfo/\nDisallow: /moreinfo/*\nDisallow: /safety\nDisallow: /safety-status\nSitemap: ${canonicalOrigin}/sitemap.xml\nSitemap: ${canonicalOrigin}/sitemap-apps.xml\nSitemap: ${canonicalOrigin}/sitemap-news.xml\nSitemap: ${canonicalOrigin}/sitemap-static.xml\nSitemap: ${canonicalOrigin}/sitemap-videos.xml\nSitemap: ${canonicalOrigin}/sitemap-developers.xml\n`;
        contentTypeHeader = 'text/plain; charset=utf-8';
        status = 200;
      }
    }

    if (text) {
      const hostVariantRegex = new RegExp(
        `https?:\\/\\/(?:www\\.|admin\\.|masterworld\\.)*${escapedBareHost}`,
        'gi'
      );
      text = text
        .replace(/^\uFEFF?\s+/, '')
        .replace(hostVariantRegex, canonicalOrigin)
        .replace(/https?:\/\/localhost(?::\d+)?/gi, canonicalOrigin)
        .replace(/https?:\/\/127\.0\.0\.1(?::\d+)?/gi, canonicalOrigin)
        .replace(/https?:\/\/example\.com(?=[/"'<])/gi, canonicalOrigin)
        .replace(/<loc>\s*https?:\/\/[^/<]+(\/[^<]*)?<\/loc>/gi, (_, p) => `<loc>${canonicalOrigin}${p || ''}</loc>`)
        .replace(
          /(<(?:loc|image:loc|video:thumbnail_loc)>\s*https?:\/\/)(?:www\.|admin\.|masterworld\.)+([^<\s]+\s*<\/(?:loc|image:loc|video:thumbnail_loc)>)/gi,
          '$1$2'
        );

      if (pathname === '/robots.txt') {
        text = text
          .replace(/^Sitemap:\s*https?:\/\/[^/\s]+\/([^\s]+)$/gm, `Sitemap: ${canonicalOrigin}/$1`)
          .replace(/^Sitemap:\s*\/([^\s]+)$/gm, `Sitemap: ${canonicalOrigin}/$1`);
      } else if (pathname === '/opensearch.xml') {
        text = text
          .replace(/template="(?:https?:\/\/[^/"]+)?\/\?s=\{searchTerms\}"/g, `template="${canonicalOrigin}/?s={searchTerms}"`)
          .replace(/<Image([^>]*)>(?:https?:\/\/[^/<]+)?(\/[^<]+)<\/Image>/gi, `<Image$1>${canonicalOrigin}$2</Image>`);
      }

      const headers = new Headers();
      headers.set('Content-Type', pathname.endsWith('.xml') ? 'application/xml; charset=utf-8' : contentTypeHeader);
      headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, must-revalidate');
      headers.set('CDN-Cache-Control', 'public, max-age=60, must-revalidate');
      headers.set('Cloudflare-CDN-Cache-Control', 'public, max-age=60, must-revalidate');
      headers.set('X-Robots-Tag', 'all');
      headers.set('Access-Control-Allow-Origin', '*');

      return new Response(text, {
        status: 200,
        statusText: 'OK',
        headers
      });
    }
  }

  // 3. Dynamic Edge Normalization for HTML Canonical, OpenGraph & JSON-LD Schema URLs
  if (contentType.includes('text/html') && response.ok) {
    let html = await response.text();
    const hostVariantRegex = new RegExp(
      `https?:\\/\\/(?:www\\.|admin\\.|masterworld\\.)+${escapedBareHost}`,
      'gi'
    );
    html = html
      .replace(hostVariantRegex, canonicalOrigin)
      .replace(/https?:\/\/localhost(?::\d+)?/gi, canonicalOrigin)
      .replace(/https?:\/\/example\.com(?=[/"'<])/gi, canonicalOrigin)
      .replace(
        /(<link[^>]+rel=["']canonical["'][^>]+href=["'])(?:https?:\/\/[^/"']+)?(\/[^"']*)?(["'])/gi,
        (_, p1, pathPart, p3) => `${p1}${canonicalOrigin}${pathPart && pathPart !== '/' ? pathPart : (pathname === '/' ? '' : pathname)}${p3}`
      )
      .replace(
        /(<meta[^>]+property=["']og:url["'][^>]+content=["'])(?:https?:\/\/[^/"']+)?(\/[^"']*)?(["'])/gi,
        (_, p1, pathPart, p3) => `${p1}${canonicalOrigin}${pathPart && pathPart !== '/' ? pathPart : (pathname === '/' ? '' : pathname)}${p3}`
      )
      .replace(
        /(<meta[^>]+name=["']twitter:url["'][^>]+content=["'])(?:https?:\/\/[^/"']+)?(\/[^"']*)?(["'])/gi,
        (_, p1, pathPart, p3) => `${p1}${canonicalOrigin}${pathPart && pathPart !== '/' ? pathPart : (pathname === '/' ? '' : pathname)}${p3}`
      );

    // Normalize Cloudinary og:image / twitter:image URLs to ensure .jpg extension for WhatsApp / Facebook / Twitter
    html = html.replace(
      /(<meta[^>]+(?:property=["']og:image(?::secure_url)?["']|name=["']twitter:image["'])[^>]+content=["'])(https:\/\/res\.cloudinary\.com\/[^"']+)(["'])/gi,
      (_, prefix, cldUrl, suffix) => {
        let normalized = cldUrl;
        if (normalized.includes('/upload/')) {
          normalized = normalized.replace(EDGE_CLD_TRANSFORM_REGEX, '/upload/w_1200,h_630,c_pad,b_auto,f_jpg,q_auto:good/');
          if (/\.(webp|png|jpeg|gif|avif)$/i.test(normalized)) {
            normalized = normalized.replace(/\.(webp|png|jpeg|gif|avif)$/i, '.jpg');
          } else if (!normalized.toLowerCase().endsWith('.jpg')) {
            normalized = `${normalized}.jpg`;
          }
        }
        return `${prefix}${normalized}${suffix}`;
      }
    );

    // 3b. Unified Brand Logo Healing for HTML responses (runs identically for browsers and crawlers - zero cloaking)
    const headerFallbackBadgeRegex = /<div class="w-9 h-9 sm:w-10 sm:h-10 bg-blue-500 rounded-xl flex items-center justify-center text-white font-semibold text-sm sm:text-base">[^<]*<\/div>/i;
    const needsBrandingHeal =
      !lowerPath.startsWith('/moreinfo') &&
      !lowerPath.startsWith('/admin') &&
      !lowerPath.startsWith('/login') &&
      !lowerPath.startsWith('/masterworld') &&
      (headerFallbackBadgeRegex.test(html) || /"logo_url"\s*:\s*""/.test(html));

    if (needsBrandingHeal) {
      const edgeSettings = await getEdgePublicSettings(context.env || {});
      const envObj = context.env || {};
      const edgeLogo = String(
        edgeSettings?.logo_url ||
          edgeSettings?.favicon_url ||
          envObj.VITE_SITE_LOGO_URL ||
          envObj.VITE_SITE_FAVICON_URL ||
          ''
      ).trim();
      const edgeFavicon = String(
        edgeSettings?.favicon_url ||
          edgeSettings?.logo_url ||
          envObj.VITE_SITE_FAVICON_URL ||
          envObj.VITE_SITE_LOGO_URL ||
          edgeLogo
      ).trim();
      const edgeTitle = String(edgeSettings?.site_title || envObj.VITE_SITE_NAME || '').trim();

      if (edgeLogo.startsWith('http://') || edgeLogo.startsWith('https://')) {
        const headerImgSrc = getEdgeHeaderLogoUrl(edgeLogo, 240);
        const footerImgSrc = getEdgeHeaderLogoUrl(edgeLogo, 160);
        const safeAlt = escapeEdgeHtml(edgeTitle || 'Official');

        html = html.replace(
          headerFallbackBadgeRegex,
          `<img src="${escapeEdgeHtml(headerImgSrc)}" width="40" height="40" loading="eager" fetchpriority="high" decoding="async" class="w-9 h-9 sm:w-10 sm:h-10 object-contain drop-shadow-sm" alt="${safeAlt} Logo"/>`
        );

        html = html.replace(
          /(<footer\b[\s\S]*?<a href="\/" class="text-lg sm:text-xl font-black[^>]*>\s*)(<span>)/i,
          `$1<img src="${escapeEdgeHtml(footerImgSrc)}" width="28" height="28" loading="lazy" decoding="async" alt="${safeAlt} Logo" class="w-6 h-6 sm:w-7 sm:h-7 object-contain shrink-0" />$2`
        );

        html = html.replace(
          /window\.__INITIAL_DATA__\s*=\s*(\{[\s\S]*?\});\s*(?=<\/script>)/i,
          (fullMatch, jsonStr) => {
            try {
              const parsed = JSON.parse(jsonStr);
              if (parsed && typeof parsed === 'object') {
                parsed.settings = parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {};
                if (!String(parsed.settings.logo_url || '').trim()) {
                  parsed.settings.logo_url = edgeLogo;
                }
                if (!String(parsed.settings.favicon_url || '').trim()) {
                  parsed.settings.favicon_url = edgeFavicon || edgeLogo;
                }
                if (edgeTitle && !String(parsed.settings.site_title || '').trim()) {
                  parsed.settings.site_title = edgeTitle;
                }
                return `window.__INITIAL_DATA__ = ${JSON.stringify(parsed).replace(/</g, '\\u003c')};`;
              }
            } catch (_) {}
            return fullMatch;
          }
        );
      }
    }

    // Optimize payload for pure Social Preview Scrapers (keep #server-critical-css intact; Applebot retains full CSS)
    const ua = (context.request.headers.get('user-agent') || '').toLowerCase();
    const isSocialScraper = /whatsapp|facebookexternalhit|facebot|twitterbot|telegrambot|linkedinbot|slackbot|discordbot|pinterest|skypeuripreview/i.test(ua);
    if (isSocialScraper) {
      // Remove heavy inlined CSS so social previewers read OpenGraph tags within the first 10 KB while retaining #server-critical-css
      html = html.replace(/<style\s+id=["']vite-inline-css["']>[\s\S]*?<\/style>/gi, '');
    }

    const headers = new Headers(response.headers);
    headers.delete('content-length');
    headers.delete('content-encoding');
    headers.delete('etag');

    const isNoStorePath =
      lowerPath.startsWith('/moreinfo') ||
      lowerPath.startsWith('/admin') ||
      lowerPath.startsWith('/login') ||
      lowerPath.startsWith('/masterworld') ||
      lowerPath === '/safety' ||
      lowerPath === '/safety-status';
    if (!isNoStorePath) {
      headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      headers.set('CDN-Cache-Control', 'public, max-age=60, must-revalidate');
      headers.set('Cloudflare-CDN-Cache-Control', 'public, max-age=60, must-revalidate');
    }

    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }

  // 4. Enforce strict noindex & no-store headers on real HTTP 404 responses (dist/404.html)
  if (response.status === 404 && contentType.includes('text/html')) {
    const notFoundHeaders = new Headers(response.headers);
    notFoundHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    notFoundHeaders.set('CDN-Cache-Control', 'no-store');
    notFoundHeaders.set('Cloudflare-CDN-Cache-Control', 'no-store');
    notFoundHeaders.set('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    return new Response(response.body, {
      status: 404,
      statusText: 'Not Found',
      headers: notFoundHeaders
    });
  }

  return response;
}
