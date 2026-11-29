import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Copy,
  MessageSquareText,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonText, Tabs } from '../components/ui';
import AnalysisResult from '../components/AnalysisResult';
import ConfirmModal from '../components/ConfirmModal';
import MarkdownText from '../components/MarkdownText';
import StockLogo from '../components/StockLogo';
import StockSelectDropdown from '../components/StockSelectDropdown';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import useAsync from '../hooks/useAsync';
import { loadEquities } from '../lib/stocksStore';
import { analysisTypeLabel, analyze, chatMessages, deleteSession, getSession, listSessions } from '../api/ai';
import { dateTime, number } from '../lib/format';

const KINDS = [
  { value: '', label: 'Semua' },
  { value: 'analysis', label: 'Analisis' },
  { value: 'chat', label: 'Tanya AI' },
];

function sessionLabel(session) {
  return session.kind === 'chat' ? 'Tanya AI' : analysisTypeLabel(session.analysis_type);
}

function TypeTag({ session }) {
  const isChat = session.kind === 'chat';
  return (
    <span
      className={`inline-flex h-5 items-center rounded-[6px] border px-2 text-[11px] font-medium transition-colors duration-150 ${
        isChat ? 'border-iris/30 bg-iris/10 text-iris' : 'border-border bg-bg text-text-muted'
      }`}
    >
      {sessionLabel(session)}
    </span>
  );
}

function CopyReplyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Abaikan jika izin clipboard dibatasi browser
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris ${
        copied
          ? 'bg-iris/10 text-iris'
          : 'text-text-muted opacity-70 hover:bg-surface-2 hover:text-text hover:opacity-100'
      }`}
      aria-label={copied ? 'Jawaban disalin' : 'Salin jawaban AI'}
    >
      {copied ? (
        <>
          <Check className="animate-pop-in h-3 w-3" strokeWidth={2.25} aria-hidden="true" />
          <span>Disalin</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
          <span>Salin</span>
        </>
      )}
    </button>
  );
}

function SessionList({ sessions, selectedId, deletingId, listKey, listAnim, onSelect }) {
  return (
    <ul key={listKey} className={`flex-1 divide-y divide-border overflow-y-auto ${listAnim}`}>
      {sessions.map((item, idx) => {
        const active = item.session_id === selectedId;
        const isDeleting = item.session_id === deletingId;
        const countLabel =
          item.kind === 'chat' ? `${number(item.messages_count, 0)} pesan` : `${number(item.analyses_count, 0)} versi`;

        return (
          <li
            key={item.session_id}
            style={{ animationDelay: `${Math.min(idx, 7) * 30}ms` }}
            className={`animate-fade-up transition-opacity duration-200 ${isDeleting ? 'pointer-events-none opacity-45' : ''}`}
          >
            <button
              type="button"
              onClick={() => onSelect(item.session_id)}
              aria-current={active ? 'true' : undefined}
              className={`group relative block w-full px-5 py-4 text-left transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-iris ${
                active ? 'bg-surface-2' : 'hover:bg-surface-2/60'
              }`}
            >
              {/* Animated left accent bar */}
              <span
                className={`absolute inset-y-0 left-0 w-[3px] origin-center bg-iris transition-transform duration-200 ease-out ${
                  active ? 'scale-y-100' : 'scale-y-0 group-hover:scale-y-35'
                }`}
                aria-hidden="true"
              />

              <div className="flex items-center gap-2">
                <span className="transition-transform duration-150 group-hover:scale-105">
                  <StockLogo ticker={item.stock?.ticker} size="sm" />
                </span>
                <span className="num text-sm font-medium text-text">{item.stock?.ticker || `#${item.stock_id}`}</span>
                <TypeTag session={item} />
                <span className="num ml-auto text-xs text-text-muted">{dateTime(item.updated_at)}</span>
              </div>

              <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-text-muted transition-colors duration-150 group-hover:text-text/80">
                {item.preview}
              </p>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="num inline-flex h-5 items-center rounded border border-border bg-bg px-2 text-[11px] text-text-muted">
                  {countLabel}
                </span>
                <div className="flex min-w-0 items-center gap-1">
                  {item.stock?.company_name && (
                    <span className="truncate text-[11px] text-text-muted">{item.stock.company_name}</span>
                  )}
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 transition-all duration-150 ${
                      active
                        ? 'translate-x-0 text-iris opacity-100'
                        : '-translate-x-1 text-text-muted opacity-0 group-hover:translate-x-0 group-hover:opacity-75'
                    }`}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function ChatDetail({ session, onDelete }) {
  const ticker = session.stock?.ticker || '';
  const messages = useAsync(() => chatMessages(session.session_id), [session.session_id]);
  const chatUrl = `/ai-analysis?ticker=${ticker}&mode=chat&session=${session.session_id}`;

  return (
    <div
      key={`chat-${session.session_id}`}
      className="animate-fade-up flex h-full min-h-[620px] flex-col overflow-hidden rounded-cards bg-surface shadow-subtle"
    >
      {/* Sticky Reader Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {ticker && (
            <span className="animate-pop-in inline-flex">
              <StockLogo ticker={ticker} size="md" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num inline-flex h-6 items-center rounded-md border border-border bg-bg px-2 text-xs font-medium text-text">
                {ticker || `#${session.stock_id}`}
              </span>
              <TypeTag session={session} />
              <span className="num text-xs text-text-muted">
                {number(session.messages_count, 0)} pesan · {dateTime(session.updated_at)}
              </span>
            </div>
            {session.stock?.company_name && (
              <p className="mt-1 truncate text-xs text-text-muted">{session.stock.company_name}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            as={Link}
            to={chatUrl}
            size="sm"
            variant="primary"
            icon={MessageSquareText}
            className="transition-transform duration-150 active:scale-[0.97]"
          >
            Lanjutkan percakapan
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={onDelete}
            className="text-text-muted transition-all duration-150 hover:bg-down/10 hover:text-down active:scale-95"
          >
            Hapus
          </Button>
        </div>
      </header>

      {/* Full Scrollable Conversation Transcript */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 sm:px-6">
        {messages.loading && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Skeleton className="h-12 w-2/3" />
            </div>
            <Skeleton className="h-28 w-11/12" />
            <div className="flex justify-end">
              <Skeleton className="h-10 w-1/2" />
            </div>
          </div>
        )}

        {messages.error && <ErrorState error={messages.error} onRetry={messages.reload} />}

        {!messages.loading && !messages.error && (!messages.data || messages.data.length === 0) && (
          <p className="animate-fade-up text-sm leading-relaxed text-text-muted">{session.preview}</p>
        )}

        {messages.data &&
          messages.data.map((m, idx) =>
            m.role === 'user' ? (
              <div
                key={m.message_id || `${m.created_at}-${idx}`}
                style={{ animationDelay: `${Math.min(idx, 5) * 35}ms` }}
                className="animate-fade-up flex flex-col items-end"
              >
                <div className="max-w-[85%] rounded-lg border border-border bg-surface-2 px-4 py-3 text-sm text-text">
                  <p className="whitespace-pre-wrap wrap-break-word">{m.content}</p>
                </div>
                {m.created_at && <span className="num mt-1 text-[11px] text-text-muted">{dateTime(m.created_at)}</span>}
              </div>
            ) : (
              <div
                key={m.message_id || `${m.created_at}-${idx}`}
                style={{ animationDelay: `${Math.min(idx, 5) * 35}ms` }}
                className="animate-fade-up max-w-[94%] rounded-lg border border-border bg-bg/60 p-4 transition-colors duration-150 hover:border-border-strong"
              >
                <MarkdownText text={m.content} />
                <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-border/60 pt-2">
                  <span className="num text-[11px] text-text-muted">{m.created_at ? dateTime(m.created_at) : ''}</span>
                  <CopyReplyButton text={m.content} />
                </div>
              </div>
            ),
          )}
      </div>

      {/* Bottom Action Footer */}
      <footer className="flex items-center justify-between gap-3 border-t border-border bg-bg/40 px-5 py-3.5 sm:px-6">
        <span className="text-xs text-text-muted">Bukan saran investasi. Lakukan riset mandiri.</span>
        <Link
          to={chatUrl}
          className="group inline-flex items-center gap-1.5 text-xs font-medium text-text transition-colors duration-150 hover:text-iris"
        >
          <span>Lanjutkan percakapan di Analisis AI</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </footer>
    </div>
  );
}

function AnalysisDetail({ detail, versionId, onVersion, onReanalyze, onDelete, running }) {
  const { session, analyses } = detail;
  const currentIndex = Math.max(
    0,
    analyses.findIndex((a) => a.ai_analysis_id === versionId),
  );
  const current = analyses[currentIndex] || analyses[0];

  const [versionAnim, setVersionAnim] = useState('');

  const versions = analyses.map((a, index) => ({
    value: String(a.ai_analysis_id),
    label: `Versi ${analyses.length - index}`,
  }));
  const ticker = session.stock?.ticker || '';

  const handleVersionChange = (nextVal) => {
    const nextId = Number(nextVal);
    const nextIdx = analyses.findIndex((a) => a.ai_analysis_id === nextId);
    if (nextIdx !== -1 && nextIdx !== currentIndex) {
      setVersionAnim(nextIdx > currentIndex ? 'animate-tab-from-right' : 'animate-tab-from-left');
    }
    onVersion(nextId);
  };

  return (
    <div
      key={`analysis-${session.session_id}`}
      className="animate-fade-up flex h-full min-h-[620px] flex-col overflow-hidden rounded-cards bg-surface shadow-subtle"
    >
      {/* Sticky Reader Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {ticker && (
            <span className="animate-pop-in inline-flex">
              <StockLogo ticker={ticker} size="md" />
            </span>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="num inline-flex h-6 items-center rounded-md border border-border bg-bg px-2 text-xs font-medium text-text">
                {ticker || `#${session.stock_id}`}
              </span>
              <TypeTag session={{ ...session, kind: 'analysis' }} />
              <span className="num text-xs text-text-muted">
                {number(analyses.length, 0)} versi · {dateTime(current?.created_at || session.updated_at)}
              </span>
            </div>
            {session.stock?.company_name && (
              <p className="mt-1 truncate text-xs text-text-muted">{session.stock.company_name}</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {versions.length > 1 && (
            <Tabs
              variant="segmented"
              size="sm"
              label="Versi analisis"
              items={versions}
              value={String(current?.ai_analysis_id)}
              onChange={handleVersionChange}
            />
          )}
          <Button
            size="sm"
            icon={running ? undefined : RefreshCw}
            onClick={onReanalyze}
            disabled={running}
            className="transition-transform duration-150 active:scale-[0.97]"
          >
            {running ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Menganalisis…</span>
              </>
            ) : (
              'Analisis ulang'
            )}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            icon={Trash2}
            onClick={onDelete}
            disabled={running}
            className="text-text-muted transition-all duration-150 hover:bg-down/10 hover:text-down active:scale-95"
          >
            Hapus
          </Button>
        </div>
      </header>

      {/* Full Scrollable Body */}
      <div className="flex-1 overflow-y-auto">
        {running && (
          <div className="animate-fade-up border-b border-border bg-iris/[0.03] p-5 sm:p-6" aria-live="polite">
            <div className="flex items-center gap-2.5 text-sm text-text">
              <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-iris opacity-60" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-iris" />
              </span>
              <span className="font-medium">AI sedang menyusun versi baru untuk {ticker}…</span>
            </div>
            <div className="relative mt-3 mb-4 h-1 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
              <div className="animate-scan-bar h-full w-1/3 rounded-full bg-iris/80" />
            </div>
            <SkeletonText lines={5} />
          </div>
        )}

        {current && (
          <div key={current.ai_analysis_id} className={versionAnim}>
            <AnalysisResult
              analysis={{ ...current, analysis_id: current.ai_analysis_id, session }}
              ticker={ticker}
              companyName={session.stock?.company_name}
            />
          </div>
        )}
      </div>

      {/* Bottom Action Footer */}
      <footer className="flex items-center justify-between gap-3 border-t border-border bg-bg/40 px-5 py-3.5 sm:px-6">
        <span className="num text-xs text-text-muted">
          {current?.model_name ? `Model ${current.model_name}` : 'Laporan Analisis AI'}
        </span>
        <Link
          to={ticker ? `/ai-analysis?ticker=${ticker}` : '/ai-analysis'}
          className="group inline-flex items-center gap-1.5 text-xs font-medium text-text transition-colors duration-150 hover:text-iris"
        >
          <span>Buka di Analisis AI</span>
          <ArrowRight
            className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </footer>
    </div>
  );
}

export default function AnalysisHistoryPage() {
  const { user } = useAuth();
  const { addToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const kind = searchParams.get('kind') || '';
  const ticker = (searchParams.get('ticker') || '').toUpperCase();
  const sessionParam = Number(searchParams.get('session')) || null;
  const versionId = Number(searchParams.get('id')) || null;

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [running, setRunning] = useState(false);
  const [listAnim, setListAnim] = useState('');

  const stocks = useAsync((opts) => loadEquities(opts), []);
  const stock = stocks.data?.find((s) => s.ticker === ticker) || null;

  const sessions = useAsync(
    () => listSessions({ kind, stockId: stock?.stock_id }),
    [kind, stock?.stock_id],
    { enabled: !ticker || Boolean(stocks.data) },
  );

  const selectedId = sessionParam || sessions.data?.[0]?.session_id || null;
  const selected = sessions.data?.find((s) => s.session_id === selectedId) || null;

  const detail = useAsync(() => getSession(selectedId), [selectedId], {
    enabled: Boolean(selected && selected.kind === 'analysis'),
  });

  const updateParams = (changes) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(changes).forEach(([key, value]) => {
      if (value === null || value === undefined || value === '') next.delete(key);
      else next.set(key, String(value));
    });
    setSearchParams(next, { replace: true });
  };

  const handleKindChange = (nextKind) => {
    const prevIdx = KINDS.findIndex((k) => k.value === kind);
    const nextIdx = KINDS.findIndex((k) => k.value === nextKind);
    if (prevIdx !== nextIdx) {
      setListAnim(nextIdx > prevIdx ? 'animate-tab-from-right' : 'animate-tab-from-left');
    }
    updateParams({ kind: nextKind, session: null, id: null });
  };

  const resetFilters = () => {
    setListAnim('animate-tab-from-left');
    updateParams({ kind: '', ticker: '', session: null, id: null });
  };

  const reanalyze = async () => {
    if (!detail.data) return;
    const { session } = detail.data;
    setRunning(true);
    try {
      const { analysis } = await analyze({
        userId: user.user_id,
        stockId: session.stock_id,
        analysisType: session.analysis_type,
        sessionId: session.session_id,
      });
      await Promise.all([detail.reload(), sessions.reload()]);
      updateParams({ session: session.session_id, id: analysis.ai_analysis_id });
      addToast('Versi analisis baru berhasil dibuat.', 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const removeSelected = async () => {
    if (!selected) return;
    setDeleting(true);
    try {
      await deleteSession(selected.session_id);
      setConfirmDelete(false);
      updateParams({ session: null, id: null });
      await sessions.reload();
      addToast('Riwayat berhasil dihapus.', 'success');
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilter = Boolean(kind || stock);

  let detailBody;
  if (sessions.loading || (selected?.kind === 'analysis' && detail.loading)) {
    detailBody = (
      <div className="flex min-h-[620px] flex-col rounded-cards bg-surface p-6 shadow-subtle">
        <div className="flex items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-3">
            <Skeleton className="h-9 w-9 rounded-lg" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-48" />
            </div>
          </div>
          <Skeleton className="h-8 w-28" />
        </div>
        <div className="mt-6">
          <SkeletonText lines={10} />
        </div>
      </div>
    );
  } else if (!selected) {
    detailBody = (
      <div className="animate-fade-up flex min-h-[620px] items-center justify-center rounded-cards bg-surface p-6 shadow-subtle">
        <EmptyState message="Pilih salah satu riwayat di sebelah kiri untuk melihat isinya." />
      </div>
    );
  } else if (selected.kind === 'chat') {
    detailBody = <ChatDetail session={selected} onDelete={() => setConfirmDelete(true)} />;
  } else if (detail.error) {
    detailBody = (
      <div className="animate-fade-up flex min-h-[620px] items-center justify-center rounded-cards bg-surface p-6 shadow-subtle">
        <ErrorState error={detail.error} onRetry={detail.reload} />
      </div>
    );
  } else if (detail.data) {
    detailBody = (
      <AnalysisDetail
        detail={detail.data}
        versionId={versionId}
        onVersion={(id) => updateParams({ id })}
        onReanalyze={reanalyze}
        onDelete={() => setConfirmDelete(true)}
        running={running}
      />
    );
  }

  return (
    <div className="w-full">
      <PageHeader
        title="Riwayat Analisis"
        description="Semua analisis AI dan percakapan Tanya AI yang pernah Anda jalankan."
        actions={
          <Button
            as={Link}
            to={stock ? `/ai-analysis?ticker=${stock.ticker}` : '/ai-analysis'}
            variant="primary"
            icon={Plus}
            className="transition-transform duration-150 active:scale-[0.98]"
          >
            Analisis baru
          </Button>
        }
      />

      <ConfirmModal
        isOpen={confirmDelete}
        title="Hapus riwayat"
        message={
          selected ? `Hapus riwayat ${sessionLabel(selected)} ${selected.stock?.ticker || ''} beserta seluruh isinya?` : ''
        }
        confirmText="Hapus"
        isDanger
        loading={deleting}
        onConfirm={removeSelected}
        onClose={() => !deleting && setConfirmDelete(false)}
      />

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <Tabs variant="segmented" size="sm" label="Jenis riwayat" items={KINDS} value={kind} onChange={handleKindChange} />
        <StockSelectDropdown
          stocks={stocks.data || []}
          value={stock ? stock.ticker : ''}
          onChange={(val) => {
            setListAnim('animate-fade-up');
            updateParams({ ticker: val, session: null, id: null });
          }}
          allowEmpty
          emptyLabel="Semua saham"
          disabled={!stocks.data}
          className="w-full sm:w-72"
        />
        {hasActiveFilter && (
          <button
            type="button"
            onClick={resetFilters}
            className="animate-pop-in inline-flex h-9 items-center gap-1.5 rounded-buttons border border-border bg-surface px-3 text-xs font-medium text-text-muted transition-all duration-150 hover:border-border-strong hover:bg-surface-2 hover:text-text active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Reset filter</span>
          </button>
        )}
      </div>

      {/* Full-Height Master-Detail Split View */}
      <div className="grid min-h-[620px] grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left Column — Session List (36% / 4 cols) */}
        <section className="flex min-h-[620px] flex-col overflow-hidden rounded-cards bg-surface shadow-subtle lg:col-span-4">
          <header className="sticky top-0 z-[1] flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-4">
            <h2 className="text-base font-medium text-text">Riwayat</h2>
            {sessions.data && (
              <span
                key={`count-${sessions.data.length}`}
                className="animate-pop-in num inline-flex h-5 items-center rounded-badges border border-border bg-bg px-2.5 text-xs text-text-muted"
              >
                {number(sessions.data.length, 0)} sesi
              </span>
            )}
          </header>

          {sessions.loading && (
            <div className="space-y-2 p-4">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          )}

          {sessions.error && (
            <div className="flex flex-1 items-center justify-center p-4">
              <ErrorState error={sessions.error} onRetry={sessions.reload} />
            </div>
          )}

          {sessions.data && sessions.data.length === 0 && (
            <div className="animate-fade-up flex flex-1 items-center justify-center p-4">
              <EmptyState
                message="Belum ada riwayat yang cocok."
                action={
                  hasActiveFilter ? (
                    <Button size="sm" variant="secondary" icon={RotateCcw} onClick={resetFilters}>
                      Reset filter
                    </Button>
                  ) : (
                    <Button as={Link} to="/ai-analysis" size="sm" variant="primary">
                      Analisis baru
                    </Button>
                  )
                }
              />
            </div>
          )}

          {sessions.data && sessions.data.length > 0 && (
            <SessionList
              sessions={sessions.data}
              selectedId={selectedId}
              deletingId={deleting ? selected?.session_id : null}
              listKey={`${kind}-${stock?.stock_id || 'all'}`}
              listAnim={listAnim}
              onSelect={(id) => updateParams({ session: id, id: null })}
            />
          )}
        </section>

        {/* Right Column — Full Document & Conversation Reader (64% / 8 cols) */}
        <div className="min-w-0 lg:col-span-8">{detailBody}</div>
      </div>
    </div>
  );
}