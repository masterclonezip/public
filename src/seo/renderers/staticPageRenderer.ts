import { getField, optimizeImageUrl, cleanFaqQuestion } from '../utils';
import {
  DEFAULT_DISCLAIMER_HTML,
  DEFAULT_ETHICS_HTML,
  DEFAULT_PRIVACY_HTML,
  DEFAULT_TERMS_HTML,
  DEFAULT_RESPONSIBILITY_HTML,
  DEFAULT_REPORT_REMOVAL_HTML,
  DEFAULT_NOTICE_HTML,
  DEFAULT_ABOUT_HTML
} from '../../lib/defaultLegalContent';
import { escapeHtml, sanitizeHtml } from './common';

export function renderCategoriesList(categoriesList: Array<{ name: string; slug: string; count: number }>, settings: any): string {
  const siteTitle = getField(settings, 'site_title') || '';
  
  let catsHtml = '';
  categoriesList.forEach(cat => {
    catsHtml += `
      <a href="/category/${encodeURIComponent(cat.slug)}" class="p-6 bg-white dark:bg-zinc-900 border border-black/5 hover:border-blue-500/30 rounded-3xl transition text-left flex items-center justify-between group shadow-2xs">
        <div>
          <h2 class="font-bold text-lg text-zinc-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">${escapeHtml(cat.name)}</h2>
          <p class="text-xs text-zinc-500 dark:text-zinc-400 mt-1">${cat.count} Verified Application${cat.count === 1 ? '' : 's'}</p>
        </div>
        <span class="text-blue-600 dark:text-blue-400 font-bold text-sm group-hover:translate-x-1 transition-transform">Explore →</span>
      </a>
    `;
  });

  return `
    <div class="w-full max-w-5xl mx-auto py-3 sm:py-6 px-0 sm:px-4 text-left">
      <nav aria-label="Breadcrumb" class="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mb-3 sm:mb-5 text-left">
        <a href="/" class="hover:text-blue-600">Home</a>
        <span>/</span>
        <span class="font-bold text-zinc-800 dark:text-zinc-200">Categories</span>
      </nav>
      <div class="pb-3 sm:pb-4 mb-4 sm:mb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <h1 class="text-xl xs:text-2xl sm:text-4xl font-extrabold text-zinc-900 dark:text-white mb-1">Application Categories</h1>
        <p class="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">Browse apps by category.</p>
      </div>
      <div class="grid sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        ${catsHtml || '<p class="text-center text-zinc-400 py-10 col-span-full">No categories available.</p>'}
      </div>
    </div>
  `;
}

export function renderDevelopersList(developers: any[], _settings: any): string {
  const devList = (Array.isArray(developers) && developers.length > 0)
    ? developers
    : (Array.isArray(_settings?.developers) ? _settings.developers : []);

  if (devList.length === 0) {
    return `
      <div class="animate-fade-in">
        <div class="w-full max-w-5xl mx-auto px-0 sm:px-4 py-8 sm:py-12 pb-16 min-h-[60vh] flex flex-col items-center justify-center text-center">
          <div class="max-w-lg mx-auto py-8">
            <h1 class="text-2xl sm:text-3xl font-black mb-3 text-zinc-900 dark:text-white uppercase tracking-tight">Our Developers</h1>
            <p class="text-[15px] sm:text-base text-zinc-600 dark:text-zinc-400 font-medium">Information about our developers is not available at this moment. Please check back later.</p>
          </div>
        </div>
      </div>
    `;
  }

  let cards = '';
  devList.forEach(d => {
    const name = getField(d, 'name') || getField(d, 'title') || 'Developer';
    const logo = getField(d, 'image_url') || getField(d, 'logo_url') || getField(d, 'icon_url');
    const optimizedLogo = logo ? optimizeImageUrl(logo, 256) : '';
    const bio = getField(d, 'bio') || getField(d, 'description') || '';
    const role = getField(d, 'role') || 'Verified Developer';
    const github = getField(d, 'github') || '';
    const twitter = getField(d, 'twitter') || '';
    const initial = (name || 'D').trim().charAt(0).toUpperCase();

    cards += `
      <div class="border border-zinc-200/80 dark:border-zinc-800/80 rounded-2xl p-5 sm:p-6 transition-all flex flex-col items-center text-center group animate-fade-in">
        <div class="w-28 h-28 sm:w-32 sm:h-32 rounded-full overflow-hidden mb-5 sm:mb-6 border-4 border-white dark:border-zinc-800 shadow-xl group-hover:scale-105 transition-transform duration-500 bg-gradient-to-br from-blue-600/15 to-indigo-600/15 flex items-center justify-center">
          ${optimizedLogo ? `
            <img src="${escapeHtml(optimizedLogo)}" alt="${escapeHtml(name)}" loading="lazy" decoding="async" width="128" height="128" class="w-full h-full object-cover" />
          ` : `
            <span class="text-3xl font-black text-blue-600 dark:text-blue-400 select-none">${escapeHtml(initial)}</span>
          `}
        </div>
        <h3 class="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white mb-2 tracking-tight">${escapeHtml(name)}</h3>
        <div class="bg-pink-500/10 text-pink-600 dark:text-pink-400 px-4 py-1.5 rounded-full text-xs font-black uppercase tracking-widest mb-4">${escapeHtml(role)}</div>
        ${bio ? `<p class="text-slate-600 dark:text-slate-400 mb-8 flex-grow font-medium text-[15px] sm:text-sm leading-relaxed">${escapeHtml(bio)}</p>` : ''}
        <div class="flex gap-4 mt-auto pt-6 border-t border-black/5 dark:border-white/5 w-full justify-center">
          ${github ? `<a href="${escapeHtml(github)}" target="_blank" rel="noopener noreferrer" class="w-11 h-11 flex items-center justify-center bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10 rounded-xl transition-colors text-zinc-700 dark:text-zinc-300 hover:text-black dark:hover:text-white" title="GitHub" aria-label="${escapeHtml(name)} GitHub Profile"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"></path><path d="M9 18c-4.51 2-5-2-7-2"></path></svg></a>` : ''}
          ${twitter ? `<a href="${escapeHtml(twitter)}" target="_blank" rel="noopener noreferrer" class="w-11 h-11 flex items-center justify-center bg-black/5 hover:bg-black/10 dark:bg-white/5 dark:hover:bg-white/10 rounded-xl transition-colors text-zinc-700 dark:text-zinc-300 hover:text-blue-500 dark:hover:text-blue-400" title="Twitter" aria-label="${escapeHtml(name)} Twitter Profile"><svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z"></path></svg></a>` : ''}
        </div>
      </div>
    `;
  });

  return `
    <div class="animate-fade-in">
      <div class="w-full max-w-5xl mx-auto px-0 sm:px-4 py-4 sm:py-8 pb-16 min-h-[70vh]">
        <div class="w-full">
          <div class="text-left sm:text-center pb-4 sm:pb-6 mb-6 sm:mb-10 border-b border-zinc-200/80 dark:border-zinc-800/80 animate-fade-in">
            <h1 class="text-2xl xs:text-3xl sm:text-5xl font-extrabold mb-2 text-zinc-900 dark:text-zinc-100 tracking-tight">Meet Our Team</h1>
            <p class="text-sm sm:text-lg text-zinc-600 dark:text-zinc-400 font-medium max-w-2xl sm:mx-auto">The creative minds and technical experts building the future.</p>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6">${cards}</div>
        </div>
      </div>
    </div>
  `;
}

function renderStandardLegalLayout(heading: string, statusLabel: string, statusValue: string, emailLabel: string, supportEmail: string, contentHtml: string): string {
  return `
    <div class="w-full max-w-5xl mx-auto px-0 sm:px-4 py-3 sm:py-6 animate-fade-in pb-16 min-h-[70vh] text-left">
      <div class="mb-3 sm:mb-5">
        <a href="/" class="inline-flex items-center gap-1.5 min-h-[40px] py-1 text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 12H5M12 19l-7-7 7-7"></path></svg>
          Home
        </a>
      </div>
      <div class="animate-fade-in">
        <h1 class="text-xl xs:text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100 mb-2 sm:mb-3">${escapeHtml(heading)}</h1>
        <div class="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 pb-3 sm:pb-4 mb-4 sm:mb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div><span class="font-semibold text-zinc-700 dark:text-zinc-300">${escapeHtml(statusLabel)}:</span> ${escapeHtml(statusValue)}</div>
          ${supportEmail ? `<div><span class="font-semibold text-zinc-700 dark:text-zinc-300">${escapeHtml(emailLabel)}:</span> ${escapeHtml(supportEmail)}</div>` : ''}
        </div>
        <div class="rich-html-boundary open-page-body prose prose-zinc dark:prose-invert max-w-none text-[15px] sm:text-base text-zinc-700 dark:text-zinc-300 font-medium leading-[1.7]">${contentHtml}</div>
      </div>
    </div>
  `;
}

export function renderAbout(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'about_content') || DEFAULT_ABOUT_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout('About Us', 'Platform', 'Verifiable & Transparent', 'Inquiries', email, content);
}

export function renderContact(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'contact_content') || '');
  const email = getField(settings, 'support_email', '');
  return `
    <div class="w-full max-w-5xl mx-auto px-0 sm:px-4 py-3 sm:py-6 animate-fade-in pb-16 min-h-[70vh] text-left">
      <div class="mb-3 sm:mb-5">
        <a href="/" class="inline-flex items-center gap-1.5 min-h-[40px] py-1 text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 12H5M12 19l-7-7 7-7"></path></svg>
          Home
        </a>
      </div>
      <div class="grid lg:grid-cols-12 gap-6 sm:gap-10 items-start">
        <div class="lg:col-span-12 xl:col-span-5 space-y-5">
          <div>
            <h1 class="text-xl xs:text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100 pb-3 mb-4 border-b border-zinc-200/80 dark:border-zinc-800/80">Contact Us</h1>
            <div class="rich-html-boundary open-page-body markdown-body text-[15px] sm:text-base text-zinc-700 dark:text-zinc-300 leading-[1.7] font-medium">${content}</div>
          </div>
          <div class="space-y-3 sm:space-y-4">
            <div class="flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80">
              <div class="bg-blue-500/10 p-2.5 rounded-xl border border-blue-500/20 shrink-0">
                <svg class="w-5 h-5 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"></path></svg>
              </div>
              <div class="min-w-0">
                <h3 class="font-bold text-[11px] uppercase tracking-wider text-zinc-400 mb-0.5">Email</h3>
                <p class="text-zinc-900 dark:text-zinc-100 font-semibold text-sm sm:text-base break-all">${escapeHtml(email)}</p>
              </div>
            </div>
            <div class="flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80">
              <div class="bg-pink-500/10 p-2.5 rounded-xl border border-pink-500/20 shrink-0">
                <svg class="w-5 h-5 text-pink-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"></path></svg>
              </div>
              <div>
                <h3 class="font-bold text-[11px] uppercase tracking-wider text-zinc-400 mb-0.5">Live Chat</h3>
                <p class="text-zinc-900 dark:text-zinc-100 font-semibold text-sm sm:text-base">Monday to Saturday, 10:00 AM - 3:00 PM (Instant reply in every section)</p>
              </div>
            </div>
            <div class="flex items-start gap-3.5 p-3.5 sm:p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800/80">
              <div class="bg-purple-500/10 p-2.5 rounded-xl border border-purple-500/20 shrink-0">
                <svg class="w-5 h-5 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
              </div>
              <div>
                <h3 class="font-bold text-[11px] uppercase tracking-wider text-zinc-400 mb-0.5">Office</h3>
                <p class="text-zinc-900 dark:text-zinc-100 font-semibold text-sm sm:text-base">Plot No. 18, 4th Floor, Commercial Complex, Sector 12, Dwarka, New Delhi, Delhi 110075, India</p>
              </div>
            </div>
          </div>
        </div>
        <div class="lg:col-span-12 xl:col-span-7 pt-4 lg:pt-0 border-t lg:border-t-0 border-zinc-200/80 dark:border-zinc-800/80 space-y-4">
          <div class="pb-2 border-b border-zinc-200/80 dark:border-zinc-800/80">
            <h2 class="text-lg sm:text-2xl font-bold text-zinc-900 dark:text-zinc-100">Send a Message</h2>
          </div>
          <div>
            <label class="block text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">Name</label>
            <div class="w-full min-h-[46px] p-3.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl"></div>
          </div>
          <div>
            <label class="block text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">Email</label>
            <div class="w-full min-h-[46px] p-3.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl"></div>
          </div>
          <div>
            <label class="block text-xs sm:text-sm font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">Message</label>
            <div class="w-full h-36 sm:h-44 p-3.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl"></div>
          </div>
          <div class="w-full min-h-[48px] bg-blue-600 text-white font-bold py-3.5 rounded-xl flex items-center justify-center text-sm shadow-md">Send Message</div>
        </div>
      </div>
    </div>
  `;
}

export function renderPrivacy(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'privacy_content') || DEFAULT_PRIVACY_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout('Privacy Policy', 'Security Status', 'Secured & Active', 'Support Email', email, content);
}

export function renderReportRemoval(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'report_removal_content') || DEFAULT_REPORT_REMOVAL_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout('Report & Removal Policy', 'DMCA & Takedowns', 'Active 24/7', 'Compliance Desk', email, content);
}

export function renderTerms(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'terms_content') || DEFAULT_TERMS_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout('Terms & Conditions', 'Agreement Status', 'Active & Binding', 'Support Contact', email, content);
}

export function renderResponsibility(settings: any): string {
  const content = sanitizeHtml(getField(settings, 'responsibility_content') || DEFAULT_RESPONSIBILITY_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout('Platform Responsibility Clause', 'Safety & Compliance', 'Verified Policy', 'Helpdesk', email, content);
}

export function renderNotice(settings: any): string {
  const heading = getField(settings, 'important_notice_heading') || 'Important Notice';
  const content = sanitizeHtml(getField(settings, 'important_notice') || DEFAULT_NOTICE_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout(heading, 'Advisory Type', 'Official Platform Notice', 'Support Contact', email, content);
}

export function renderEthics(settings: any): string {
  const heading = getField(settings, 'ethics_heading') || 'Ethics & Safety';
  const content = sanitizeHtml(getField(settings, 'ethics_discrimination_text') || DEFAULT_ETHICS_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout(heading, 'Policy Status', 'Active & Enforced', 'Compliance Contact', email, content);
}

export function renderDisclaimer(settings: any): string {
  const heading = getField(settings, 'disclaimer_heading') || 'Disclaimer';
  const content = sanitizeHtml(getField(settings, 'disclaimer_text') || DEFAULT_DISCLAIMER_HTML);
  const email = getField(settings, 'support_email') || '';
  return renderStandardLegalLayout(heading, 'Notice Type', 'Liability Disclaimer', 'Support Desk', email, content);
}

export function render404(urlPath: string, settings: any): string {
  const siteTitle = getField(settings, 'site_title') || '';
  return `
    <div class="py-16 text-center max-w-2xl mx-auto px-4 min-h-[60vh]">
      <div class="inline-flex items-center justify-center w-20 h-20 bg-red-500/10 text-red-600 dark:text-red-400 rounded-3xl mb-6 font-extrabold text-3xl">404</div>
      <h1 class="text-4xl sm:text-5xl font-extrabold text-zinc-900 dark:text-white mb-4">404 - Page Not Found</h1>
      <h2 class="text-lg font-bold text-zinc-600 dark:text-zinc-400 mb-6">The requested resource could not be found</h2>
      <p class="text-sm text-zinc-500 dark:text-zinc-400 mb-8 leading-relaxed">
        The URL <code class="bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded text-red-500 font-mono text-sm">${escapeHtml(urlPath)}</code> does not match any application listing, news bulletin, or page.
      </p>
      <div class="flex flex-wrap items-center justify-center gap-4">
        <a href="/" class="bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 px-8 rounded-2xl shadow-md transition">Return to Homepage</a>
        <a href="/news" class="bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-900 dark:text-white font-bold py-3.5 px-8 rounded-2xl transition">Latest News</a>
      </div>
    </div>
  `;
}

export function renderFaqPage(settings: any): string {
  const siteFaqs = Array.isArray(settings?.website_faqs) ? settings.website_faqs.filter((f: any) => f && f.question && f.answer) : [];
  return `
    <div class="w-full max-w-5xl mx-auto px-0 sm:px-4 py-3 sm:py-6 animate-fade-in pb-16 min-h-[70vh] text-left">
      <div class="mb-3 sm:mb-5">
        <a href="/" class="inline-flex items-center gap-1.5 min-h-[40px] py-1 text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 12H5M12 19l-7-7 7-7"></path></svg>
          Home
        </a>
      </div>
      <div class="animate-fade-in">
        <div class="flex items-center justify-between gap-3 pb-3 sm:pb-4 mb-4 sm:mb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div class="flex items-center gap-3 min-w-0">
            <div class="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <svg class="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><path d="M12 17h.01"></path></svg>
            </div>
            <div class="min-w-0">
              <h1 class="text-xl xs:text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
                Frequently Asked Questions
              </h1>
              <p class="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                Everything you need to know about app downloads and verification.
              </p>
            </div>
          </div>
          ${siteFaqs.length > 0 ? `<span class="hidden xs:inline-block text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">${siteFaqs.length} ${siteFaqs.length === 1 ? 'Question' : 'Questions'}</span>` : ''}
        </div>
        ${siteFaqs.length > 0 ? `
          <div class="rounded-xl sm:rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/50 divide-y divide-zinc-200/70 dark:divide-zinc-800/80 overflow-hidden shadow-2xs">
            ${siteFaqs.map((faq: any, idx: number) => {
              const numLabel = String(idx + 1).padStart(2, '0');
              return `
                <details class="group open:bg-zinc-50/60 dark:open:bg-zinc-900/80 transition-colors duration-200"${idx === 0 ? ' open' : ''}>
                  <summary class="list-none [&::-webkit-details-marker]:hidden w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 min-h-[52px] sm:min-h-[56px] text-left cursor-pointer select-none focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 hover:bg-zinc-50/80 dark:hover:bg-white/[0.02] transition-colors">
                    <h2 class="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 m-0">
                      <span class="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 text-[11px] font-bold tabular-nums shrink-0 mt-0.5 transition-colors">${numLabel}</span>
                      <span class="text-[14.5px] sm:text-[16.5px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug break-words">${escapeHtml(cleanFaqQuestion(faq.question))}</span>
                    </h2>
                    <span aria-hidden="true" class="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 flex items-center justify-center shrink-0 group-open:rotate-180 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 transition-transform duration-200">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"></path></svg>
                    </span>
                  </summary>
                  <div class="px-4 sm:px-5 pb-4 sm:pb-5 pt-1 sm:pl-[56px] text-[14px] sm:text-[15.5px] text-zinc-700 dark:text-zinc-300 leading-[1.7] select-text">
                    <div class="rich-html-boundary open-page-body prose prose-zinc dark:prose-invert prose-sm sm:prose-base max-w-none w-full break-words whitespace-normal text-[14px] sm:text-[15.5px]">${sanitizeHtml(faq.answer)}</div>
                  </div>
                </details>
              `;
            }).join('')}
          </div>
        ` : `
          <div class="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            No frequently asked questions available yet.
          </div>
        `}
      </div>
    </div>
  `;
}
