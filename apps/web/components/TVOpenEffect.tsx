'use client';

/**
 * TVOpenEffect — wraps the app shell and plays a CRT power-on animation
 * when the component mounts (i.e. right after the user logs in and the
 * dashboard renders for the first time).
 *
 * Self-contained: the keyframe CSS lives inside this component, so
 * no separate stylesheet is needed.
 */
import { useEffect, useRef } from 'react';

export function TVOpenEffect({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Double rAF ensures the browser has painted the collapsed state once
    // before we trigger the animation — gives the phosphor-line frame its moment.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.classList.add('sky-tv-go');
      });
    });
  }, []);

  return (
    <>
      <style>{`
        @keyframes sky-tv-open {
          0%   { clip-path: inset(50% 0 50% 0); filter: brightness(4) saturate(0); }
          8%   { clip-path: inset(49.4% 0 49.4% 0); filter: brightness(6) saturate(0.15); }
          18%  { clip-path: inset(49.4% 0 49.4% 0); filter: brightness(2.5) saturate(0.5); }
          55%  { clip-path: inset(7% 0 7% 0); filter: brightness(1.1) saturate(1); }
          100% { clip-path: inset(0% 0 0% 0); filter: brightness(1) saturate(1); }
        }
        .sky-tv-wrap {
          clip-path: inset(50% 0 50% 0);
          will-change: clip-path, filter;
        }
        .sky-tv-wrap.sky-tv-go {
          animation: sky-tv-open 0.85s cubic-bezier(0.4, 0, 0.2, 1) forwards;
        }
      `}</style>
      <div ref={ref} className="sky-tv-wrap" style={{ minHeight: '100dvh' }}>
        {children}
      </div>
    </>
  );
}
