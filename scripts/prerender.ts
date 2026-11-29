// prerender.ts
process.env.NODE_ENV = 'production';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { injectSeoTags, fetchStoreData, cleanRootContainer } from '../src/seoHelper';
import { generateAllSitemaps, normalizeSitemapHost, escapeXml } from '../src/lib/sitemapGenerator';
import { formatPageTitle, cleanSettingsMetaTitles, isPublicReadyApp, isPublicReadyNews, resolvePublicSiteDomain } from '../src/lib/seoUtils';
import { getAllSiteIconUrls, isPngBytes, wrapPngsInIco } from '../src/seo/utils';
import { safeDecrypt, safeEncrypt, getAesSecret } from '../src/lib/cryptoUtils';

function decodeCandidateUrl(raw: unknown): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    if (trimmed.includes('com.example')) return '';
    return trimmed;
  }
  const dec = safeDecrypt(trimmed);
  if (dec && (dec.startsWith('http://') || dec.startsWith('https://')) && !dec.includes('com.example')) {
    return dec.trim();
  }
  return '';
}

function resolveBuildHost(settings?: any, apps?: any[], news?: any[]): string {
  const resolved = resolvePublicSiteDomain(settings, apps, news);
  if (resolved && !resolved.includes('localhost') && !resolved.includes('127.0.0.1')) {
    return normalizeSitemapHost(resolved) || 'https://example.com';
  }
  return 'https://example.com';
}

function sanitizePublicApp(app: any): any {
  if (!app || typeof app !== 'object') return app;
  const copy = { ...app };
  const hasSecureLink = Boolean(
    copy.has_secure_link ||
    copy.more_information_url ||
    copy.download_url ||
    copy.encrypted_link ||
    copy.encrypted_download_url ||
    (copy.url && !String(copy.url).includes('com.example'))
  );
  copy.has_secure_link = hasSecureLink;
  delete copy.more_information_url;
  delete copy.download_url;
  delete copy.encrypted_link;
  delete copy.encrypted_download_url;
  if (copy.url && String(copy.url).includes('com.example')) {
    copy.url = '';
  }
  if (typeof copy.slug === 'string') {
    copy.slug = copy.slug.trim().replace(/^\/+|\/+$/g, '');
  }
  if (copy.slug) {
    copy.canonical_url = `/app/${copy.slug}`;
  } else {
    delete copy.canonical_url;
  }
  const rawSeoTitle = String(copy.seo_title || copy.meta_title || '').trim();
  if (rawSeoTitle) {
    const cleanTitle = formatPageTitle(rawSeoTitle, '');
    copy.seo_title = cleanTitle;
    copy.meta_title = cleanTitle;
  }
  return copy;
}

function sanitizePublicNews(newsItem: any): any {
  if (!newsItem || typeof newsItem !== 'object') return newsItem;
  const copy = { ...newsItem };
  if (typeof copy.slug === 'string') {
    copy.slug = copy.slug.trim().replace(/^\/+|\/+$/g, '');
  }
  if (copy.slug) {
    copy.canonical_url = `/news/${copy.slug}`;
  } else {
    delete copy.canonical_url;
  }
  if (typeof copy.title === 'string' && copy.title.trim()) {
    copy.title = formatPageTitle(copy.title.trim(), '');
  }
  const rawSeoTitle = String(copy.seo_title || copy.meta_title || '').trim();
  if (rawSeoTitle) {
    const cleanTitle = formatPageTitle(rawSeoTitle, '');
    copy.seo_title = cleanTitle;
    copy.meta_title = cleanTitle;
  }
  return copy;
}

async function syncStaticDataAndSitemaps() {
  const publicPath = path.resolve(process.cwd(), 'public');
  const staticJsonPath = path.join(process.cwd(), 'src/lib/staticData.json');
  const secureVaultPath = path.join(process.cwd(), 'src/lib/secureVault.ts');

  let existingEncryptedLinks = '';
  try {
    if (fs.existsSync(staticJsonPath)) {
      const existingRaw = JSON.parse(fs.readFileSync(staticJsonPath, 'utf8'));
      if (typeof existingRaw?.encrypted_links === 'string') {
        existingEncryptedLinks = existingRaw.encrypted_links;
      }
    }
  } catch {}

  let data: any = await fetchStoreData() || { apps: [], news: [], blogs: [], videos: [], settings: {} };
  if (!data.apps || data.apps.length === 0) {
    try {
      if (fs.existsSync(staticJsonPath)) {
        const rawStatic = JSON.parse(fs.readFileSync(staticJsonPath, 'utf8'));
        data = {
          apps: rawStatic.apps || rawStatic.mockApps || [],
          news: rawStatic.news || rawStatic.mockNews || [],
          videos: rawStatic.videos || rawStatic.mockVideos || [],
          settings: rawStatic.settings || rawStatic.mockSettings || {},
          encrypted_links: rawStatic.encrypted_links || ''
        };
      }
    } catch (e) {
      console.warn('Fallback staticData load error:', e);
    }
  }

  // Seal all destination links from live apps & secureLinks into AES vault map BEFORE stripping publicApps
  const vaultMap: Record<string, string> = {};
  if (existingEncryptedLinks) {
    const decOld = safeDecrypt(existingEncryptedLinks);
    if (decOld) {
      try {
        const parsedOld = JSON.parse(decOld);
        if (parsedOld && typeof parsedOld === 'object' && !Array.isArray(parsedOld)) {
          Object.assign(vaultMap, parsedOld);
        }
      } catch {}
    }
  }

  if (Array.isArray(data.secureLinks)) {
    for (const item of data.secureLinks) {
      if (!item || typeof item !== 'object') continue;
      const idStr = String(item.id ?? '').trim();
      const slugStr = String(item.slug ?? '').trim();
      const resolved =
        decodeCandidateUrl(item.more_information_url) ||
        decodeCandidateUrl(item.download_url) ||
        decodeCandidateUrl(item.link) ||
        decodeCandidateUrl(item.encrypted_link) ||
        decodeCandidateUrl(item.url);
      if (resolved) {
        if (idStr) vaultMap[idStr] = resolved;
        if (slugStr) vaultMap[slugStr] = resolved;
      }
    }
  } else if (data.secureLinks && typeof data.secureLinks === 'object') {
    for (const [k, v] of Object.entries(data.secureLinks)) {
      const resolved = decodeCandidateUrl(v);
      if (resolved) vaultMap[k] = resolved;
    }
  }

  for (const app of (data.apps || [])) {
    if (!app || typeof app !== 'object') continue;
    const idStr = String(app.id ?? '').trim();
    const slugStr = String(app.slug ?? '').trim();
    const resolved =
      decodeCandidateUrl(app.more_information_url) ||
      decodeCandidateUrl(app.download_url) ||
      decodeCandidateUrl(app.encrypted_link) ||
      decodeCandidateUrl(app.encrypted_download_url) ||
      decodeCandidateUrl(app.url);
    if (resolved) {
      if (idStr) vaultMap[idStr] = resolved;
      if (slugStr) vaultMap[slugStr] = resolved;
    }
  }

  const sealedEncryptedLinks =
    Object.keys(vaultMap).length > 0
      ? safeEncrypt(JSON.stringify(vaultMap), getAesSecret())
      : existingEncryptedLinks;

  if (Object.keys(vaultMap).length > 0 && fs.existsSync(secureVaultPath)) {
    try {
      const vaultSrc = fs.readFileSync(secureVaultPath, 'utf8');
      const updatedVaultSrc = vaultSrc.replace(
        /export const ENCRYPTED_LINKS = "[^"]*";/,
        `export const ENCRYPTED_LINKS = ${JSON.stringify(sealedEncryptedLinks)};`
      );
      if (updatedVaultSrc !== vaultSrc) {
        fs.writeFileSync(secureVaultPath, updatedVaultSrc, 'utf8');
      }
    } catch {}
  }

  const publicApps = (data.apps || [])
    .filter(isPublicReadyApp)
    .map((a: any) => sanitizePublicApp(a));
  const publicNews = (data.news || [])
    .filter(isPublicReadyNews)
    .map((n: any) => sanitizePublicNews(n));

  const publicVideos = (data.videos || []).filter(
    (v: any) => v && v.sync_to_public !== false && v.sync_to_public !== 'false' && v.is_published !== false && v.is_draft !== true
  );

  const publicSettings = cleanSettingsMetaTitles({ ...(data.settings || {}) });
  delete publicSettings.turnstile_secret_key;
  delete publicSettings.admin_password;
  delete publicSettings.admin_totp_secret;
  delete publicSettings.cloudinary_api_secret;
  delete publicSettings.cloudinary_api_key;
  delete publicSettings.gemini_api_key;
  delete publicSettings._rest_admin_bypass;
  const envSiteKey = [
    process.env.VITE_TURNSTILE_SITE_KEY,
    process.env.TURNSTILE_SITE_KEY,
    process.env.CF_TURNSTILE_SITE_KEY,
    process.env.CLOUDFLARE_TURNSTILE_SITE_KEY,
  ]
    .map((k) =>
      String(k || '')
        .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
        .trim()
        .replace(/^[A-Za-z0-9_]+\s*=\s*/, '')
        .replace(/^["'`]+|["'`]+$/g, '')
        .trim()
    )
    .find((k) => /^0x4[A-Za-z0-9_-]{16,25}$/.test(k));
  if (envSiteKey) {
    publicSettings.turnstile_site_key = envSiteKey;
  } else {
    delete publicSettings.turnstile_site_key;
  }

  if (publicApps.length > 0 || publicNews.length > 0) {
    const publicPayload: Record<string, any> = {
      apps: publicApps,
      settings: publicSettings,
      news: publicNews,
      videos: publicVideos,
      reviews: data.reviews || []
    };
    if (sealedEncryptedLinks) {
      publicPayload.encrypted_links = sealedEncryptedLinks;
    }
    try {
      fs.writeFileSync(staticJsonPath, JSON.stringify(publicPayload), 'utf8');
      console.log(`Synced live Firestore data into src/lib/staticData.json (${publicApps.length} apps, ${publicNews.length} news items, ${Object.keys(vaultMap).length} vault keys).`);
    } catch (e) {
      console.warn('Failed writing staticData.json:', e);
    }
  }

  const host = resolveBuildHost(publicSettings, publicApps, publicNews);
  const distPath = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(publicPath)) {
    const sitemaps = generateAllSitemaps({ ...data, apps: publicApps, news: publicNews, videos: publicVideos, settings: publicSettings }, host);
    for (const [filename, xmlContent] of Object.entries(sitemaps)) {
      const xmlStr = xmlContent as string;
      try {
        fs.writeFileSync(path.join(publicPath, filename), xmlStr, 'utf-8');
        if (fs.existsSync(distPath)) {
          const gzBuffer = zlib.gzipSync(Buffer.from(xmlStr, 'utf-8'), { level: 9 });
          fs.writeFileSync(path.join(distPath, filename), xmlStr, 'utf-8');
          fs.writeFileSync(path.join(distPath, `${filename}.gz`), gzBuffer);
        }
      } catch (e) {}
    }

    try {
      const robotsPath = path.join(publicPath, 'robots.txt');
      if (fs.existsSync(robotsPath)) {
        let robotsTxt = fs.readFileSync(robotsPath, 'utf-8');
        robotsTxt = robotsTxt
          .replace(/Sitemap:\s*(?:https?:\/\/[^/\s]+)?\/sitemap-categories\.xml/gi, `Sitemap: ${host}/sitemap-developers.xml`)
          .replace(/^Sitemap:\s*(?:https?:\/\/[^/\s]+)?\/([^\s]+)$/gm, `Sitemap: ${host}/$1`);
        fs.writeFileSync(robotsPath, robotsTxt, 'utf-8');
        if (fs.existsSync(distPath)) {
          fs.writeFileSync(path.join(distPath, 'robots.txt'), robotsTxt, 'utf-8');
        }
      }
    } catch {}

    // Sync site.webmanifest, opensearch.xml, and binary brand icons into public/ and dist/ so static builds and XML sitemaps always serve the real brand logo
    try {
      const icons = getAllSiteIconUrls(publicSettings, host);
      const siteTitle = String(publicSettings?.site_title || process.env.VITE_SITE_NAME || '').trim();
      const manifestObj = {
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
      };
      fs.writeFileSync(path.join(publicPath, 'site.webmanifest'), JSON.stringify(manifestObj, null, 2), 'utf-8');
      if (fs.existsSync(distPath)) {
        fs.writeFileSync(path.join(distPath, 'site.webmanifest'), JSON.stringify(manifestObj, null, 2), 'utf-8');
      }

      const openSearchTitle = (siteTitle || 'Search').replace(/[<>&'"]/g, '');
      const openSearchIcons = [
        `  <Image width="16" height="16" type="image/x-icon">${escapeXml(host)}/favicon.ico</Image>`,
        `  <Image width="16" height="16" type="image/png">${escapeXml(host)}/favicon-16x16.png</Image>`,
        `  <Image width="32" height="32" type="image/png">${escapeXml(host)}/favicon-32x32.png</Image>`,
        `  <Image width="48" height="48" type="image/png">${escapeXml(host)}/favicon-48x48.png</Image>`,
        `  <Image width="512" height="512" type="image/png">${escapeXml(host)}/logo.png</Image>`
      ].join('\n');
      const openSearchXml = `<?xml version="1.0" encoding="UTF-8"?>\n<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">\n  <ShortName>${openSearchTitle}</ShortName>\n  <Description>Search applications</Description>\n  <InputEncoding>UTF-8</InputEncoding>\n${openSearchIcons}\n  <Url type="text/html" template="${host}/?s={searchTerms}"/>\n</OpenSearchDescription>\n`;
      fs.writeFileSync(path.join(publicPath, 'opensearch.xml'), openSearchXml, 'utf-8');
      if (fs.existsSync(distPath)) {
        fs.writeFileSync(path.join(distPath, 'opensearch.xml'), openSearchXml, 'utf-8');
      }

      // Download and materialize remote Cloudinary/brand icons into public/ and dist/ root icon files so /favicon.ico on XML sitemaps and Google Search renders the real logo
      const iconDownloadTargets: Array<{ size: number; url: string; files: string[] }> = [
        { size: 16, url: icons.favicon16, files: ['favicon-16x16.png'] },
        { size: 32, url: icons.favicon32, files: ['favicon-32x32.png'] },
        { size: 48, url: icons.favicon48, files: ['favicon-48x48.png'] },
        { size: 96, url: icons.favicon96, files: ['favicon-96x96.png'] },
        { size: 144, url: icons.favicon144, files: ['favicon-144x144.png'] },
        { size: 180, url: icons.appleTouch180, files: ['apple-touch-icon.png', 'apple-touch-icon-precomposed.png'] },
        { size: 192, url: icons.pwa192, files: ['android-chrome-192x192.png', 'favicon.png'] },
        { size: 512, url: icons.pwa512, files: ['android-chrome-512x512.png', 'logo.png'] }
      ];
      const downloadedPngBySize = new Map<number, Uint8Array>();
      await Promise.all(
        iconDownloadTargets.map(async ({ size, url, files }) => {
          if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) return;
          try {
            const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
            if (!res.ok) return;
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length < 64) return;
            const u8 = new Uint8Array(buf);
            if (isPngBytes(u8)) {
              downloadedPngBySize.set(size, u8);
            }
            for (const fName of files) {
              fs.writeFileSync(path.join(publicPath, fName), buf);
              if (fs.existsSync(distPath)) {
                fs.writeFileSync(path.join(distPath, fName), buf);
              }
            }
          } catch (_) {}
        })
      );

      // Build spec-compliant Microsoft .ICO container wrapping 48x48, 32x32, and 16x16 PNGs
      const icoEntries: Array<{ size: number; png: Uint8Array }> = [];
      for (const sz of [48, 32, 16]) {
        const pngBytes = downloadedPngBySize.get(sz);
        if (pngBytes) icoEntries.push({ size: sz, png: pngBytes });
      }
      if (icoEntries.length > 0) {
        const icoBuf = Buffer.from(wrapPngsInIco(icoEntries));
        if (icoBuf.length > 100) {
          fs.writeFileSync(path.join(publicPath, 'favicon.ico'), icoBuf);
          if (fs.existsSync(distPath)) {
            fs.writeFileSync(path.join(distPath, 'favicon.ico'), icoBuf);
          }
        }
      }
    } catch (_) {}
  }

  return { ...data, apps: publicApps, news: publicNews, videos: publicVideos, settings: publicSettings };
}

async function prerender() {
  if (process.argv.includes('--sync-only')) {
    console.log('Running pre-build Firestore staticData & sitemap sync...');
    await syncStaticDataAndSitemaps();
    return;
  }

  // If running inside the isolated Admin repository (where public pages like Home.tsx are removed), skip public prerender
  if (!fs.existsSync(path.resolve(process.cwd(), 'src/pages/Home.tsx'))) {
    console.log('Admin-only build detected — skipping public SEO prerendering.');
    return;
  }

  console.log('Static Prerendering started...');
  const distPath = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distPath, 'index.html');
  
  if (!fs.existsSync(indexHtmlPath)) {
    console.warn('dist/index.html not found, skipping prerender.');
    return;
  }
  
  try {
    let originalTemplate = cleanRootContainer(fs.readFileSync(indexHtmlPath, 'utf-8'));

    // Position external compiled Vite CSS <link id="vite-inline-css" rel="stylesheet"> in <head> BEFORE ES module scripts/modulepreload links
    // so raw HTML remains lean (~30 KB) and the outer CSS stylesheet loads synchronously with zero FOUC or layout shift
    let outerCssLinks = '';
    originalTemplate = originalTemplate.replace(
      /<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi,
      (fullMatch) => {
        if (/href=["']\/?assets\/([^"']+\.css)["']/i.test(fullMatch)) {
          const taggedLink = fullMatch.includes('id="vite-inline-css"')
            ? fullMatch
            : fullMatch.replace(/^<link\b/i, '<link id="vite-inline-css"');
          outerCssLinks += `${taggedLink}\n    `;
          return '';
        }
        return fullMatch;
      }
    );
    if (outerCssLinks) {
      const initDataIdx = originalTemplate.indexOf('<!--INITIAL_DATA_SCRIPT-->');
      if (initDataIdx !== -1) {
        originalTemplate =
          originalTemplate.slice(0, initDataIdx) +
          outerCssLinks +
          originalTemplate.slice(initDataIdx);
      } else {
        const firstModuleTagMatch = originalTemplate.match(/<(?:script\b[^>]*type=["']module["'][^>]*>|link\b[^>]*rel=["']modulepreload["'][^>]*>)/i);
        if (firstModuleTagMatch && firstModuleTagMatch.index !== undefined) {
          originalTemplate =
            originalTemplate.slice(0, firstModuleTagMatch.index) +
            outerCssLinks +
            originalTemplate.slice(firstModuleTagMatch.index);
        } else {
          originalTemplate = originalTemplate.replace('</head>', `${outerCssLinks}</head>`);
        }
      }
    }

    // Persist pristine clean SPA template files with empty <div id="root"></div>
    fs.writeFileSync(path.join(distPath, 'template.html'), originalTemplate, 'utf-8');
    fs.writeFileSync(path.join(distPath, 'index.spa.html'), originalTemplate, 'utf-8');

    const data = await syncStaticDataAndSitemaps();
    const HOST = resolveBuildHost(data.settings);
    
    // Helper to generate both directory index.html and direct .html file for any route
    const generateRoute = async (routePath: string) => {
      console.log(`Prerendering route: ${routePath}`);
      // Prerender static HTML with clean #root for instantaneous React mount and rich noscript semantic crawler fallback
      const seoRes = await injectSeoTags(originalTemplate, routePath, HOST, '', data);
      const template = typeof seoRes === 'string' ? seoRes : seoRes.html;
      
      const cleanRoute = (routePath.startsWith('/') ? routePath.substring(1) : routePath).trim().replace(/\/+$/, '');
      const targetDir = path.join(distPath, cleanRoute);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }
      // 1. Directory index.html (for directory URLs & trailing slashes: /app/example/index.html)
      fs.writeFileSync(path.join(targetDir, 'index.html'), template, 'utf-8');

      // 2. Direct clean .html file (for clean URLs on Vercel Edge CDN: /app/example.html)
      const directHtmlPath = path.join(distPath, `${cleanRoute}.html`);
      const directHtmlDir = path.dirname(directHtmlPath);
      if (!fs.existsSync(directHtmlDir)) {
        fs.mkdirSync(directHtmlDir, { recursive: true });
      }
      fs.writeFileSync(directHtmlPath, template, 'utf-8');
    };

    // 1. Generate Home Route
    const homeRes = await injectSeoTags(originalTemplate, '/', HOST, '', data);
    let homeTemplate = typeof homeRes === 'string' ? homeRes : homeRes.html;
    fs.writeFileSync(indexHtmlPath, homeTemplate, 'utf-8');

    // 2. Generate Application Routes & Per-App Review Slices (Only for public synced apps; /moreinfo gateway routes are excluded from static pre-rendering)
    const appsToPrerender = (data.apps || []).filter((a: any) => a && a.slug && a.sync_to_public !== false);
    
    // Generate per-app static review JSON slices
    let staticReviewsMap: Record<string, any> = {};
    const staticRevsPath = path.join(process.cwd(), 'src/lib/communityStaticReviews.json');
    if (fs.existsSync(staticRevsPath)) {
      try {
        staticReviewsMap = JSON.parse(fs.readFileSync(staticRevsPath, 'utf8'));
      } catch (_) {}
    }

    const publicDataReviewsDir = path.join(process.cwd(), 'public/data/reviews');
    const distDataReviewsDir = path.join(distPath, 'data/reviews');
    if (!fs.existsSync(publicDataReviewsDir)) fs.mkdirSync(publicDataReviewsDir, { recursive: true });
    if (!fs.existsSync(distDataReviewsDir)) fs.mkdirSync(distDataReviewsDir, { recursive: true });

    appsToPrerender.forEach((app: any) => {
      const cleanSlug = String(app.slug).trim().toLowerCase();
      const cleanId = String(app.id || '').trim().toLowerCase();
      const appRevs = staticReviewsMap[cleanSlug] || staticReviewsMap[cleanId] || [];
      const jsonContent = JSON.stringify(appRevs);
      try {
        fs.writeFileSync(path.join(publicDataReviewsDir, `${cleanSlug}.json`), jsonContent, 'utf8');
        fs.writeFileSync(path.join(distDataReviewsDir, `${cleanSlug}.json`), jsonContent, 'utf8');
      } catch (_) {}
    });

    const BATCH_SIZE = 25;
    for (let i = 0; i < appsToPrerender.length; i += BATCH_SIZE) {
      const batch = appsToPrerender.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map((app: any) => {
          const cleanSlug = String(app.slug).trim();
          return generateRoute(`/app/${cleanSlug}`);
        })
      );
    }

    // 3. Generate Category Routes & Catalogs
    await generateRoute('/categories');
    await generateRoute('/new-apps');

    const uniqueCategories = new Set<string>();
    (data.apps || []).forEach((app: any) => {
      const catField = app.category || app.category_name;
      if (typeof catField === 'string' && catField.trim()) {
        catField.split(',').forEach((c: string) => {
          const trimmed = c.trim();
          if (trimmed) uniqueCategories.add(trimmed);
        });
      }
    });

    for (const cat of uniqueCategories) {
      const catSlug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (catSlug) {
        await generateRoute(`/category/${catSlug}`);
      }
    }

    // 4. Generate News Routes (Only for public synced news)
    for (const newsItem of data.news || []) {
      const cleanNewsSlug = String(newsItem.slug || newsItem.id || '').trim();
      if (cleanNewsSlug && newsItem.sync_to_public !== false) {
        await generateRoute(`/news/${cleanNewsSlug}`);
      }
    }

    // 5. Generate Video Routes (Only for public synced videos)
    for (const videoItem of data.videos || []) {
      if (
        !videoItem ||
        videoItem.sync_to_public === false ||
        videoItem.sync_to_public === 'false' ||
        videoItem.is_published === false ||
        videoItem.is_draft === true
      ) {
        continue;
      }
      const cleanVideoSlug = String(videoItem.slug || '').trim();
      if (cleanVideoSlug) {
        await generateRoute(`/videos/${cleanVideoSlug}`);
      }
    }

    // 6. Generate Core Static Pages
    await generateRoute('/news');
    await generateRoute('/videos');
    await generateRoute('/about');
    await generateRoute('/developers');
    await generateRoute('/contact');
    await generateRoute('/privacy');
    await generateRoute('/report-removal');
    await generateRoute('/terms');
    await generateRoute('/responsibility');
    await generateRoute('/notice');
    await generateRoute('/ethics');
    await generateRoute('/disclaimer');
    await generateRoute('/faq');

    // 6b. Generate True Static 404 Page (dist/404.html) for Cloudflare Pages
    // Prevents Cloudflare Pages SPA fallback from serving Homepage HTML with HTTP 200 OK (Soft-404 SEO leak) on invalid/deleted URLs
    const staticNotFoundHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>404 - Page Not Found</title>
    <meta name="robots" content="noindex, nofollow, noarchive, nosnippet" />
    <meta name="description" content="The requested page could not be found." />
    <link rel="icon" type="image/x-icon" href="/favicon.ico" />
    <style>
      :root{color-scheme:light dark}
      body{margin:0;font-family:system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#fafafa;color:#18181b;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;box-sizing:border-box}
      .card{max-width:460px;width:100%;text-align:center;padding:40px 24px;border-radius:24px;background:#ffffff;border:1px solid rgba(24,24,27,0.08);box-shadow:0 16px 36px rgba(15,23,42,0.08)}
      h1{margin:0 0 12px;font-size:3.5rem;font-weight:900;line-height:1;background:linear-gradient(135deg,#2563eb,#06b6d4);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
      h2{margin:0 0 10px;font-size:1.25rem;font-weight:700;color:inherit}
      p{margin:0 0 24px;color:#52525b;font-size:0.95rem;line-height:1.6}
      a{display:inline-block;padding:12px 24px;background:#2563eb;color:#ffffff;border-radius:12px;text-decoration:none;font-weight:700;font-size:0.95rem;transition:background 0.2s}
      a:hover{background:#1d4ed8}
      @media (prefers-color-scheme: dark){
        body{background:#090d16;color:#f8fafc}
        .card{background:#111726;border-color:rgba(255,255,255,0.08);box-shadow:0 20px 40px rgba(0,0,0,0.4)}
        p{color:#94a3b8}
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>404</h1>
      <h2>Page Not Found</h2>
      <p>The page you requested does not exist or may have been moved.</p>
      <a href="/">Return to Home</a>
    </main>
  </body>
</html>`;
    fs.writeFileSync(path.join(distPath, '404.html'), staticNotFoundHtml, 'utf-8');

    // 6. Generate Master Sitemap Index (sitemap.xml), Sub-Sitemaps, and GZip (.xml.gz) companions
    const host = HOST;

    // Remove unwanted duplicate/legacy sitemap files if present in dist
    const unwantedFiles = [
      'sitemap_index.xml', 'sitemap-index.xml', 'sitemapindex.xml',
      'sitemap_apps.xml', 'sitemap-app.xml', 'sitemap_app.xml',
      'sitemap-categories.xml', 'sitemap_categories.xml', 'sitemap-category.xml', 'sitemap_category.xml',
      'sitemap_static.xml', 'sitemap-pages.xml', 'sitemap_pages.xml',
      'sitemap_news.xml', 'sitemap-posts.xml', 'sitemap_posts.xml',
      'sitemap_videos.xml', 'sitemap-video.xml', 'sitemap_video.xml',
      'sitemap_developers.xml', 'sitemap-blogs.xml', 'sitemap_blogs.xml'
    ];
    for (const u of unwantedFiles) {
      const uPath = path.join(distPath, u);
      if (fs.existsSync(uPath)) {
        try { fs.unlinkSync(uPath); } catch (e) {}
      }
      const gzPath = path.join(distPath, `${u}.gz`);
      if (fs.existsSync(gzPath)) {
        try { fs.unlinkSync(gzPath); } catch (e) {}
      }
      const brPath = path.join(distPath, `${u}.br`);
      if (fs.existsSync(brPath)) {
        try { fs.unlinkSync(brPath); } catch (e) {}
      }
    }

    const publicPath = path.resolve(process.cwd(), 'public');
    const sitemaps = generateAllSitemaps(data, host);

    for (const [filename, xmlContent] of Object.entries(sitemaps)) {
      const xmlStr = xmlContent as string;
      const gzBuffer = zlib.gzipSync(Buffer.from(xmlStr, 'utf-8'), { level: 9 });

      fs.writeFileSync(path.join(distPath, filename), xmlStr, 'utf-8');
      fs.writeFileSync(path.join(distPath, `${filename}.gz`), gzBuffer);

      if (fs.existsSync(publicPath)) {
        try {
          fs.writeFileSync(path.join(publicPath, filename), xmlStr, 'utf-8');
        } catch (e) {}
      }
    }

    // 3. Copy authoritative public/robots.txt (with per-UA Disallow rules) to dist/robots.txt and normalize Sitemap URLs
    const publicRobotsPath = path.join(publicPath, 'robots.txt');
    if (fs.existsSync(publicRobotsPath)) {
      let robotsTxt = fs.readFileSync(publicRobotsPath, 'utf-8');
      if (host && !host.includes('localhost') && !host.includes('127.0.0.1')) {
        robotsTxt = robotsTxt
          .replace(/^Sitemap:\s*https?:\/\/[^/\s]+\/([^\s]+)$/gm, `Sitemap: ${host}/$1`)
          .replace(/^Sitemap:\s*\/([^\s]+)$/gm, `Sitemap: ${host}/$1`);
      }
      fs.writeFileSync(path.join(distPath, 'robots.txt'), robotsTxt, 'utf-8');
    }
    console.log('Generated sitemaps and copied robots.txt to dist');

    // 4. Ensure Cloudflare Pages SPA redirects and headers exist in dist
    const redirectsSrc = path.join(publicPath, '_redirects');
    const headersSrc = path.join(publicPath, '_headers');
    if (fs.existsSync(redirectsSrc)) {
      fs.copyFileSync(redirectsSrc, path.join(distPath, '_redirects'));
    } else {
      fs.writeFileSync(path.join(distPath, '_redirects'), '/*    /index.html   200\n', 'utf-8');
    }
    if (fs.existsSync(headersSrc)) {
      fs.copyFileSync(headersSrc, path.join(distPath, '_headers'));
    }

    // 5. Copy updated site.webmanifest, opensearch.xml, sitemaps, robots.txt, and materialized brand icon files from public/ to dist/
    const syncedStaticAssets = [
      'site.webmanifest',
      'opensearch.xml',
      'robots.txt',
      'sitemap.xml',
      'sitemap.xml.gz',
      'sitemap-apps.xml',
      'sitemap-apps.xml.gz',
      'sitemap-news.xml',
      'sitemap-news.xml.gz',
      'sitemap-static.xml',
      'sitemap-static.xml.gz',
      'sitemap-videos.xml',
      'sitemap-videos.xml.gz',
      'sitemap-developers.xml',
      'sitemap-developers.xml.gz',
      'favicon.ico',
      'favicon.png',
      'favicon-16x16.png',
      'favicon-32x32.png',
      'favicon-48x48.png',
      'favicon-96x96.png',
      'favicon-144x144.png',
      'apple-touch-icon.png',
      'apple-touch-icon-precomposed.png',
      'android-chrome-192x192.png',
      'android-chrome-512x512.png',
      'logo.png'
    ];
    for (const assetName of syncedStaticAssets) {
      const srcAsset = path.join(publicPath, assetName);
      if (fs.existsSync(srcAsset)) {
        try {
          fs.copyFileSync(srcAsset, path.join(distPath, assetName));
        } catch (_) {}
      }
    }

    console.log('Successfully injected static HTML, metadata, and Cloudflare routing into dist.');
  } catch (err) {
    console.error('Error during prerender:', err);
  }
}

prerender().then(() => {
  process.exit(0);
}).catch((err) => {
  console.error('Prerender error:', err);
  process.exit(0);
});
