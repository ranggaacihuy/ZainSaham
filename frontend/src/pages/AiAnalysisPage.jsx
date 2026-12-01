import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Check,
  FileText,
  Layers,
  LineChart,
  MessageSquareText,
  Newspaper,
  Plus,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Button, Card, ErrorState, Field, PageHeader, Skeleton, SkeletonText, Tabs } from '../components/ui';
import AnalysisResult from '../components/AnalysisResult';
import ChatPanel from '../components/ChatPanel';
import StockLogo from '../components/StockLogo';
import StockSelectDropdown from '../components/StockSelectDropdown';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useAsync from '../hooks/useAsync';
import { loadEquities } from '../lib/stocksStore';
import { ANALYSIS_TYPES, analyze } from '../api/ai';

const MODES = [
  { value: 'analisis', label: 'Analisis', icon: BarChart3 },
  { value: 'chat', label: 'Tanya AI', icon: MessageSquareText },
];

const BENTO_META = {
  teknikal: {
    icon: LineChart,
    label: 'Teknikal',
    subtitle: 'Indikator harga, tren & volume',
  },
  fundamental: {
    icon: BarChart3,
    label: 'Fundamental',
    subtitle: 'Laporan keuangan & valuasi',
  },
  sentimen: {
    icon: Newspaper,
    label: 'Sentimen',
    subtitle: 'Berita pasar & opini publik',
  },
  combined: {
    icon: Layers,
    label: 'Menyeluruh',
    subtitle: 'Kombinasi semua aspek',
  },
};

const QUICK_TICKERS = ['BBCA', 'ANTM', 'BBRI', 'ADRO', 'TLKM'];

const PREVIEW_CARDS = [
  {
    icon: FileText,
    title: 'Ringkasan Eksekutif',
    desc: 'Sintesis kondisi terkini emiten, kekuatan utama, dan risiko kunci secara objektif.',
    scopes: ['teknikal', 'fundamental', 'combined'],
  },
  {
    icon: Activity,
    title: 'Level Support & Resistance',
    desc: 'Pembacaan indikator teknikal harian (RSI, MACD, SMA 20/50) beserta struktur harga.',
    scopes: ['teknikal', 'combined'],
  },
  {
    icon: Newspaper,
    title: 'Sentimen & Katalis Pasar',
    desc: 'Rangkuman berita terbaru, rasio keuangan kuartalan/tahunan, dan katalis penggerak.',
    scopes: ['fundamental', 'sentimen', 'combined'],
  },
];

const STEP_BY_TYPE = {
  teknikal: 'Menghitung indikator teknikal (RSI, MACD, SMA) & struktur harga',
  fundamental: 'Membedah laporan keuangan, margin, dan rasio valuasi emiten',
  sentimen: 'Memindai berita pasar terbaru dan katalis sentimen publik',
  combined: 'Menggabungkan data teknikal, fundamental, dan sentimen pasar',
};

const chatSessionsByStock = new Map();

function StockSelect({ stocks, value, onChange, flash }) {
  return (
    <Field label="Saham" htmlFor="ai-stock">
      <div className={`rounded-inputs transition-shadow ${flash ? 'animate-field-flash' : ''}`}>
        <StockSelectDropdown id="ai-stock" stocks={stocks} value={value} onChange={onChange} placeholder="Pilih saham" />
      </div>
    </Field>
  );
}

function AnalysisTypeBento({ value, onChange }) {
  const [interacted, setInteracted] = useState(false);

  const handleSelect = (nextValue) => {
    setInteracted(true);
    onChange(nextValue);
  };

  return (
    <div role="radiogroup" aria-label="Jenis analisis" className="grid grid-cols-2 gap-2.5">
      {ANALYSIS_TYPES.map((item) => {
        const active = item.value === value;
        const meta = BENTO_META[item.value] || BENTO_META.combined;
        const Icon = meta.icon;

        return (
          <button
            key={item.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => handleSelect(item.value)}
            className={`group relative flex flex-col justify-between rounded-[10px] border p-3 text-left transition-all duration-150 ease-out active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris ${
              active
                ? 'border-iris bg-iris/[0.06] text-text shadow-[0_1px_2px_rgba(75,73,170,0.08)]'
                : 'border-border bg-bg/60 text-text hover:-translate-y-[1px] hover:border-border-strong hover:bg-surface-2'
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-md border transition-all duration-200 ${
                  active
                    ? 'border-iris/30 bg-iris/10 text-iris'
                    : 'border-border bg-surface text-text-muted group-hover:scale-105 group-hover:text-text'
                }`}
                aria-hidden="true"
              >
                <Icon
                  key={active && interacted ? `${item.value}-active` : item.value}
                  className={`h-4 w-4 transition-transform duration-200 ${active && interacted ? 'animate-pop-in' : ''}`}
                  strokeWidth={1.75}
                />
              </span>

              <span
                className={`relative flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors duration-150 ${
                  active ? 'border-iris' : 'border-border-strong group-hover:border-text-muted'
                }`}
                aria-hidden="true"
              >
                {active && interacted && (
                  <span
                    key={`${item.value}-burst`}
                    className="animate-ring-burst pointer-events-none absolute -inset-1 rounded-full border border-iris/70"
                  />
                )}
                <span
                  className={`h-1.5 w-1.5 rounded-full bg-iris transition-all duration-200 ${
                    active ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                  } ${active && interacted ? 'animate-pop-in' : ''}`}
                />
              </span>
            </div>

            <div className="mt-3">
              <p className="text-xs font-medium text-text sm:text-sm">{item.label}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-text-muted">{meta.subtitle}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}

function AnalysisLoadingState({ ticker, analysisType }) {
  const [stepIndex, setStepIndex] = useState(0);

  const steps = [
    `Mengambil data pasar & profil emiten ${ticker}`,
    STEP_BY_TYPE[analysisType] || STEP_BY_TYPE.combined,
    'Menyusun ringkasan eksekutif, level kunci, dan risiko utama',
  ];

  useEffect(() => {
    setStepIndex(0);
    const t1 = setTimeout(() => setStepIndex(1), 2400);
    const t2 = setTimeout(() => setStepIndex(2), 6200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [ticker, analysisType]);

  return (
    <Card className="animate-fade-up min-h-[540px]">
      <div className="mb-5 border-b border-border pb-4" aria-live="polite">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-sm text-text">
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-iris opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-iris" />
            </span>
            <span className="font-medium">AI sedang menganalisis {ticker}</span>
          </div>
          <span className="num rounded-badges border border-iris/30 bg-iris/10 px-2 py-0.5 text-[11px] font-medium text-iris">
            {(BENTO_META[analysisType] || BENTO_META.combined).label}
          </span>
        </div>

        <div className="relative mt-3 h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
          <div className="animate-scan-bar h-full w-1/3 rounded-full bg-iris/80" />
        </div>

        <ul className="mt-4 space-y-2">
          {steps.map((label, idx) => {
            const done = idx < stepIndex;
            const current = idx === stepIndex;
            return (
              <li
                key={label}
                className={`flex items-center gap-2.5 text-xs transition-opacity duration-300 ${
                  done || current ? 'opacity-100' : 'opacity-40'
                }`}
              >
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-200 ${
                    done
                      ? 'border-iris bg-iris text-white'
                      : current
                        ? 'border-iris bg-iris/10 text-iris'
                        : 'border-border-strong bg-bg'
                  }`}
                  aria-hidden="true"
                >
                  {done ? (
                    <Check className="animate-pop-in h-2.5 w-2.5" strokeWidth={2.5} />
                  ) : (
                    <span className={`h-1.5 w-1.5 rounded-full bg-iris ${current ? 'animate-pulse' : 'opacity-0'}`} />
                  )}
                </span>
                <span className={current ? 'font-medium text-text' : 'text-text-muted'}>{label}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <SkeletonText lines={8} />
    </Card>
  );
}

function ResearchBlueprint({ stock, stocks, missingTicker, ticker, analysisType, onSelectStock, onRun, running }) {
  const availableQuick = QUICK_TICKERS.filter((t) => !stocks || stocks.some((s) => s.ticker === t));
  const chips = availableQuick.length > 0 ? availableQuick : (stocks || []).slice(0, 5).map((s) => s.ticker);
  const scopeMeta = BENTO_META[analysisType] || BENTO_META.combined;

  return (
    <div className="relative flex min-h-[540px] flex-col justify-between overflow-hidden rounded-cards bg-surface p-6 shadow-subtle sm:p-8">
      <div className="bg-dot-grid pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />

      <div className="relative z-[1] flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div className="flex items-center gap-2 text-xs text-text-muted">
          <Terminal className="h-3.5 w-3.5 text-iris" strokeWidth={1.75} aria-hidden="true" />
          <span className="num uppercase tracking-wider">Research Workbench · AI Engine</span>
        </div>

        <span
          className={`num inline-flex items-center gap-1.5 rounded-badges border px-2.5 py-0.5 text-[11px] transition-colors duration-200 ${
            stock
              ? 'border-iris/30 bg-iris/[0.06] text-text'
              : 'border-border bg-bg text-text-muted'
          }`}
        >
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            {stock && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-iris opacity-60" />}
            <span className={`relative inline-flex h-1.5 w-1.5 rounded-full transition-colors duration-200 ${stock ? 'bg-iris' : 'bg-text-muted'}`} />
          </span>
          {stock ? `${stock.ticker} · ${scopeMeta.label}` : 'Menunggu pilihan emiten'}
        </span>
      </div>

      <div
        key={stock ? stock.ticker : missingTicker ? `missing-${ticker}` : 'empty'}
        className="animate-fade-up relative z-[1] mx-auto my-10 flex max-w-lg flex-col items-center text-center"
      >
        {stock ? (
          <div className="animate-pop-in">
            <StockLogo ticker={stock.ticker} size="lg" />
          </div>
        ) : (
          <span
            key={analysisType}
            className="animate-pop-in flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-bg text-text shadow-subtle"
          >
            <Sparkles className="h-5 w-5 text-iris" strokeWidth={1.75} aria-hidden="true" />
          </span>
        )}

        <h2 className="mt-4 text-lg font-medium text-text sm:text-xl">
          {missingTicker
            ? `Saham ${ticker} tidak ditemukan`
            : stock
              ? `Siap Menganalisis ${stock.ticker}`
              : 'Siap Menjalankan Analisis AI'}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-text-muted">
          {missingTicker
            ? 'Emiten yang Anda cari belum tersedia. Silakan pilih emiten lain melalui daftar di panel kiri atau pintasan di bawah.'
            : stock
              ? `${stock.company_name}. Cakupan aktif: ${scopeMeta.label} (${scopeMeta.subtitle.toLowerCase()}).`
              : 'Pilih emiten di panel kiri atau gunakan pintasan cepat di bawah untuk membedah data pasar secara mendalam.'}
        </p>

        {stock ? (
          <Button
            variant="primary"
            size="md"
            className="group mt-5 transition-transform duration-150 active:scale-[0.98]"
            onClick={onRun}
            disabled={running}
          >
            {running ? 'Menganalisis…' : `Jalankan analisis ${stock.ticker}`}
            <ArrowRight
              className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </Button>
        ) : (
          chips.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <span className="text-xs text-text-muted">Pintasan emiten:</span>
              {chips.map((code, idx) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onSelectStock(code, { fromChip: true })}
                  style={{ animationDelay: `${idx * 35}ms` }}
                  className="animate-fade-up group num inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-bg pl-1.5 pr-2.5 text-xs font-medium text-text transition-all duration-150 hover:-translate-y-0.5 hover:border-iris hover:bg-iris/10 hover:text-iris active:translate-y-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris"
                >
                  <span className="transition-transform duration-150 group-hover:scale-110">
                    <StockLogo ticker={code} size="sm" />
                  </span>
                  {code}
                </button>
              ))}
            </div>
          )
        )}
      </div>

      <div className="relative z-[1] grid grid-cols-1 gap-3 border-t border-border pt-5 sm:grid-cols-3">
        {PREVIEW_CARDS.map((card) => {
          const Icon = card.icon;
          const highlighted = card.scopes.includes(analysisType);

          return (
            <div
              key={card.title}
              className={`rounded-lg border p-3.5 transition-all duration-200 ${
                highlighted
                  ? 'border-iris/35 bg-iris/[0.04] opacity-100'
                  : 'border-border bg-bg/70 opacity-55 hover:opacity-90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded border transition-colors duration-200 ${
                      highlighted
                        ? 'border-iris/30 bg-iris/10 text-iris'
                        : 'border-border bg-surface text-text-muted'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <h3 className="text-xs font-medium text-text">{card.title}</h3>
                </div>
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full bg-iris transition-all duration-200 ${
                    highlighted ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
                  }`}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-xs leading-relaxed text-text-muted">{card.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function AiAnalysisPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get('mode') === 'chat' ? 'chat' : 'analisis';
  const ticker = (searchParams.get('ticker') || '').toUpperCase();
  const sessionParam = Number(searchParams.get('session')) || null;

  const stocks = useAsync((opts) => loadEquities(opts), []);
  const stock = stocks.data?.find((s) => s.ticker === ticker) || null;

  const [analysisType, setAnalysisType] = useState('combined');
  const [run, setRun] = useState({ status: 'idle', result: null, error: null, ticker: null });
  const runIdRef = useRef(0);
  const chatKeyOf = (stockId) => `${user?.user_id}:${stockId}`;
  const [chatKey, setChatKey] = useState(0);
  const [stockFlash, setStockFlash] = useState(false);

  const flashTimerRef = useRef(null);
  const prevModeRef = useRef(mode);
  const [modeAnim, setModeAnim] = useState('');

  useEffect(() => {
    if (prevModeRef.current !== mode) {
      setModeAnim(mode === 'chat' ? 'animate-tab-from-right' : 'animate-tab-from-left');
      prevModeRef.current = mode;
    }
  }, [mode]);

  useEffect(() => () => clearTimeout(flashTimerRef.current), []);

  const triggerStockFlash = () => {
    clearTimeout(flashTimerRef.current);
    setStockFlash(false);
    requestAnimationFrame(() => {
      setStockFlash(true);
      flashTimerRef.current = setTimeout(() => setStockFlash(false), 650);
    });
  };

  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') next.delete(key);
      else next.set(key, String(value));
    });
    setSearchParams(next, { replace: true });
  };

  const selectStock = (nextTicker, options = {}) => {
    const next = stocks.data?.find((s) => s.ticker === nextTicker);
    const remembered = next ? chatSessionsByStock.get(chatKeyOf(next.stock_id)) : null;
    updateParams({ ticker: nextTicker, session: mode === 'chat' ? remembered : null });
    if (run.ticker !== nextTicker) {
      runIdRef.current += 1;
      setRun({ status: 'idle', result: null, error: null, ticker: null });
    }
    if (options.fromChip) triggerStockFlash();
  };

  const setMode = (value) => {
    const remembered = stock ? chatSessionsByStock.get(chatKeyOf(stock.stock_id)) : null;
    updateParams({ mode: value === 'chat' ? 'chat' : null, session: value === 'chat' ? remembered : null });
  };

  const runAnalysis = async () => {
    if (!stock) return;
    const id = ++runIdRef.current;
    setRun({ status: 'running', result: null, error: null, ticker: stock.ticker });
    try {
      const { analysis } = await analyze({ userId: user.user_id, stockId: stock.stock_id, analysisType });
      if (id === runIdRef.current) setRun({ status: 'done', result: analysis, error: null, ticker: stock.ticker });
    } catch (error) {
      if (id !== runIdRef.current) return;
      setRun({ status: 'error', result: null, error, ticker: stock.ticker });
      if (error.status === 422) addToast(error.message, 'error');
    }
  };

  const onSessionChange = (id) => {
    if (!stock) return;
    if (id) chatSessionsByStock.set(chatKeyOf(stock.stock_id), id);
    else chatSessionsByStock.delete(chatKeyOf(stock.stock_id));
    updateParams({ session: id });
  };

  const newConversation = () => {
    if (stock) chatSessionsByStock.delete(chatKeyOf(stock.stock_id));
    updateParams({ session: null });
    setChatKey((k) => k + 1);
  };

  const missingTicker = ticker && stocks.data && !stock;
  const running = run.status === 'running';

  let right;
  if (!stock) {
    right = (
      <ResearchBlueprint
        stock={null}
        stocks={stocks.data}
        missingTicker={missingTicker}
        ticker={ticker}
        analysisType={analysisType}
        onSelectStock={selectStock}
        onRun={runAnalysis}
        running={running}
      />
    );
  } else if (mode === 'chat') {
    right = (
      <div key="mode-chat" className={modeAnim}>
        <ChatPanel
          key={`${stock.stock_id}-${chatKey}`}
          stock={stock}
          userId={user.user_id}
          initialSessionId={sessionParam}
          onSessionChange={onSessionChange}
        />
      </div>
    );
  } else if (run.status === 'running') {
    right = <AnalysisLoadingState ticker={stock.ticker} analysisType={analysisType} />;
  } else if (run.status === 'error') {
    right = (
      <Card className="animate-fade-up flex min-h-[540px] items-center justify-center">
        <ErrorState error={run.error} onRetry={runAnalysis} />
      </Card>
    );
  } else if (run.status === 'done' && run.result) {
    right = (
      <Card padded={false} className="animate-fade-up min-h-[540px]">
        <AnalysisResult analysis={run.result} ticker={stock.ticker} companyName={stock.company_name} />
      </Card>
    );
  } else {
    right = (
      <div key="mode-analisis" className={modeAnim}>
        <ResearchBlueprint
          stock={stock}
          stocks={stocks.data}
          missingTicker={false}
          ticker={ticker}
          analysisType={analysisType}
          onSelectStock={selectStock}
          onRun={runAnalysis}
          running={running}
        />
      </div>
    );
  }

  return (
    <div className="w-full">
      <PageHeader
        title="Analisis AI"
        description="Jalankan analisis atau tanya AI tentang satu saham."
        actions={<Tabs variant="segmented" items={MODES} value={mode} onChange={setMode} label="Mode analisis" />}
      />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <Card title="Parameter Riset" description="Konfigurasi emiten dan cakupan analisis.">
          {stocks.loading && (
            <div className="space-y-3">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-10" />
            </div>
          )}
          {stocks.error && <ErrorState error={stocks.error} onRetry={stocks.reload} />}
          {stocks.data && (
            <div className="space-y-5">
              <StockSelect
                stocks={stocks.data}
                value={stock ? stock.ticker : ''}
                onChange={selectStock}
                flash={stockFlash}
              />

              {mode === 'analisis' ? (
                <div key="sidebar-analisis" className={`space-y-5 ${modeAnim}`}>
                  <Field label="Jenis analisis">
                    <AnalysisTypeBento value={analysisType} onChange={setAnalysisType} />
                  </Field>
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full transition-transform duration-150 active:scale-[0.98]"
                    onClick={runAnalysis}
                    disabled={!stock || running}
                  >
                    {running ? 'Menganalisis…' : 'Jalankan analisis'}
                  </Button>
                  {stock && (
                    <Link
                      to={`/analysis-history?ticker=${stock.ticker}`}
                      className="group flex items-center justify-center gap-1.5 pt-1 text-xs font-medium text-text-muted transition-colors duration-150 hover:text-text"
                    >
                      <span>Lihat riwayat analisis {stock.ticker}</span>
                      <ArrowRight
                        className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </Link>
                  )}
                </div>
              ) : (
                <div key="sidebar-chat" className={`space-y-5 ${modeAnim}`}>
                  <div className="rounded-lg border border-border bg-bg p-3.5 text-xs leading-relaxed text-text-muted">
                    AI menjawab berdasarkan data harga, indikator teknikal, fundamental, dan berita{' '}
                    <span className="font-medium text-text">{stock ? stock.ticker : 'saham'}</span> yang tersedia di ZainSaham.
                  </div>
                  <Button
                    variant="secondary"
                    className="w-full transition-transform duration-150 active:scale-[0.98]"
                    icon={Plus}
                    onClick={newConversation}
                    disabled={!stock}
                  >
                    Percakapan baru
                  </Button>
                </div>
              )}
            </div>
          )}
        </Card>

        <div className="min-w-0">{right}</div>
      </div>
    </div>
  );
}