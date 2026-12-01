import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ExternalLink, MessageSquareText } from 'lucide-react';
import { Badge, Button, Card, EmptyState, ErrorState, Skeleton, SkeletonText, Tabs } from '../components/ui';
import StockChart from '../components/StockChart';
import StockLogo from '../components/StockLogo';
import TechnicalChart from '../components/TechnicalChart';
import FundamentalChart from '../components/FundamentalChart';
import NewsModal from '../components/NewsModal';
import NewsThumbnail from '../components/NewsThumbnail';
import NotFound from '../components/NotFound';
import WatchlistButton from '../components/WatchlistButton';
import useAsync from '../hooks/useAsync';
import useLiveQuote from '../hooks/useLiveQuote';
import { getByTicker, loadStocks } from '../lib/stocksStore';
import { getFundamentals, getIndicators, getNews, getPrices } from '../api/stocks';
import { classifyPeriods, describeIndicators, summarizePrices } from '../lib/market';
import { compact, date, dateTime, idr, number, pct, signed, toneOf } from '../lib/format';

const TABS = [
  { value: 'grafik', label: 'Grafik' },
  { value: 'teknikal', label: 'Teknikal' },
  { value: 'fundamental', label: 'Fundamental' },
  { value: 'berita', label: 'Berita' },
];

const INDEX_TABS = TABS.slice(0, 2);

const isIndex = (stock) => stock?.kind === 'index';

const toneText = { up: 'text-up', down: 'text-down', neutral: 'text-text-muted' };

function mergePrice(list, price) {
  if (!Array.isArray(list) || !price?.price_date || price.close_price === null) return list;
  const last = list[list.length - 1];
  if (last && last.price_date > price.price_date) return list;
  if (last?.price_date === price.price_date) {
    const same = ['open_price', 'high_price', 'low_price', 'close_price', 'volume'].every((key) => last[key] === price[key]);
    return same ? list : [...list.slice(0, -1), price];
  }
  return [...list, price];
}

function HeaderSkeleton() {
  return (
    <div className="mb-6 space-y-3">
      <Skeleton className="h-6 w-40" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-9 w-48" />
    </div>
  );
}

function PriceHeader({ stock, prices, live }) {
  const summary = prices.data ? summarizePrices(prices.data) : null;
  const tone = toneOf(summary?.change_pct);
  const index = isIndex(stock);
  const formatPrice = index ? (value) => number(value, 2) : idr;

  return (
    <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-3.5">
          <StockLogo ticker={stock.ticker} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="num text-subheading font-medium text-text">{stock.ticker}</h1>
              {stock.sector && <Badge>{stock.sector}</Badge>}
              {stock.exchange && <span className="text-xs text-text-muted">{stock.exchange}</span>}
            </div>
            <p className="mt-0.5 truncate text-sm text-text-muted">{stock.company_name}</p>
          </div>
        </div>

        <div className="mt-3">
          {prices.loading && <Skeleton className="h-11 w-56" />}
          {prices.error && <ErrorState compact error={prices.error} onRetry={prices.reload} />}
          {summary && (
            <>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="num text-heading font-normal text-text sm:text-heading-lg">{formatPrice(summary.close)}</span>
                <span className={`num text-sm font-medium ${toneText[tone]}`}>
                  {signed(summary.change_value, index ? 2 : 0)} ({pct(summary.change_pct)})
                </span>
              </div>
              <dl className="num mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                {[
                  ['O', formatPrice(summary.open)],
                  ['H', formatPrice(summary.high)],
                  ['L', formatPrice(summary.low)],
                  ['Vol', compact(summary.volume)],
                ].map(([label, value]) => (
                  <div key={label} className="flex gap-1">
                    <dt>{label}</dt>
                    <dd className="text-text">{value}</dd>
                  </div>
                ))}
                <div>
                  <dt className="sr-only">Tanggal data</dt>
                  <dd>Data per {date(summary.date)}</dd>
                </div>
                {live.updatedAt && (
                  <div className="flex items-center gap-1.5" aria-live="polite">
                    <dt className="sr-only">Status pasar</dt>
                    <dd className="flex items-center gap-1.5">
                      {live.isOpen ? (
                        <>
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-up" aria-hidden="true" />
                          <span className="text-up">Live</span>
                        </>
                      ) : (
                        <span>Pasar tutup</span>
                      )}
                      <span>· {dateTime(live.updatedAt)}</span>
                    </dd>
                  </div>
                )}
              </dl>
            </>
          )}
          {prices.data && !summary && <p className="text-sm text-text-muted">Data harga belum tersedia.</p>}
        </div>
      </div>

      {!index && (
        <div className="flex flex-wrap gap-2">
          <WatchlistButton stock={stock} />
          <Button as={Link} to={`/ai-analysis?ticker=${stock.ticker}`} variant="primary" icon={MessageSquareText}>
            Analisis AI
          </Button>
        </div>
      )}
    </div>
  );
}

function ChartTab({ stock, prices }) {
  if (prices.loading) return <Skeleton className="h-100 rounded-cards" />;
  if (prices.error) return <Card><ErrorState error={prices.error} onRetry={prices.reload} /></Card>;
  if (!prices.data?.length) return <Card><EmptyState message="Data harga belum tersedia untuk saham ini." /></Card>;

  return (
    <StockChart
      key={stock.stock_id}
      stockId={stock.stock_id}
      ticker={stock.ticker}
      prices={prices.data}
      index={isIndex(stock)}
    />
  );
}

function TechnicalTab({ stock, prices }) {
  const indicators = useAsync((opts) => getIndicators(stock.stock_id, opts), [stock.stock_id]);
  const description = useMemo(() => {
    const list = indicators.data || [];
    const lastClose = prices.data?.length ? prices.data[prices.data.length - 1].close_price : null;
    return describeIndicators(list[list.length - 1], lastClose);
  }, [indicators.data, prices.data]);

  if (indicators.loading || prices.loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-22 rounded-cards" />
          ))}
        </div>
        <Skeleton className="h-57.5 rounded-cards" />
      </div>
    );
  }
  if (indicators.error) return <Card><ErrorState error={indicators.error} onRetry={indicators.reload} /></Card>;
  if (prices.error) return <Card><ErrorState error={prices.error} onRetry={prices.reload} /></Card>;
  if (!indicators.data?.length || !prices.data?.length) return <Card><EmptyState message="Data indikator teknikal belum tersedia untuk saham ini." /></Card>;

  return (
    <TechnicalChart
      key={stock.stock_id}
      prices={prices.data}
      description={description}
      index={isIndex(stock)}
    />
  );
}

function FundamentalTab({ stockId }) {
  const fundamentals = useAsync((opts) => getFundamentals(stockId, opts), [stockId]);
  const [periodType, setPeriodType] = useState('quarterly');
  const periods = useMemo(() => classifyPeriods(fundamentals.data || []), [fundamentals.data]);

  if (fundamentals.loading) return <Skeleton className="h-105 rounded-cards" />;
  if (fundamentals.error) return <Card><ErrorState error={fundamentals.error} onRetry={fundamentals.reload} /></Card>;
  if (!fundamentals.data?.length) return <Card><EmptyState message="Data fundamental belum tersedia untuk saham ini." /></Card>;

  if (periods.canToggle) {
    return (
      <FundamentalChart
        fundamentals={periodType === 'annual' ? periods.annual : periods.quarterly}
        periodType={periodType}
        onTypeChange={setPeriodType}
      />
    );
  }
  return <FundamentalChart fundamentals={fundamentals.data} />;
}

function NewsTab({ stock }) {
  const news = useAsync((opts) => getNews(stock.stock_id, opts), [stock.stock_id]);
  const [selected, setSelected] = useState(null);

  if (news.loading) {
    return (
      <Card>
        <div className="space-y-5">
          {[0, 1, 2].map((i) => (
            <SkeletonText key={i} lines={2} />
          ))}
        </div>
      </Card>
    );
  }
  if (news.error) return <Card><ErrorState error={news.error} onRetry={news.reload} /></Card>;
  if (!news.data?.length) return <Card><EmptyState message={`Belum ada berita untuk ${stock.ticker}.`} /></Card>;

  return (
    <Card padded={false}>
      <NewsModal news={selected} onClose={() => setSelected(null)} />
      <ul>
        {news.data.map((item) => (
          <li key={item.news_id} className="border-b border-border last:border-b-0">
            <button
              type="button"
              onClick={() => setSelected({ ...item, ticker: stock.ticker })}
              className="group flex w-full items-start gap-3.5 px-4 py-3 text-left transition-colors duration-150 hover:bg-surface-2 sm:px-5"
            >
              <NewsThumbnail imageUrl={item.image_url} ticker={stock.ticker} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-text">{item.title}</p>
                <p className="mt-1 line-clamp-2 text-sm text-text-muted">{item.content}</p>
                <p className="mt-1.5 flex items-center gap-1 text-xs text-text-muted">
                  {[item.source, dateTime(item.published_at)].filter(Boolean).join(' · ')}
                  {item.source_url && <ExternalLink className="h-3 w-3" aria-hidden="true" />}
                </p>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export default function StockDetailPage() {
  const { ticker } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const stockState = useAsync(
    async (opts) => {
      if (opts?.force) await loadStocks({ force: true });
      return getByTicker(ticker);
    },
    [ticker],
  );
  const stock = stockState.data;
  const tabs = isIndex(stock) ? INDEX_TABS : TABS;
  const tab = tabs.some((t) => t.value === searchParams.get('tab')) ? searchParams.get('tab') : 'grafik';
  const prices = useAsync((opts) => getPrices(stock.stock_id, opts), [stock?.stock_id], { enabled: Boolean(stock) });
  const { setData: setPrices } = prices;
  const live = useLiveQuote(prices.data ? stock?.stock_id : null, (price) => {
    const last = prices.data?.[prices.data.length - 1];
    if (last && price.price_date > last.price_date) {
      getPrices(stock.stock_id, { force: true }).then(
        (fresh) => setPrices(mergePrice(fresh, price)),
        () => setPrices((prev) => mergePrice(prev, price)),
      );
      return;
    }
    setPrices((prev) => mergePrice(prev, price));
  });

const [slideDir, setSlideDir] = useState(null);

  const setTab = (value) => {
    const fromIdx = tabs.findIndex((t) => t.value === tab);
    const toIdx = tabs.findIndex((t) => t.value === value);
    if (fromIdx !== -1 && toIdx !== -1 && fromIdx !== toIdx) {
      setSlideDir(toIdx > fromIdx ? 'right' : 'left');
    }

    const next = new URLSearchParams(searchParams);
    if (value === 'grafik') next.delete('tab');
    else next.set('tab', value);
    setSearchParams(next, { replace: true });
  };

  

  const backLink = (
    <Link to="/stocks" className="mb-4 inline-flex items-center gap-1 text-sm text-text-muted transition-colors duration-150 hover:text-text">
      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
      Daftar saham
    </Link>
  );

  if (stockState.loading) {
    return (
      <>
        {backLink}
        <HeaderSkeleton />
        <Skeleton className="h-100 rounded-cards" />
      </>
    );
  }

  if (stockState.error) {
    return (
      <>
        {backLink}
        <Card>
          <ErrorState error={stockState.error} onRetry={stockState.reload} />
        </Card>
      </>
    );
  }

  if (!stock) {
    return (
      <NotFound
        title={`Saham ${String(ticker).toUpperCase()} tidak ditemukan`}
        message="Periksa kembali kode saham atau cari dari daftar saham."
        actionLabel="Ke daftar saham"
        actionTo="/stocks"
      />
    );
  }

  return (
    <>
      {backLink}
      <PriceHeader stock={stock} prices={prices} live={live} />

      <Tabs items={tabs} value={tab} onChange={setTab} label="Bagian detail saham" className="mb-4" />

      <div
        key={tab}
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        className={
          slideDir === 'right'
            ? 'animate-tab-from-right'
            : slideDir === 'left'
              ? 'animate-tab-from-left'
              : ''
        }
      >
        {tab === 'grafik' && <ChartTab stock={stock} prices={prices} />}
        {tab === 'teknikal' && <TechnicalTab stock={stock} prices={prices} />}
        {tab === 'fundamental' && <FundamentalTab stockId={stock.stock_id} />}
        {tab === 'berita' && <NewsTab stock={stock} />}
      </div>
    </>
  );
}
