import { useEffect, useMemo, useState } from 'react';
import { CandlestickSeries, LineSeries, LineStyle } from 'lightweight-charts';
import useChart from '../hooks/useChart';
import { configureTimeScale, priceFormat } from '../lib/chart';
import { date, idr, intradayDateTime, pct, toneOf, toneText } from '../lib/format';

const PCT_FORMAT = { type: 'custom', minMove: 0.01, formatter: (value) => pct(value) };

function setupCompareChart() {
  return {
    series: [],
    zeroLine: null,
    applyTheme(colors) {
      this.zeroLine?.applyOptions({ color: colors.muted });
    },
  };
}

function seriesOptions(chartType, color, format) {
  const common = { priceFormat: format, priceLineVisible: false };
  if (chartType === 'line') return { ...common, color, lineWidth: 2 };
  return {
    ...common,
    upColor: color,
    downColor: 'transparent',
    borderUpColor: color,
    borderDownColor: color,
    wickUpColor: color,
    wickDownColor: color,
  };
}

export default function CompareChart({ series = [], mode = 'pct', chartType = 'candle', intraday = false }) {
  const { containerRef, apiRef } = useChart(setupCompareChart);
  const [hover, setHover] = useState(null);

  const lines = useMemo(
    () =>
      series.map((s) => {
        const base = s.prices[0]?.close_price;
        const scale = (value) => (mode === 'pct' ? ((value - base) / base) * 100 : value);
        const points = s.prices.map((p) => {
          const time = intraday ? p.timestamp : p.price_date;
          const info = {
            price: p.close_price,
            pct: ((p.close_price - base) / base) * 100,
            label: intraday ? intradayDateTime(p.timestamp) : date(p.price_date),
          };
          if (chartType === 'line') return { time, value: scale(p.close_price), customValues: info };
          const open = p.open_price ?? p.close_price;
          return {
            time,
            open: scale(open),
            high: scale(p.high_price ?? Math.max(open, p.close_price)),
            low: scale(p.low_price ?? Math.min(open, p.close_price)),
            close: scale(p.close_price),
            customValues: info,
          };
        });
        return { ticker: s.ticker, color: s.color, points, last: points.at(-1)?.customValues ?? null };
      }),
    [series, mode, chartType, intraday],
  );

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return undefined;

    api.series.forEach((s) => api.chart.removeSeries(s));
    configureTimeScale(api.chart, intraday);
    const format = mode === 'pct' ? PCT_FORMAT : priceFormat(0);
    api.series = lines.map((line) => {
      const s = api.chart.addSeries(
        chartType === 'line' ? LineSeries : CandlestickSeries,
        seriesOptions(chartType, line.color, format),
      );
      s.setData(line.points);
      return s;
    });
    api.zeroLine =
      mode === 'pct' && api.series[0]
        ? api.series[0].createPriceLine({
            price: 0,
            color: api.colors.muted,
            lineStyle: LineStyle.Dashed,
            lineWidth: 1,
            axisLabelVisible: false,
          })
        : null;
    api.chart.timeScale().fitContent();

    const onMove = (param) => {
      setHover(param.time === undefined ? null : api.series.map((s) => param.seriesData.get(s)?.customValues ?? null));
    };
    api.chart.subscribeCrosshairMove(onMove);
    return () => api.chart.unsubscribeCrosshairMove(onMove);
  }, [apiRef, lines, mode, chartType, intraday]);

  const enoughData = lines.some((line) => line.points.length >= 2);
  const label = hover?.find(Boolean)?.label ?? lines.find((line) => line.last)?.last.label;

  return (
    <div>
      <div className="num mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
        {label && <span className="text-text-muted">{label}</span>}
        {lines.map((line, idx) => {
          const point = hover?.[idx] ?? line.last;
          return (
            <span key={line.ticker} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: line.color }} aria-hidden="true" />
              <span className="font-semibold text-text">{line.ticker}</span>
              <span className="text-text-muted">{idr(point?.price)}</span>
              <span className={`font-medium ${toneText[toneOf(point?.pct)]}`}>{pct(point?.pct)}</span>
            </span>
          );
        })}
        {chartType === 'candle' && <span className="text-[11px] text-text-muted">Body penuh = naik · Body kosong = turun</span>}
      </div>

      <div className="relative">
        <div ref={containerRef} role="figure" aria-label="Grafik perbandingan harga" className="h-80 w-full sm:h-96" />
        {!enoughData && (
          <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-surface/90 p-4 text-center text-sm text-text-muted">
            Data harga untuk interval ini belum cukup untuk menampilkan grafik perbandingan.
          </div>
        )}
      </div>

      <p className="mt-3 text-xs text-text-muted">Geser untuk menggulir, scroll atau cubit untuk zoom.</p>
    </div>
  );
}
