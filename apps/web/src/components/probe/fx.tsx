import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
}

export function useInView<T extends Element>(once = true, rootMargin = "0px 0px 12% 0px") {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting);
        if (hit) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) setInView(false);
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [once, rootMargin]);
  return [ref, inView] as const;
}

/** Fades and lifts its children into place the first time they scroll into view. */
export function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className={cn("reveal", inView && "is-in", className)} style={{ "--reveal-delay": `${delay}ms` } as CSSProperties}>
      {children}
    </div>
  );
}

export function trackPointer(e: PointerEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
}

/** Card surface with a glow that follows the cursor. */
export function Spotlight({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div onPointerMove={trackPointer} className={cn("spotlight", className)}>
      {children}
    </div>
  );
}

/** Tilts gently toward the cursor. Mouse only, and off when reduced motion is on. */
export function Tilt({ children, max = 5, className }: { children: ReactNode; max?: number; className?: string }) {
  const inner = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (reduced || e.pointerType !== "mouse" || !inner.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    inner.current.style.transform = `rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg)`;
  };
  const leave = () => {
    if (inner.current) inner.current.style.transform = "";
  };
  return (
    <div onPointerMove={move} onPointerLeave={leave} className={className} style={{ perspective: "1400px" }}>
      <div ref={inner} className="transition-transform duration-300 ease-out will-change-transform">
        {children}
      </div>
    </div>
  );
}

/** Counts up to `value` the first time it scrolls into view. */
export function CountUp({ value, duration = 1100, className }: { value: number; duration?: number; className?: string }) {
  const [ref, inView] = useInView<HTMLSpanElement>();
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (!inView || reduced) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, reduced, value, duration]);
  return (
    <span ref={ref} className={cn("tabular", className)}>
      {shown.toLocaleString("en-US")}
    </span>
  );
}

/** Soft drifting colour fields behind a section. Purely decorative. */
export function Aurora({ className }: { className?: string }) {
  return (
    <div className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)} aria-hidden="true">
      <div className="absolute -left-[10%] -top-[30%] size-[46rem] animate-aurora-a rounded-full bg-primary/25 blur-[110px]" />
      <div className="absolute -right-[12%] -top-[20%] size-[40rem] animate-aurora-b rounded-full bg-aurora-2/20 blur-[110px]" />
      <div className="absolute left-[30%] top-[10%] size-[30rem] animate-aurora-a rounded-full bg-aurora-3/15 blur-[120px] [animation-delay:-6s]" />
    </div>
  );
}

/** Thin bar at the top of the page showing how far the visitor has scrolled. */
export function ScrollProgress() {
  const bar = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      if (bar.current) bar.current.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return <div ref={bar} className="absolute inset-x-0 bottom-0 h-px origin-left scale-x-0 bg-brand" aria-hidden="true" />;
}

/** Constellation of drifting points that link up near the cursor. Decorative. */
export function ParticleField({ className, count = 70 }: { className?: string; count?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    let w = 0;
    let h = 0;
    let frame = 0;
    let visible = true;
    const mouse = { x: -9999, y: -9999 };
    const pts = Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), vx: (Math.random() - 0.5) * 0.00035, vy: (Math.random() - 0.5) * 0.00035, r: 0.6 + Math.random() * 1.4 }));
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = parent.clientWidth;
      h = parent.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = () => {
      const color = getComputedStyle(canvas).color;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = color;
      ctx.strokeStyle = color;
      for (const p of pts) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.x < 0 || p.x > 1) p.vx *= -1;
        if (p.y < 0 || p.y > 1) p.vy *= -1;
        const px = p.x * w;
        const py = p.y * h;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(px, py, p.r, 0, Math.PI * 2);
        ctx.fill();
        const md = Math.hypot(px - mouse.x, py - mouse.y);
        if (md < 170) {
          ctx.globalAlpha = (1 - md / 170) * 0.55;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }
        for (const q of pts) {
          if (q === p) break;
          const d = Math.hypot(px - q.x * w, py - q.y * h);
          if (d < 110) {
            ctx.globalAlpha = (1 - d / 110) * 0.22;
            ctx.lineWidth = 0.6;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(q.x * w, q.y * h);
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    const loop = () => {
      if (visible) draw();
      frame = requestAnimationFrame(loop);
    };
    const onMove = (e: globalThis.PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
    };
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
    });
    resize();
    draw();
    io.observe(canvas);
    window.addEventListener("resize", resize);
    if (!reduced) {
      window.addEventListener("pointermove", onMove, { passive: true });
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
    };
  }, [count, reduced]);
  return <canvas ref={canvasRef} className={cn("pointer-events-none absolute inset-0 size-full text-primary", className)} aria-hidden="true" />;
}

/** Endless horizontal ticker. The second copy is hidden from assistive technology. */
export function Marquee({ children, reverse = false, paused = false, className }: { children: ReactNode; reverse?: boolean; paused?: boolean; className?: string }) {
  return (
    <div className={cn("overflow-hidden mask-[linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]", className)}>
      <div className={cn("flex w-max", reverse ? "animate-marquee-rev" : "animate-marquee", paused && "[animation-play-state:paused]")}>
        <div className="flex shrink-0 gap-3 pr-3">{children}</div>
        <div className="flex shrink-0 gap-3 pr-3" aria-hidden="true">{children}</div>
      </div>
    </div>
  );
}

/** Slowly twinkling star dust, like a quiet desktop home screen. Decorative. */
export function Starfield({ className, count = 90 }: { className?: string; count?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    const parent = canvas?.parentElement;
    if (!canvas || !ctx || !parent) return;
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const stars = Array.from({ length: count }, () => ({ x: rand(), y: Math.pow(rand(), 0.6), r: 0.4 + rand() * 1.1, phase: rand() * Math.PI * 2, speed: 0.4 + rand() * 1.2, drift: 0.004 + rand() * 0.01 }));
    let w = 0;
    let h = 0;
    let frame = 0;
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = parent.clientWidth;
      h = parent.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const draw = (now: number) => {
      const t = now / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(canvas).color;
      for (const s of stars) {
        const y = reduced ? s.y : (((s.y - t * s.drift) % 1) + 1) % 1;
        ctx.globalAlpha = (0.25 + 0.75 * Math.abs(Math.sin(s.phase + t * s.speed))) * (0.2 + 0.8 * y);
        ctx.beginPath();
        ctx.arc(s.x * w, y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (!reduced) frame = requestAnimationFrame(draw);
    };
    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) draw(0);
    });
    ro.observe(parent);
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [count, reduced]);
  return <canvas ref={canvasRef} className={cn("pointer-events-none absolute inset-0 size-full text-foreground", className)} aria-hidden="true" />;
}

/** Splits a line into words that blur into place one after another. */
export function Words({ text, start = 0, step = 70 }: { text: string; start?: number; step?: number }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <span key={`${word}-${i}`} className="word-in" style={{ "--d": `${start + i * step}ms` } as CSSProperties}>
          {word}&nbsp;
        </span>
      ))}
    </>
  );
}
