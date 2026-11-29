import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Clock, Copy, Info } from 'lucide-react';
import { Badge } from './ui';
import MarkdownText from './MarkdownText';
import StockLogo from './StockLogo';
import { analysisTypeLabel } from '../api/ai';
import { dateTime } from '../lib/format';

function estimateReadMinutes(text) {
  const words = (text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export default function AnalysisResult({ analysis, ticker, companyName }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);
  const articleRef = useRef(null);

  const reportText = analysis?.result || '';
  const typeLabel = analysisTypeLabel(analysis.session?.analysis_type);
  const readMinutes = estimateReadMinutes(reportText);
  const isLongReport = reportText.length > 900;
  const reportKey = analysis.analysis_id || `${ticker}-${analysis.created_at}`;

  useEffect(() => {
    setCopied(false);
    clearTimeout(timerRef.current);
    return () => clearTimeout(timerRef.current);
  }, [reportKey]);

  const handleCopy = async () => {
    const header = [ticker, companyName, `Analisis ${typeLabel}`].filter(Boolean).join(' · ');
    const payload = header ? `${header}\n\n${reportText}` : reportText;
    try {
      await navigator.clipboard?.writeText(payload);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika izin clipboard dibatasi browser
    }
  };

  const scrollToTop = () => {
    articleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <article ref={articleRef} key={reportKey} className="relative overflow-hidden rounded-cards">
      {/* One-shot iris completion sweep */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] overflow-hidden" aria-hidden="true">
        <div className="animate-nav-sweep h-full w-full bg-iris/80" />
      </div>

      {/* Header */}
      <header className="animate-fade-up flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {ticker && (
              <span className="animate-pop-in inline-flex transition-transform duration-150 hover:scale-105">
                <StockLogo ticker={ticker} size="sm" />
              </span>
            )}
            <h2 className="num text-base font-semibold tracking-tight text-text">{ticker}</h2>
            <span className="animate-pop-in inline-flex">
              <Badge tone="iris">{typeLabel}</Badge>
            </span>
            {companyName && <span className="hidden truncate text-sm text-text-muted sm:inline">· {companyName}</span>}
          </div>

          <p className="num flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-muted">
            <span>
              {[analysis.model_name && `Model ${analysis.model_name}`, dateTime(analysis.created_at)]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {reportText && (
              <span className="inline-flex items-center gap-1 text-text-muted/85">
                <span aria-hidden="true">·</span>
                <Clock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>~{readMinutes} mnt baca</span>
              </span>
            )}
          </p>
        </div>

        {/* Copy report button */}
        <button
          type="button"
          onClick={handleCopy}
          disabled={!reportText}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-buttons border px-2.5 text-xs font-medium transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris disabled:pointer-events-none disabled:opacity-40 ${
            copied
              ? 'border-iris/40 bg-iris/10 text-iris'
              : 'border-border bg-bg text-text-muted hover:border-border-strong hover:bg-surface-2 hover:text-text'
          }`}
          aria-label={copied ? 'Laporan disalin' : 'Salin hasil analisis'}
        >
          {copied ? (
            <>
              <Check className="animate-pop-in h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              <span>Disalin</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Salin</span>
            </>
          )}
        </button>
      </header>

      {/* Report body */}
      <div className="animate-fade-up px-5 py-5 sm:px-6" style={{ animationDelay: '70ms' }}>
        <MarkdownText text={reportText} />
      </div>

      {/* Footer disclaimer & back-to-top */}
      <footer
        className="animate-fade-up flex flex-wrap items-center justify-between gap-2 border-t border-border bg-bg/30 px-5 py-3 text-xs text-text-muted sm:px-6"
        style={{ animationDelay: '130ms' }}
      >
        <p className="flex items-center gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-muted/80" strokeWidth={1.75} aria-hidden="true" />
          <span>Bukan saran investasi. Gunakan sebagai bahan pertimbangan dan lakukan riset sendiri.</span>
        </p>

        {isLongReport && (
          <button
            type="button"
            onClick={scrollToTop}
            className="group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-text-muted transition-colors duration-150 hover:bg-surface-2 hover:text-text active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris"
          >
            <span>Ke atas</span>
            <ArrowUp
              className="h-3.5 w-3.5 transition-transform duration-150 group-hover:-translate-y-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )}
      </footer>
    </article>
  );
}