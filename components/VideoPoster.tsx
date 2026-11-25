import React, { useEffect, useState } from 'react';
import { videoFrameSrc, videoPosterUrl } from '../utils/videoPoster';

/**
 * A moment video's still (Deepak, 25 Nov 2026): its poster JPG (stored by the web API next to the video), and — when
 * there is none (older videos, ffmpeg missing) — the browser's first frame, as before. `className` / `style` go on
 * whichever is drawn. `onFail`: neither could be shown.
 */
export function VideoPoster({ src, className, style, alt = '', onFail, testId = 'video-poster', onClick }: {
  src: string;
  className?: string;
  style?: React.CSSProperties;
  alt?: string;
  onFail?: () => void;
  testId?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
}) {
  const poster = videoPosterUrl(src);
  const [stage, setStage] = useState<'poster' | 'frame'>(poster ? 'poster' : 'frame');
  useEffect(() => { setStage(videoPosterUrl(src) ? 'poster' : 'frame'); }, [src]);

  if (stage === 'poster' && poster) {
    return <img src={poster} alt={alt} className={className} style={style} onClick={onClick} data-testid={testId} data-poster="1" onError={() => setStage('frame')} />;
  }
  return (
    <video
      src={videoFrameSrc(src)}
      className={className}
      style={style}
      onClick={onClick}
      muted
      playsInline
      preload="metadata"
      data-testid={testId}
      data-poster="0"
      onLoadedMetadata={(e) => { const v = e.currentTarget; if (v.currentTime === 0) { try { v.currentTime = 0.1; } catch { /* not seekable yet */ } } }}
      onError={() => onFail?.()}
    />
  );
}

export default VideoPoster;
