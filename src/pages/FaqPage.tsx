import React, { useMemo } from 'react';
import { useData } from '../contexts/DataContextPublic';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, HelpCircle, ChevronDown } from 'lucide-react';
import Meta from '../components/Meta';
import { safeHtml } from '../lib/safeHtmlPublic';
import { normalizeNonWwwDomain, cleanFaqQuestion } from '../lib/seoUtils';

export default function FaqPage() {
  const { settings, fetchSettings } = useData();
  const navigate = useNavigate();
  const origin = typeof window !== 'undefined' ? normalizeNonWwwDomain(window.location.origin) : '';

  React.useEffect(() => {
    if ((!settings?.website_faqs || settings.website_faqs.length === 0) && fetchSettings) {
      fetchSettings();
    }
  }, [settings?.website_faqs, fetchSettings]);

  const faqs = useMemo(() => {
    if (settings?.website_faqs && Array.isArray(settings.website_faqs) && settings.website_faqs.length > 0) {
      return settings.website_faqs.filter((f: any) => f && f.question && f.answer);
    }
    return [];
  }, [settings?.website_faqs]);

  const handleFaqClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('a');
    if (!target) return;
    const href = target.getAttribute('href');
    if (!href) return;
    if (href.startsWith('/') && !href.startsWith('//')) {
      e.preventDefault();
      navigate(href);
    } else if (typeof window !== 'undefined' && href.startsWith(window.location.origin)) {
      try {
        const url = new URL(href);
        e.preventDefault();
        navigate(url.pathname + url.search + url.hash);
      } catch (_err) {}
    }
  };

  const pageTitle = settings?.faq_meta_title || "Frequently Asked Questions";
  const pageDesc = settings?.faq_meta_description || "Everything you need to know about app verification and downloads.";
  const canonicalUrl = origin ? `${origin}/faq` : '/faq';
  const webPageSchema = useMemo(() => ({
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": `${canonicalUrl}#webpage`,
    "url": canonicalUrl,
    "name": pageTitle,
    "headline": pageTitle,
    "description": pageDesc,
    "inLanguage": "en"
  }), [canonicalUrl, pageTitle, pageDesc]);

  return (
    <div className="w-full max-w-5xl mx-auto px-0 sm:px-4 py-3 sm:py-6 animate-fade-in pb-16 min-h-[70vh] text-left">
      <Meta
        title={pageTitle}
        description={pageDesc}
        canonical={canonicalUrl}
        schema={webPageSchema}
      />

      <div className="mb-3 sm:mb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 min-h-[40px] py-1 text-xs sm:text-sm font-medium text-zinc-500 dark:text-zinc-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Home
        </Link>
      </div>

      <div className="animate-fade-in">
        <div className="flex items-center justify-between gap-3 pb-3 sm:pb-4 mb-4 sm:mb-6 border-b border-zinc-200/80 dark:border-zinc-800/80">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <HelpCircle className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl xs:text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-900 dark:text-zinc-100">
                Frequently Asked Questions
              </h1>
              <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
                Everything you need to know about app downloads and verification.
              </p>
            </div>
          </div>
          {faqs.length > 0 && (
            <span className="hidden xs:inline-block text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
              {faqs.length} {faqs.length === 1 ? 'Question' : 'Questions'}
            </span>
          )}
        </div>

        {faqs.length > 0 ? (
          <div
            onClick={handleFaqClick}
            className="rounded-xl sm:rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/50 divide-y divide-zinc-200/70 dark:divide-zinc-800/80 overflow-hidden shadow-2xs"
          >
            {faqs.map((faq: any, idx: number) => {
              const numLabel = String(idx + 1).padStart(2, '0');
              return (
                <details
                  key={`faq-page-${idx}`}
                  open={idx === 0}
                  className="group open:bg-zinc-50/60 dark:open:bg-zinc-900/80 transition-colors duration-200"
                >
                  <summary className="list-none [&::-webkit-details-marker]:hidden w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 min-h-[52px] sm:min-h-[56px] text-left cursor-pointer select-none focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 hover:bg-zinc-50/80 dark:hover:bg-white/[0.02] transition-colors">
                    <h2 className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 m-0">
                      <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 text-[11px] font-bold tabular-nums shrink-0 mt-0.5 transition-colors">
                        {numLabel}
                      </span>
                      <span className="text-[14.5px] sm:text-[16.5px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug break-words">
                        {cleanFaqQuestion(faq.question)}
                      </span>
                    </h2>
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 flex items-center justify-center shrink-0 group-open:rotate-180 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 transition-transform duration-200"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </span>
                  </summary>

                  <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1 sm:pl-[56px] text-[14px] sm:text-[15.5px] text-zinc-700 dark:text-zinc-300 leading-[1.7] select-text">
                    <div
                      className="rich-html-boundary open-page-body prose prose-zinc dark:prose-invert prose-sm sm:prose-base max-w-none w-full break-words whitespace-normal text-[14px] sm:text-[15.5px]"
                      dangerouslySetInnerHTML={{ __html: safeHtml(faq.answer) }}
                    />
                  </div>
                </details>
              );
            })}
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
            No frequently asked questions available yet.
          </div>
        )}
      </div>
    </div>
  );
}
