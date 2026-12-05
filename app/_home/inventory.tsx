"use client";

import { useEffect, useRef, useState } from "react";

export function Inventory({ items }: { items: [string, number][] }) {
  const meters = useRef<HTMLDListElement>(null);
  const [fraction, setFraction] = useState(1);
  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;
    let frame = 0;
    setFraction(0);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      function tick(now: number) {
        const t = Math.min(1, (now - start) / 920);
        setFraction(1 - (1 - t) ** 3);
        if (t < 1) frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    });
    observer.observe(meters.current!);
    const finish = () => { observer.disconnect(); cancelAnimationFrame(frame); setFraction(1); };
    motion.addEventListener("change", finish);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); motion.removeEventListener("change", finish); };
  }, []);
  return <dl ref={meters}>{items.map(([label, value]) => <div key={label}>
    <dt>{label}</dt><dd aria-label={String(value)}>{String(Math.round(value * fraction)).padStart(2, "0")}</dd>
  </div>)}</dl>;
}
