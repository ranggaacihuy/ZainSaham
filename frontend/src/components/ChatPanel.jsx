import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUpRight, Check, Copy, RefreshCw, Send, Sparkles } from 'lucide-react';
import { Button, Textarea } from './ui';
import MarkdownText from './MarkdownText';
import StockLogo from './StockLogo';
import { chat, chatMessages } from '../api/ai';
import { fieldError } from '../api/client';
import { dateTime } from '../lib/format';

const MAX_LENGTH = 5000;
let localSeq = 0;
const nextKey = (prefix) => {
  localSeq += 1;
  return `${prefix}-${localSeq}`;
};

function toBubble(message, isNew = false) {
  return {
    ...message,
    key: message.message_id ? `m-${message.message_id}` : nextKey('m'),
    status: 'sent',
    isNew,
  };
}

function getStarterPrompts(ticker) {
  return [
    `Bagaimana tren teknikal dan level support-resistance ${ticker} saat ini?`,
    `Ringkas kekuatan fundamental serta valuasi ${ticker} terbaru.`,
    `Apa sentimen berita dan risiko utama yang perlu diperhatikan untuk ${ticker}?`,
  ];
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

function ChatHistorySkeleton() {
  return (
    <div className="space-y-4 py-1" aria-label="Memuat riwayat percakapan">
      <div className="flex justify-end">
        <div className="h-10 w-52 animate-pulse rounded-lg bg-surface-2" />
      </div>
      <div className="max-w-[82%] space-y-2.5 rounded-lg border border-border bg-bg/60 p-4">
        <div className="h-3 w-3/4 animate-pulse rounded bg-surface-2" />
        <div className="h-3 w-full animate-pulse rounded bg-surface-2" />
        <div className="h-3 w-2/3 animate-pulse rounded bg-surface-2" />
      </div>
      <div className="flex justify-end">
        <div className="h-9 w-40 animate-pulse rounded-lg bg-surface-2" />
      </div>
    </div>
  );
}

export default function ChatPanel({ stock, userId, initialSessionId, onSessionChange }) {
  const [sessionId, setSessionId] = useState(initialSessionId || null);
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState({ loading: Boolean(initialSessionId), error: null });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const listRef = useRef(null);
  const sessionRef = useRef(sessionId);
  const textareaRef = useRef(null);
  const shouldSmoothScrollRef = useRef(false);

  const updateSession = (id) => {
    sessionRef.current = id;
    setSessionId(id);
    onSessionChange?.(id);
  };

  const scrollToBottom = (behavior = 'smooth') => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(distanceFromBottom > 120);
  };

  const loadHistory = async (id) => {
    setHistory({ loading: true, error: null });
    try {
      const list = await chatMessages(id);
      shouldSmoothScrollRef.current = false;
      setMessages(list.map((m) => toBubble(m, false)));
      setHistory({ loading: false, error: null });
    } catch (error) {
      setHistory({ loading: false, error });
    }
  };

  useEffect(() => {
    if (!initialSessionId) return undefined;
    let active = true;
    chatMessages(initialSessionId).then(
      (list) => {
        if (!active) return;
        shouldSmoothScrollRef.current = false;
        setMessages(list.map((m) => toBubble(m, false)));
        setHistory({ loading: false, error: null });
      },
      (error) => {
        if (active) setHistory({ loading: false, error });
      },
    );
    return () => {
      active = false;
    };
  }, [initialSessionId]);

  useEffect(() => {
    scrollToBottom(shouldSmoothScrollRef.current ? 'smooth' : 'auto');
    shouldSmoothScrollRef.current = false;
  }, [messages, sending]);

  const send = async (text) => {
    const content = text.trim();
    if (!content || sending) return;
    const key = nextKey('local');
    shouldSmoothScrollRef.current = true;
    setMessages((prev) => [...prev, { key, role: 'user', content, status: 'sending', isNew: true }]);
    setSending(true);
    try {
      const res = await chat({ userId, stockId: stock.stock_id, sessionId: sessionRef.current, message: content });
      if (res.session_id && res.session_id !== sessionRef.current) updateSession(res.session_id);
      shouldSmoothScrollRef.current = true;
      setMessages((prev) => [
        ...prev.map((m) => (m.key === key ? { ...m, status: 'sent' } : m)),
        toBubble(res.assistant_message, true),
      ]);
    } catch (error) {
      if (error.data?.session_id) updateSession(Number(error.data.session_id));
      if (error.status === 403) updateSession(null);
      const message = fieldError(error, 'message') || error.message;
      setMessages((prev) => prev.map((m) => (m.key === key ? { ...m, status: 'error', error: message } : m)));
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  const resend = (key) => {
    const failed = messages.find((m) => m.key === key);
    if (!failed) return;
    setMessages((prev) => prev.filter((m) => m.key !== key));
    send(failed.content);
  };

  const onSubmit = (event) => {
    event.preventDefault();
    const text = input;
    setInput('');
    send(text);
  };

  const onKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit(event);
    }
  };

  const starterPrompts = getStarterPrompts(stock.ticker);
  const nearLimit = input.length > MAX_LENGTH - 150;

  return (
    <div className="relative flex h-[min(640px,calc(100vh-200px))] min-h-[540px] flex-col overflow-hidden rounded-cards bg-surface shadow-subtle">
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <StockLogo ticker={stock.ticker} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-medium text-text">Tanya AI · {stock.ticker}</h2>
              <span
                key={sessionId ? `s-${sessionId}` : 'new'}
                className="animate-pop-in num inline-flex h-5 items-center rounded border border-border bg-bg px-1.5 text-[11px] text-text-muted"
              >
                {sessionId ? `Sesi #${sessionId}` : 'Baru'}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs text-text-muted">{stock.company_name}</p>
          </div>
        </div>

        {/* Live AI status pill */}
        <span
          className={`num hidden items-center gap-1.5 rounded-badges border px-2.5 py-0.5 text-[11px] transition-colors duration-200 sm:inline-flex ${
            sending
              ? 'border-iris/35 bg-iris/[0.07] text-iris'
              : 'border-border bg-bg text-text-muted'
          }`}
        >
          <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
            {sending && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-iris opacity-75" />}
            <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${sending ? 'bg-iris' : 'bg-up'}`} />
          </span>
          {sending ? 'Menyusun jawaban' : 'Siap'}
        </span>
      </div>

      {/* Message list container */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={listRef}
          onScroll={handleScroll}
          className="h-full space-y-4 overflow-y-auto px-5 py-4"
          aria-live="polite"
        >
          {history.loading && <ChatHistorySkeleton />}

          {history.error && (
            <div role="alert" className="animate-fade-up flex flex-wrap items-center gap-3 text-sm">
              <span className="text-down">
                {history.error.status === 404 ? 'Sesi chat tidak ditemukan.' : history.error.message}
              </span>
              {history.error.status !== 404 && (
                <Button size="sm" variant="ghost" icon={RefreshCw} onClick={() => loadHistory(sessionId)}>
                  Coba lagi
                </Button>
              )}
            </div>
          )}

          {!history.loading && !history.error && messages.length === 0 && (
            <div className="animate-fade-up flex h-full flex-col items-center justify-center py-6 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-bg shadow-subtle">
                <Sparkles className="h-5 w-5 text-iris" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <h3 className="mt-3.5 text-sm font-medium text-text">Mulai diskusi tentang {stock.ticker}</h3>
              <p className="mt-1 max-w-md text-xs leading-relaxed text-text-muted">
                Tanyakan soal tren harga, indikator teknikal, rasio keuangan, atau pilih pertanyaan cepat di bawah.
              </p>

              <div className="mt-5 grid w-full max-w-lg grid-cols-1 gap-2 text-left">
                {starterPrompts.map((prompt, idx) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => send(prompt)}
                    style={{ animationDelay: `${idx * 55}ms` }}
                    className="animate-fade-up group flex items-center justify-between gap-3 rounded-lg border border-border bg-bg/70 px-3.5 py-2.5 text-xs text-text transition-all duration-150 hover:-translate-y-[1px] hover:border-iris/50 hover:bg-iris/[0.04] active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris"
                  >
                    <span className="leading-snug text-text-muted transition-colors duration-150 group-hover:text-text">
                      {prompt}
                    </span>
                    <ArrowUpRight
                      className="h-3.5 w-3.5 shrink-0 text-text-muted transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-iris"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.key} className={`flex flex-col items-end ${m.isNew ? 'animate-fade-up' : ''}`}>
                <div
                  className={`max-w-[85%] whitespace-pre-wrap wrap-break-word rounded-lg border border-border bg-surface-2 px-3.5 py-2.5 text-sm text-text transition-opacity duration-200 ${
                    m.status === 'sending' ? 'opacity-65' : 'opacity-100'
                  }`}
                >
                  {m.content}
                </div>
                {m.status === 'error' && (
                  <div role="alert" className="animate-fade-up mt-1.5 flex flex-wrap items-center justify-end gap-2 text-xs">
                    <span className="text-down">{m.error}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={RefreshCw}
                      className="active:scale-95"
                      onClick={() => resend(m.key)}
                      disabled={sending}
                    >
                      Kirim ulang
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div
                key={m.key}
                className={`group max-w-[92%] rounded-lg border border-border bg-bg/60 p-4 transition-colors duration-150 hover:border-border-strong ${
                  m.isNew ? 'animate-fade-up' : ''
                }`}
              >
                <MarkdownText text={m.content} />
                <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-border/60 pt-2">
                  <span className="num text-[11px] text-text-muted">
                    {m.created_at ? dateTime(m.created_at) : 'Baru saja'}
                  </span>
                  <CopyReplyButton text={m.content} />
                </div>
              </div>
            ),
          )}

          {sending && (
            <div className="animate-fade-up inline-flex items-center gap-3 rounded-lg border border-iris/25 bg-iris/[0.04] px-3.5 py-2.5">
              <div className="flex items-center gap-1" aria-hidden="true">
                <span className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-iris" style={{ animationDelay: '0ms' }} />
                <span className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-iris" style={{ animationDelay: '160ms' }} />
                <span className="animate-typing-dot h-1.5 w-1.5 rounded-full bg-iris" style={{ animationDelay: '320ms' }} />
              </div>
              <span className="text-xs text-text-muted">AI sedang menganalisis data {stock.ticker}…</span>
            </div>
          )}
        </div>

        {/* Floating scroll-to-bottom button */}
        {showScrollBtn && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="animate-fade-up absolute bottom-3 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-badges border border-border-strong bg-surface/95 px-3 py-1 text-xs font-medium text-text shadow-dropdown backdrop-blur-sm transition-all duration-150 hover:border-iris hover:text-iris active:scale-95"
            aria-label="Gulir ke pesan terbaru"
          >
            <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            <span>Pesan terbaru</span>
          </button>
        )}
      </div>

      {/* Input form */}
      <form onSubmit={onSubmit} className="border-t border-border bg-surface p-3.5">
        <label htmlFor="chat-input" className="sr-only">
          Pesan untuk AI
        </label>
        <div className="flex items-end gap-2">
          <Textarea
            id="chat-input"
            ref={textareaRef}
            rows={2}
            value={input}
            maxLength={MAX_LENGTH}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder={`Tanya tentang ${stock.ticker}… (Enter kirim, Shift+Enter baris baru)`}
            disabled={sending || history.loading}
            className="max-h-40 transition-shadow duration-150"
          />
          <Button
            type="submit"
            variant="primary"
            size="md"
            icon={Send}
            className="transition-transform duration-150 active:scale-95"
            disabled={!input.trim() || sending || history.loading}
          >
            <span className="sr-only sm:not-sr-only">Kirim</span>
          </Button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs text-text-muted">
          <span>Jawaban AI bukan saran investasi.</span>
          {input.length > MAX_LENGTH - 500 && (
            <span className={`num transition-colors duration-150 ${nearLimit ? 'text-down' : 'text-warn'}`}>
              {input.length}/{MAX_LENGTH}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}