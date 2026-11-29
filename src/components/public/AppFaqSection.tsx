import React from 'react';
import { useNavigate } from 'react-router-dom';
import { HelpCircle, ChevronDown } from 'lucide-react';
import { safeHtml } from '../../lib/safeHtmlPublic';
import { cleanFaqQuestion } from '../../lib/seoUtils';

interface Faq {
  question: string;
  answer: any;
}

interface AppFaqSectionProps {
  faqs?: Faq[];
}

/**
 * Industry-standard semantic HTML5 FAQ Accordion.
 * Uses native <details> and <summary> tags with pure CSS toggle.
 * Guarantees 100% of questions and answers are rendered in the raw DOM immediately,
 * allowing Googlebot, Bingbot, and AI crawlers to index FAQs without relying on heavy JavaScript execution.
 */
export default function AppFaqSection({ faqs }: AppFaqSectionProps) {
  const navigate = useNavigate();

  if (!faqs || !Array.isArray(faqs) || faqs.length === 0) return null;

  const validFaqs = faqs.filter((f) => f && f.question && f.answer);
  if (validFaqs.length === 0) return null;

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

  return (
    <section aria-labelledby="faq-heading" className="mb-6 sm:mb-10 px-0 sm:px-4 md:px-6 text-left">
      <div className="py-5 sm:py-7 border-t border-black/5 dark:border-white/5">
        <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <h2
              id="faq-heading"
              className="text-base xs:text-lg sm:text-xl font-bold text-zinc-900 dark:text-zinc-100 tracking-tight truncate"
            >
              Frequently Asked Questions
            </h2>
          </div>
          <span className="text-[11px] sm:text-xs font-semibold text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
            {validFaqs.length} {validFaqs.length === 1 ? 'Question' : 'Questions'}
          </span>
        </div>

        {/* Organized Semantic HTML5 Accordion List (All answers stay in raw DOM for SEO) */}
        <div
          onClick={handleFaqClick}
          className="rounded-xl sm:rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-zinc-900/50 divide-y divide-zinc-200/70 dark:divide-zinc-800/80 overflow-hidden shadow-2xs"
        >
          {validFaqs.map((faq, idx) => {
            const numLabel = String(idx + 1).padStart(2, '0');
            return (
              <details
                key={`faq-app-${idx}`}
                open={idx === 0}
                className="group open:bg-zinc-50/60 dark:open:bg-zinc-900/80 transition-colors duration-200"
              >
                <summary className="list-none [&::-webkit-details-marker]:hidden w-full flex items-center justify-between gap-3 px-3.5 sm:px-5 py-3.5 sm:py-4 min-h-[50px] sm:min-h-[54px] text-left cursor-pointer select-none focus:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 hover:bg-zinc-50/80 dark:hover:bg-white/[0.02] transition-colors">
                  <h3 className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1 m-0">
                    <span className="inline-flex items-center justify-center min-w-[24px] h-6 px-1.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 text-[11px] font-bold tabular-nums shrink-0 mt-0.5 transition-colors">
                      {numLabel}
                    </span>
                    <span className="text-[13.5px] xs:text-[14px] sm:text-[15.5px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug break-words">
                      {cleanFaqQuestion(faq.question)}
                    </span>
                  </h3>
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 flex items-center justify-center shrink-0 group-open:rotate-180 group-open:bg-blue-50 dark:group-open:bg-blue-900/40 group-open:text-blue-600 dark:group-open:text-blue-400 transition-transform duration-200"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </span>
                </summary>

                <div className="px-3.5 sm:px-5 pb-4 pt-1 sm:pl-[56px] text-[13.5px] sm:text-[15px] text-zinc-700 dark:text-zinc-300 leading-relaxed select-text">
                  <div
                    className="rich-html-boundary open-page-body prose prose-zinc dark:prose-invert prose-sm sm:prose-base max-w-none w-full break-words whitespace-normal text-[13.5px] sm:text-[15px]"
                    dangerouslySetInnerHTML={{ __html: safeHtml(faq.answer) }}
                  />
                </div>
              </details>
            );
          })}
        </div>
      </div>
    </section>
  );
}
