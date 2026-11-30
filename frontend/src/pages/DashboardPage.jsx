import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  Bookmark,
  Newspaper,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Change,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
  SkeletonText,
  Tabs,
} from '../components/ui';
import Sparkline from '../components/Sparkline';
import StockLogo from '../components/StockLogo';
import NewsModal from '../components/NewsModal';
import useAsync from '../hooks/useAsync';
import { getDashboard } from '../api/dashboard';
import { analysisTypeLabel } from '../api/ai';
import { date, dateTime, idr, number, pct, signed, toneOf } from '../lib/format';

const toneText = { up: 'text-up', down: 'text-down', neutral: 'text-text' };
const tonePill = {
  up: 'bg-up/12 text-up',
  down: 'bg-down/12 text-down',
  neutral: 'bg-surface-2 text-text-muted',
};

const MOVER_TABS = [
  { value: 'all', label: 'Semua' },
  { value: 'gainers', label: 'Top Gainers' },
  { value: 'losers', label: 'Top Losers' },
];

function formatCompact(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '–';
  const abs = Math.abs(num);
  if (abs >= 1e12) return `${number(num / 1e12, 1)} T`;
  if (abs >= 1e9) return `${number(num / 1e9, 1)} M`;
  if (abs >= 1e6) return `${number(num / 1e6, 1)} Jt`;
  if (abs >= 1e3) return `${number(num / 1e3, 1)} Rb`;
  return number(num, 0);
}

function useCountUp(target, duration = 550) {
  const [value, setValue] = useState(target ?? 0);

  useEffect(() => {
    if (target == null || Number.isNaN(Number(target))) return;
    const end = Number(target);

    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(end);
      return;
    }

    const start = end * 0.94;
    const startTime = performance.now();
    let rafId;

    const tick = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(start + (end - start) * eased);
      if (progress < 1) rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [target, duration]);

  return value;
}

function getIdxMarketStatus() {
  const now = new Date();
  const jakarta = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
  const day = jakarta.getDay();
  const mins = jakarta.getHours() * 60 + jakarta.getMinutes();

  if (day === 0 || day === 6) return { open: false, label: 'Bursa Tutup', dot: 'bg-text-muted' };

  const isFriday = day === 5;
  const s1Start = 9 * 60;
  const s1End = isFriday ? 11 * 60 + 30 : 12 * 60;
  const s2Start = isFriday ? 14 * 60 : 13 * 60 + 30;
  const s2End = 16 * 60;

  if (mins >= s1Start && mins < s1End) return { open: true, label: 'Pasar Aktif · Sesi I', dot: 'bg-up' };
  if (mins >= s1End && mins < s2Start) return { open: false, label: 'Istirahat Sesi', dot: 'bg-warn' };
  if (mins >= s2Start && mins < s2End) return { open: true, label: 'Pasar Aktif · Sesi II', dot: 'bg-up' };

  return { open: false, label: 'Bursa Tutup', dot: 'bg-text-muted' };
}

function MarketTicker({ dashboard }) {
  const items = useMemo(() => {
    const data = dashboard.data;
    if (!data) return [];

    const raw = [
      data.index,
      ...(data.gainers || []),
      ...(data.losers || []),
      ...(data.watchlist || []),
    ];

    const seen = new Set();
    const list = [];
    for (const entry of raw) {
      const ticker = entry?.stock?.ticker;
      if (!ticker || seen.has(ticker) || entry?.summary?.close == null) continue;
      seen.add(ticker);
      list.push({
        ticker,
        close: entry.summary.close,
        changePct: entry.summary.change_pct,
        isIndex: ticker === data.index?.stock?.ticker,
      });
    }
    return list;
  }, [dashboard.data]);

  const track = useMemo(() => {
    if (items.length === 0) return [];
    const copies = Math.max(1, Math.ceil(8 / items.length));
    return Array.from({ length: copies }, () => items).flat();
  }, [items]);

  if (dashboard.loading) {
    return <Skeleton className="mb-5 h-11 w-full rounded-cards" />;
  }
  if (track.length === 0) return null;

  const durationSec = Math.max(24, track.length * 3.5);

  return (
    <div
      className="animate-fade-up group relative mb-5 overflow-hidden rounded-cards bg-surface py-2 shadow-subtle"
      aria-label="Pita pergerakan pasar"
    >
      <div className="mask-fade-x overflow-hidden">
        <div
          className="flex w-max animate-marquee group-hover:[animation-play-state:paused]"
          style={{ animationDuration: `${durationSec}s` }}
        >
          {[0, 1].map((dup) => (
            <div key={dup} className="flex shrink-0 items-center gap-2 pr-2" aria-hidden={dup === 1}>
              {track.map((item, idx) => {
                const tone = toneOf(item.changePct);
                return (
                  <Link
                    key={`${dup}-${item.ticker}-${idx}`}
                    to={`/stocks/${item.ticker}`}
                    tabIndex={dup === 1 ? -1 : 0}
                    className="inline-flex h-7 items-center gap-2 rounded-badges border border-border bg-bg px-3 text-xs transition-all duration-150 hover:border-border-strong hover:bg-surface-2 active:scale-95"
                  >
                    <span className="num font-semibold text-text">{item.ticker}</span>
                    <span className="num text-text-muted">
                      {item.isIndex ? number(item.close, 2) : idr(item.close)}
                    </span>
                    <span className={`num font-medium ${toneText[tone]}`}>{pct(item.changePct)}</span>
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function IndexCard({ dashboard }) {
  const index = dashboard.data?.index;
  const summary = index?.summary;
  const animatedClose = useCountUp(summary?.close);
  const marketStatus = useMemo(() => getIdxMarketStatus(), []);

  const miniMetrics = useMemo(() => {
    if (!summary) return [];
    const spark = Array.isArray(summary.sparkline) ? summary.sparkline.filter(Number.isFinite) : [];
    const high = summary.high ?? (spark.length ? Math.max(...spark) : null);
    const low = summary.low ?? (spark.length ? Math.min(...spark) : null);
    const prevClose =
      summary.prev_close ??
      (summary.close != null && summary.change_value != null ? Number(summary.close) - Number(summary.change_value) : null);

    const list = [];
    if (summary.volume != null && Number(summary.volume) > 0) {
      list.push({ icon: BarChart2, label: 'Volume', value: formatCompact(summary.volume) });
    } else if (prevClose != null) {
      list.push({ icon: Activity, label: 'Penutupan Prev', value: number(prevClose, 2) });
    }
    if (high != null) list.push({ icon: TrendingUp, label: 'Tertinggi', value: number(high, 2), tone: 'text-up' });
    if (low != null) list.push({ icon: TrendingDown, label: 'Terendah', value: number(low, 2), tone: 'text-down' });
    return list;
  }, [summary]);

  if (dashboard.loading) return <Skeleton className="col-span-full mb-5 min-h-52 w-full rounded-cards" />;
  if (!index?.stock) return null;

  const { stock } = index;
  const tone = toneOf(summary?.change_pct);

  return (
    <Link
      to={`/stocks/${stock.ticker}`}
      style={{ animationDelay: '50ms' }}
      className="animate-fade-up group relative col-span-full mb-5 grid min-h-52 w-full grid-cols-1 items-center gap-6 overflow-hidden rounded-cards bg-surface p-6 shadow-subtle transition-all duration-200 hover:bg-surface-2/40 sm:p-7 lg:grid-cols-[minmax(280px,1.15fr)_minmax(260px,1.55fr)_minmax(210px,0.9fr)] lg:gap-8 lg:px-8"
    >
      {/* Left Zone: Identity + Compact Real Metrics */}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex h-5 items-center rounded-badges border border-iris/25 bg-iris/10 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-iris">
            Indeks Utama
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-badges border border-border bg-bg px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              {marketStatus.open && (
                <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${marketStatus.dot}`} />
              )}
              <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${marketStatus.dot}`} />
            </span>
            <span>{marketStatus.label}</span>
          </span>
        </div>

        <div className="mt-3.5 flex items-center gap-3.5">
          <span className="transition-transform duration-200 group-hover:scale-105">
            <StockLogo ticker={stock.ticker} size="lg" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="num text-heading font-semibold tracking-tight text-text sm:text-heading-lg">{stock.ticker}</p>
              <ArrowUpRight
                className="h-4 w-4 text-text-muted opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text group-hover:opacity-100"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <p className="mt-0.5 truncate text-xs text-text-muted sm:text-sm">{stock.company_name}</p>
          </div>
        </div>

        {miniMetrics.length > 0 && (
          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-3.5">
            {miniMetrics.map((m) => {
              const Icon = m.icon;
              return (
                <div key={m.label} className="min-w-0">
                  <p className="flex items-center gap-1 text-[11px] text-text-muted">
                    <Icon className={`h-3 w-3 shrink-0 ${m.tone || 'text-text-muted'}`} strokeWidth={1.75} aria-hidden="true" />
                    <span className="truncate">{m.label}</span>
                  </p>
                  <p className="num mt-1 truncate text-xs font-semibold text-text sm:text-sm">{m.value}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Center Zone: Clean Area Sparkline */}
      <div className="flex w-full items-center justify-center py-1 transition-transform duration-300 group-hover:scale-[1.01]">
        <Sparkline
          values={summary?.sparkline || []}
          width={640}
          height={112}
          strokeWidth={2}
          showArea
          className="h-24 w-full sm:h-28"
        />
      </div>

      {/* Right Zone: Main Index Figure & Pill */}
      <div className="flex flex-col items-start lg:items-end lg:text-right">
        <p className="num text-heading-lg font-semibold tracking-tight text-text sm:text-display-sm">
          {number(animatedClose, 2)}
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <span
            className={`num inline-flex items-center gap-1 rounded-badges px-3 py-1 text-xs font-semibold sm:text-sm ${tonePill[tone]}`}
          >
            {tone === 'up' && <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />}
            {tone === 'down' && <ArrowDownRight className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />}
            <span>
              {signed(summary?.change_value, 2)} ({pct(summary?.change_pct)})
            </span>
          </span>
        </div>
        {summary?.date && (
          <p className="num mt-2 text-[11px] text-text-muted">Penutupan · {date(summary.date)}</p>
        )}
      </div>
    </Link>
  );
}

function StatCard({
  label,
  icon: Icon,
  iconTone = 'text-text-muted bg-bg border-border',
  progress,
  progressTone,
  delay = 0,
  children,
  loading,
}) {
  return (
    <div
      style={{ animationDelay: `${delay}ms` }}
      className="animate-fade-up flex flex-col justify-between rounded-cards bg-surface p-5 shadow-subtle transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface-2/40"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium text-text-muted">{label}</p>
        {Icon && (
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${iconTone}`}
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
        )}
      </div>

      <div className="num mt-3.5 text-heading font-semibold text-text">
        {loading ? <Skeleton className="h-8 w-24" /> : children}
      </div>

      {!loading && typeof progress === 'number' && (
        <div className="mt-3 h-1 w-full overflow-hidden rounded-badges bg-surface-2">
          <div
            className={`h-full rounded-badges transition-all duration-500 ease-out ${progressTone}`}
            style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
          />
        </div>
      )}
    </div>
  );
}

function ListSkeleton({ rows = 5, height = 'h-14' }) {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={height} />
      ))}
    </div>
  );
}

function WatchlistCard({ dashboard }) {
  const navigate = useNavigate();

  if (dashboard.loading) return <ListSkeleton rows={5} height="h-14" />;
  if (dashboard.error) return <div className="p-5"><ErrorState error={dashboard.error} onRetry={dashboard.reload} /></div>;

  const items = dashboard.data.watchlist;
  if (items.length === 0) {
    return (
      <div className="p-5">
        <EmptyState
          message="Watchlist masih kosong."
          action={
            <Button as={Link} to="/stocks" size="sm" variant="primary">
              Cari saham
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div>
      {/* Table column header matching dashboard reference */}
      <div className="grid grid-cols-[minmax(0,1.4fr)_auto_auto] items-center gap-3 border-b border-border bg-bg/50 px-5 py-2.5 text-[11px] font-medium text-text-muted sm:grid-cols-[minmax(0,1.5fr)_minmax(76px,auto)_minmax(84px,auto)_84px] sm:px-6">
        <span>Saham</span>
        <span className="text-right">Harga</span>
        <span className="text-right">Perubahan</span>
        <span className="hidden text-right sm:block">Trend</span>
      </div>

      <ul className="divide-y divide-border">
        {items.slice(0, 6).map((item) => {
          const ticker = item.stock?.ticker || `#${item.stock_id}`;
          const spark = item.summary?.sparkline || [];

          return (
            <li key={item.watchlist_id}>
              <button
                type="button"
                onClick={() => item.stock && navigate(`/stocks/${item.stock.ticker}`)}
                className="group grid w-full grid-cols-[minmax(0,1.4fr)_auto_auto] items-center gap-3 px-5 py-3 text-left transition-colors duration-150 hover:bg-surface-2/70 active:bg-surface-2 sm:grid-cols-[minmax(0,1.5fr)_minmax(76px,auto)_minmax(84px,auto)_84px] sm:px-6"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="shrink-0 transition-transform duration-150 group-hover:scale-105">
                    <StockLogo ticker={ticker} size="sm" />
                  </span>
                  <div className="min-w-0">
                    <p className="num text-sm font-semibold text-text transition-transform duration-150 group-hover:translate-x-0.5">
                      {ticker}
                    </p>
                    <p className="truncate text-[11px] text-text-muted">{item.stock?.company_name}</p>
                  </div>
                </div>

                <div className="text-right">
                  <p className="num text-xs font-semibold text-text sm:text-sm">
                    {item.summary ? idr(item.summary.close) : '–'}
                  </p>
                </div>

                <div className="flex justify-end">
                  {item.summary ? (
                    <Change pctValue={item.summary.change_pct} pill />
                  ) : (
                    <span className="text-xs text-text-muted">–</span>
                  )}
                </div>

                <div className="hidden justify-end sm:flex">
                  {spark.length >= 2 ? (
                    <Sparkline values={spark} width={84} height={28} strokeWidth={1.6} showArea />
                  ) : (
                    <span className="num text-xs text-text-muted">–</span>
                  )}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function NewsThumbnail({ item }) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = item.image_url || item.thumbnail || item.image;

  if (src && !imgFailed) {
    return (
      <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-bg sm:h-[68px] sm:w-28">
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div
      className="flex h-16 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-bg/90 text-text-muted transition-colors duration-150 group-hover:border-border-strong sm:h-[68px] sm:w-24"
      aria-hidden="true"
    >
      {item.ticker ? (
        <>
          <StockLogo ticker={item.ticker} size="sm" />
          <span className="num text-[10px] font-semibold tracking-tight text-text-muted">{item.ticker}</span>
        </>
      ) : (
        <Newspaper className="h-5 w-5 text-text-muted/70" strokeWidth={1.6} />
      )}
    </div>
  );
}

function NewsCard({ dashboard }) {
  const [selected, setSelected] = useState(null);

  let body;
  if (dashboard.loading) {
    body = (
      <div className="space-y-4 p-5 sm:p-6">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonText key={i} lines={2} />
        ))}
      </div>
    );
  } else if (dashboard.error) {
    body = <div className="p-5"><ErrorState error={dashboard.error} onRetry={dashboard.reload} /></div>;
  } else if (dashboard.data.watchlist.length === 0) {
    body = <div className="p-5"><EmptyState message="Tambahkan saham ke watchlist untuk melihat beritanya." /></div>;
  } else if (dashboard.data.news.length === 0) {
    body = <div className="p-5"><EmptyState message="Belum ada berita untuk saham di watchlist." /></div>;
  } else {
    body = (
      <ul className="divide-y divide-border">
        {dashboard.data.news.slice(0, 5).map((item) => {
          const badgeLabel = item.category || item.stock?.sector;
          return (
            <li key={item.news_id}>
              <button
                type="button"
                onClick={() => setSelected(item)}
                className="group flex w-full items-start justify-between gap-3.5 px-5 py-3.5 text-left transition-colors duration-150 hover:bg-surface-2/70 active:bg-surface-2 sm:px-6"
              >
                <NewsThumbnail item={item} />

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2.5">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-text transition-colors duration-150 group-hover:text-iris">
                      {item.title}
                    </p>
                    {badgeLabel && (
                      <span className="mt-0.5 shrink-0 rounded-badges border border-iris/25 bg-iris/10 px-2 py-0.5 text-[10px] font-medium text-iris">
                        {badgeLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-text-muted">
                    {item.ticker && (
                      <span className="num inline-flex items-center gap-1 font-semibold text-text">
                        <StockLogo ticker={item.ticker} size="sm" />
                        {item.ticker}
                      </span>
                    )}
                    {item.source && (
                      <>
                        {item.ticker && <span aria-hidden="true">·</span>}
                        <span className="truncate">{item.source}</span>
                      </>
                    )}
                    {item.published_at && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="num">{dateTime(item.published_at)}</span>
                      </>
                    )}
                  </div>
                </div>

                <ArrowUpRight
                  className="mt-0.5 h-4 w-4 shrink-0 text-text-muted opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text group-hover:opacity-100"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Card title="Berita terkini" padded={false} className="overflow-hidden">
      <NewsModal news={selected} onClose={() => setSelected(null)} />
      {body}
    </Card>
  );
}

function MoverRow({ item, rank }) {
  const spark = item.summary?.sparkline || [];
  const vol = item.summary?.volume;

  return (
    <li>
      <Link
        to={`/stocks/${item.stock.ticker}`}
        className="group flex items-center gap-3.5 rounded-lg px-3 py-3 transition-colors duration-150 hover:bg-surface-2/80 active:scale-[0.995]"
      >
        <span className="num w-6 shrink-0 text-sm font-medium text-text-muted">{rank}.</span>

        <span className="shrink-0 transition-transform duration-150 group-hover:scale-105">
          <StockLogo ticker={item.stock.ticker} size="md" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="num text-sm font-semibold text-text transition-transform duration-150 group-hover:translate-x-0.5">
            {item.stock.ticker}
          </p>
          <p className="mt-0.5 truncate text-xs text-text-muted">{item.stock.company_name}</p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="num text-sm font-semibold text-text">{idr(item.summary?.close)}</span>
          <Change pctValue={item.summary?.change_pct} pill />
        </div>

        <div className="hidden w-24 shrink-0 flex-col items-end justify-center sm:flex">
          {spark.length >= 2 ? (
            <Sparkline values={spark} width={96} height={32} strokeWidth={1.75} showArea />
          ) : (
            <>
              <span className="text-[10px] text-text-muted">Volume</span>
              <span className="num text-xs font-medium text-text">{formatCompact(vol)}</span>
            </>
          )}
        </div>
      </Link>
    </li>
  );
}

function MoversCard({ dashboard }) {
  const [tab, setTab] = useState('all');
  const [tabAnim, setTabAnim] = useState('');
  const prevTabRef = useRef('all');

  const handleTabChange = (nextTab) => {
    const prevIdx = MOVER_TABS.findIndex((t) => t.value === prevTabRef.current);
    const nextIdx = MOVER_TABS.findIndex((t) => t.value === nextTab);
    if (prevIdx !== nextIdx) {
      setTabAnim(nextIdx > prevIdx ? 'animate-tab-from-right' : 'animate-tab-from-left');
    }
    prevTabRef.current = nextTab;
    setTab(nextTab);
  };

  const gainers = dashboard.data?.gainers || [];
  const losers = dashboard.data?.losers || [];

  let content;
  if (dashboard.loading) {
    content = (
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-14" />
          ))}
        </div>
      </div>
    );
  } else if (dashboard.error) {
    content = <div className="p-5"><ErrorState error={dashboard.error} onRetry={dashboard.reload} /></div>;
  } else if (tab === 'all') {
    const leftList = gainers.slice(0, 5);
    const rightList = losers.slice(0, 5);
    content = (
      <div key="tab-all" className={`grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0 ${tabAnim}`}>
        <div className="p-3 sm:p-4">
          <div className="mb-1 flex items-center justify-between px-3 py-1">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-up">
              <TrendingUp className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Naik terbanyak
            </h3>
            <span className="num text-[11px] text-text-muted">{leftList.length} emiten</span>
          </div>
          {leftList.length === 0 ? (
            <p className="px-3 py-6 text-sm text-text-muted">Tidak ada data gainers.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {leftList.map((m, idx) => (
                <MoverRow key={m.stock.stock_id} item={m} rank={idx + 1} />
              ))}
            </ul>
          )}
        </div>

        <div className="p-3 sm:p-4">
          <div className="mb-1 flex items-center justify-between px-3 py-1">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-down">
              <TrendingDown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Turun terbanyak
            </h3>
            <span className="num text-[11px] text-text-muted">{rightList.length} emiten</span>
          </div>
          {rightList.length === 0 ? (
            <p className="px-3 py-6 text-sm text-text-muted">Tidak ada data losers.</p>
          ) : (
            <ul className="divide-y divide-border/60">
              {rightList.map((m, idx) => (
                <MoverRow key={m.stock.stock_id} item={m} rank={idx + 1} />
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  } else {
    const list = (tab === 'gainers' ? gainers : losers).slice(0, 10);
    const splitAt = Math.ceil(list.length / 2);
    const leftList = list.slice(0, splitAt);
    const rightList = list.slice(splitAt);

    content =
      list.length === 0 ? (
        <div className="p-6">
          <EmptyState message="Tidak ada data pergerakan saham." />
        </div>
      ) : (
        <div key={`tab-${tab}`} className={`grid grid-cols-1 divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0 ${tabAnim}`}>
          <ul className="divide-y divide-border/60 p-3 sm:p-4">
            {leftList.map((m, idx) => (
              <MoverRow key={m.stock.stock_id} item={m} rank={idx + 1} />
            ))}
          </ul>
          {rightList.length > 0 && (
            <ul className="divide-y divide-border/60 p-3 sm:p-4">
              {rightList.map((m, idx) => (
                <MoverRow key={m.stock.stock_id} item={m} rank={splitAt + idx + 1} />
              ))}
            </ul>
          )}
        </div>
      );
  }

  return (
    <Card
      title="Top Gainers & Losers"
      description="Perubahan harga dari dua hari bursa terakhir"
      padded={false}
      className="overflow-hidden"
      action={
        <Tabs
          variant="segmented"
          size="sm"
          label="Filter pergerakan saham"
          items={MOVER_TABS}
          value={tab}
          onChange={handleTabChange}
        />
      }
    >
      {content}
    </Card>
  );
}

function LatestAnalysisCard({ dashboard }) {
  let body;
  if (dashboard.loading) {
    body = (
      <div className="grid gap-4 p-5 sm:p-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
    );
  } else if (dashboard.error) {
    body = <div className="p-5"><ErrorState error={dashboard.error} onRetry={dashboard.reload} /></div>;
  } else if (dashboard.data.watchlist.length === 0) {
    body = <div className="p-5"><EmptyState message="Analisis untuk saham di watchlist akan tampil di sini." /></div>;
  } else if (dashboard.data.analyses.length === 0) {
    body = (
      <div className="p-5">
        <EmptyState
          message="Belum ada analisis untuk saham di watchlist."
          action={
            <Button as={Link} to="/ai-analysis" size="sm" variant="primary">
              Jalankan analisis
            </Button>
          }
        />
      </div>
    );
  } else {
    body = (
      <div className="grid grid-cols-1 divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0 lg:grid-cols-3">
        {dashboard.data.analyses.slice(0, 3).map((a) => (
          <Link
            key={a.ai_analysis_id}
            to={`/analysis-history?session=${a.session_id}&id=${a.ai_analysis_id}`}
            className="group flex flex-col justify-between p-5 transition-colors duration-150 hover:bg-surface-2/70 sm:p-6"
          >
            <div>
              <div className="flex items-center gap-2">
                <StockLogo ticker={a.stock?.ticker} size="sm" />
                <span className="num text-sm font-semibold text-text">{a.stock?.ticker}</span>
                <Badge tone="iris">{analysisTypeLabel(a.session?.analysis_type)}</Badge>
                <ArrowUpRight
                  className="ml-auto h-3.5 w-3.5 text-text-muted opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-text group-hover:opacity-100"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-text-muted sm:text-sm">{a.result}</p>
            </div>
            <p className="num mt-3 text-[11px] text-text-muted">{dateTime(a.created_at)}</p>
          </Link>
        ))}
      </div>
    );
  }

  return (
    <Card
      title="Analisis AI terakhir"
      description="Ringkasan analisis terbaru dari saham di watchlist"
      padded={false}
      className="overflow-hidden"
      action={
        <Button as={Link} to="/ai-analysis" size="sm" variant="ghost" className="group">
          <span>Analisis baru</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Button>
      }
    >
      {body}
    </Card>
  );
}

export default function DashboardPage() {
  const dashboard = useAsync(() => getDashboard(), []);
  const data = dashboard.data;
  const stats = data?.stats;
  const totalCount = stats?.count || 0;
  const hasWatchlist = Boolean(totalCount);
  const upCount = stats?.up || 0;
  const downCount = stats?.down || 0;
  const avgTone = toneOf(stats?.avgChangePct);

  const upRatio = hasWatchlist ? (upCount / totalCount) * 100 : undefined;
  const downRatio = hasWatchlist ? (downCount / totalCount) * 100 : undefined;

  return (
    <div className="w-full">
      <PageHeader
        title="Dashboard"
        description={data?.lastPriceDate ? `Data harga terakhir ${date(data.lastPriceDate)}` : 'Ringkasan watchlist Anda'}
      />

      {/* Row 0: Live Running Market Ticker */}
      <MarketTicker dashboard={dashboard} />

      {/* Row 1: Full-Width IHSG Hero Card */}
      <IndexCard dashboard={dashboard} />

      {/* Row 2: 4 Equal-Width KPI Metric Cards */}
      <div className="grid w-full grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Saham di watchlist" icon={Bookmark} delay={100} loading={dashboard.loading}>
          {stats?.count ?? '–'}
        </StatCard>

        <StatCard
          label="Rata-rata perubahan hari ini"
          icon={Activity}
          delay={140}
          iconTone={
            avgTone === 'up'
              ? 'text-up bg-up/10 border-up/25'
              : avgTone === 'down'
                ? 'text-down bg-down/10 border-down/25'
                : 'text-text-muted bg-bg border-border'
          }
          loading={dashboard.loading}
        >
          <span className={toneText[avgTone]}>{pct(stats?.avgChangePct)}</span>
        </StatCard>

        <StatCard
          label="Saham naik"
          icon={TrendingUp}
          delay={180}
          iconTone="text-up bg-up/10 border-up/25"
          progress={upRatio}
          progressTone="bg-up"
          loading={dashboard.loading}
        >
          <span className={upCount > 0 ? 'text-up' : ''}>{hasWatchlist ? upCount : '–'}</span>
        </StatCard>

        <StatCard
          label="Saham turun"
          icon={TrendingDown}
          delay={220}
          iconTone="text-down bg-down/10 border-down/25"
          progress={downRatio}
          progressTone="bg-down"
          loading={dashboard.loading}
        >
          <span className={downCount > 0 ? 'text-down' : ''}>{hasWatchlist ? downCount : '–'}</span>
        </StatCard>
      </div>

      {/* Row 3: Watchlist & Berita Terkini */}
      <div
        style={{ animationDelay: '260ms' }}
        className="animate-fade-up mt-6 grid w-full grid-cols-1 gap-6 lg:grid-cols-2"
      >
        <Card
          title="Watchlist"
          padded={false}
          className="overflow-hidden"
          action={
            <Button as={Link} to="/watchlist" size="sm" variant="ghost" className="group">
              <span>Lihat semua</span>
              <ArrowRight
                className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Button>
          }
        >
          <WatchlistCard dashboard={dashboard} />
        </Card>

        <NewsCard dashboard={dashboard} />
      </div>

      {/* Row 4: Full-Width Top Gainers & Losers (2-column numbered with sparklines) */}
      <div style={{ animationDelay: '300ms' }} className="animate-fade-up mt-6">
        <MoversCard dashboard={dashboard} />
      </div>

      {/* Row 5: Full-Width Latest AI Analyses */}
      <div style={{ animationDelay: '340ms' }} className="animate-fade-up mt-6">
        <LatestAnalysisCard dashboard={dashboard} />
      </div>
    </div>
  );
}