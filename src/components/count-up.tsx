import { useEffect, useRef, useState } from "react";

/** Splits "₹150Cr+" into prefix "₹", number 150 and suffix "Cr+". */
export function splitStat(value: string) {
  const match = value.match(/^(\D*)(\d+(?:\.\d+)?)(.*)$/);
  if (!match) return null;
  const [, prefix = "", digits = "0", suffix = ""] = match;
  return { prefix, target: Number(digits), decimals: digits.split(".")[1]?.length ?? 0, suffix };
}

/**
 * Shows the final figure on first paint, then counts from zero to it quickly
 * once the number scrolls into view (skipped for reduced-motion users).
 */
export function CountUp({ value, duration = 1200 }: { value: string; duration?: number }) {
  const parts = splitStat(value);
  const ref = useRef<HTMLSpanElement>(null);
  const [current, setCurrent] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!parts || !el) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    setCurrent(0);
    let frame = 0;
    const run = () => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        setCurrent(parts.target * eased);
        if (t < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { observer.disconnect(); run(); }
    }, { threshold: 0.3 });
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);

  if (!parts) return <>{value}</>;
  const shown = current === null ? value : `${parts.prefix}${current.toFixed(parts.decimals)}${parts.suffix}`;
  return (
    <span ref={ref} className="inline-grid tabular-nums" aria-label={value}>
      <span className="invisible col-start-1 row-start-1" aria-hidden="true">{value}</span>
      <span className="col-start-1 row-start-1" aria-hidden="true">{shown}</span>
    </span>
  );
}
