import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../lib/clipboard';

export default function CopyReplyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleCopy = async () => {
    try {
      await copyText(text);
      setCopied(true);
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {}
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
