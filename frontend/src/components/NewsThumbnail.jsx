import { useState } from 'react';
import StockLogo from './StockLogo';

const box =
  'flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-bg/90 transition-colors duration-150 group-hover:border-border-strong sm:h-[68px] sm:w-28';

export default function NewsThumbnail({ imageUrl, ticker }) {
  const [failedUrl, setFailedUrl] = useState(null);

  if (imageUrl && failedUrl !== imageUrl) {
    return (
      <div className={box} aria-hidden="true">
        <img
          src={imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedUrl(imageUrl)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      </div>
    );
  }

  return (
    <div className={`${box} flex-col gap-1 text-text-muted`} aria-hidden="true">
      <StockLogo ticker={ticker} size="sm" />
      <span className="num text-[10px] font-semibold tracking-tight text-text-muted">{ticker}</span>
    </div>
  );
}
