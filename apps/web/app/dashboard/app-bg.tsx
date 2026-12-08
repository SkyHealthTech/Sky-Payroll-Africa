"use client";
import { useEffect, useRef } from "react";

/**
 * In-app decorative background for Sky Payroll.
 * Renders a fixed layer with:
 *   - 4 coin ring clusters scattered across the viewport
 *     (main bottom-right with mouse parallax; 3 ghost clusters static)
 *   - "Give to Caesar.   Give to Paul." diagonal watermark text (parallax counter)
 *   - Slow-drifting golden particle dots (dust-mote effect)
 *
 * pointer-events: none on everything; never blocks clicks.
 */

// Ring group — reused for all four clusters
function RingCluster({ className }: { className?: string }) {
  return (
    <div className={`app-bg-rings ${className ?? ""}`}>
      <div className="app-bg-ring app-bg-ring-1" />
      <div className="app-bg-ring app-bg-ring-2" />
      <div className="app-bg-ring app-bg-ring-3" />
      <div className="app-bg-ring app-bg-ring-4" />
      <div className="app-bg-ring app-bg-ring-5" />
      <div className="app-bg-coin-glow" />
    </div>
  );
}

// Scattered golden dust particles — deterministic positions (no Math.random for SSR safety)
const PARTICLES = Array.from({ length: 18 }, (_, i) => ({
  id: i,
  left: `${5 + ((i * 37 + 11) % 90)}%`,
  delay: `${(i * 1.3) % 14}s`,
  duration: `${12 + (i * 1.7) % 10}s`,
  size: i % 3 === 0 ? 3 : i % 3 === 1 ? 2 : 4,
  opacity: 0.12 + (i % 5) * 0.04,
}));

export function AppBackground() {
  const ringsRef = useRef<HTMLDivElement>(null);
  const textRef  = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId: number;
    let rx = 0, ry = 0;
    let wx = 0, wy = 0;
    let targetRx = 0, targetRy = 0;
    let targetWx = 0, targetWy = 0;

    const applyXY = (nx: number, ny: number) => {
      targetRx = nx * 18;
      targetRy = ny * 11;
      targetWx = nx * -7;
      targetWy = ny * -4;
    };

    const onMove = (e: MouseEvent) => applyXY(
      (e.clientX / window.innerWidth  - 0.5) * 2,
      (e.clientY / window.innerHeight - 0.5) * 2,
    );

    const onTouch = (e: TouchEvent) => {
      if (!e.touches.length) return;
      applyXY(
        (e.touches[0].clientX / window.innerWidth  - 0.5) * 2,
        (e.touches[0].clientY / window.innerHeight - 0.5) * 2,
      );
    };

    const tick = () => {
      const EASE = 0.055;
      rx += (targetRx - rx) * EASE;
      ry += (targetRy - ry) * EASE;
      wx += (targetWx - wx) * EASE;
      wy += (targetWy - wy) * EASE;

      if (ringsRef.current)
        ringsRef.current.style.transform = `translate(${rx.toFixed(2)}px, ${ry.toFixed(2)}px)`;
      if (textRef.current)
        textRef.current.style.transform =
          `rotate(-14deg) translate(${wx.toFixed(2)}px, ${wy.toFixed(2)}px)`;

      rafId = requestAnimationFrame(tick);
    };

    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    rafId = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchmove", onTouch);
      cancelAnimationFrame(rafId);
    };
  }, []);

  // Repeat enough times to fill the widest viewport even after -14deg rotation
  const unit = "Give to Caesar.    Give to Paul.    ";
  const taglineRow = unit.repeat(10);

  return (
    <div className="app-bg-wrap" aria-hidden="true">

      {/* ── Diagonal tagline watermark (behind everything) ── */}
      <div className="app-bg-text" ref={textRef}>
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i}>{taglineRow}</span>
        ))}
      </div>

      {/* ── Main coin cluster — bottom-right, mouse parallax ── */}
      <div
        ref={ringsRef}
        style={{
          position: "absolute", right: -60, bottom: -40,
          width: 310, height: 310, willChange: "transform",
        }}
      >
        <div className="app-bg-ring app-bg-ring-1" />
        <div className="app-bg-ring app-bg-ring-2" />
        <div className="app-bg-ring app-bg-ring-3" />
        <div className="app-bg-ring app-bg-ring-4" />
        <div className="app-bg-ring app-bg-ring-5" />
        <div className="app-bg-coin-glow" />
      </div>

      {/* ── Ghost clusters ── */}
      <RingCluster className="app-bg-rings--tl" />
      <RingCluster className="app-bg-rings--tr" />
      <RingCluster className="app-bg-rings--cl" />

      {/* ── Drifting golden dust particles ── */}
      <div className="app-bg-particles">
        {PARTICLES.map(p => (
          <span
            key={p.id}
            className="app-bg-particle"
            style={{
              left: p.left,
              width: p.size,
              height: p.size,
              opacity: p.opacity,
              animationDelay: p.delay,
              animationDuration: p.duration,
            }}
          />
        ))}
      </div>
    </div>
  );
}
