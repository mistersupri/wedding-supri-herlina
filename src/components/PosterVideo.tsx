import React, { useEffect, useRef, useState } from 'react';

/**
 * A video with its cover photo underneath. On a slow connection the photo is what the guest sees while the
 * video buffers; once the first frame is really playing the video fades in over it. Pass the same props a
 * <video> takes; `poster` is the cover photo, `fit` the object-fit of both.
 */
export const PosterVideo = React.forwardRef<HTMLVideoElement, React.VideoHTMLAttributes<HTMLVideoElement> & { poster?: string }>(
  ({ poster, className, style, onPlaying, onLoadedData, onError, ...rest }, ref) => {
    const inner = useRef<HTMLVideoElement | null>(null);
    const [shown, setShown] = useState(false);

    useEffect(() => {
      const v = inner.current;
      // Already decoded (cached video, or remounted): no need to wait.
      if (v && v.readyState >= 3 && !v.paused) setShown(true);
    }, []);

    const set = (el: HTMLVideoElement | null) => {
      inner.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) (ref as React.MutableRefObject<HTMLVideoElement | null>).current = el;
    };

    return (
      <>
        {poster && <img src={poster} alt="" aria-hidden="true" decoding="async" fetchPriority="high" referrerPolicy="no-referrer" className={className} style={style} />}
        <video
          {...rest}
          ref={set}
          className={className}
          style={{ ...style, ...(poster ? { position: 'absolute', inset: 0, opacity: shown ? 1 : 0, transition: 'opacity 0.5s ease' } : null) }}
          onPlaying={(e) => {
            setShown(true);
            onPlaying?.(e);
          }}
          onError={(e) => {
            // Broken or blocked video: keep the cover photo up instead of a blank screen.
            setShown(false);
            onError?.(e);
          }}
          onLoadedData={(e) => {
            if (!e.currentTarget.paused) setShown(true);
            onLoadedData?.(e);
          }}
        />
      </>
    );
  },
);
PosterVideo.displayName = 'PosterVideo';
