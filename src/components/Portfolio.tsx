'use client';

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import Image from 'next/image';
import type { RefObject } from 'react';
import type { CSSProperties, ReactNode, SVGProps } from 'react';
import { animate, onScroll, stagger } from 'animejs';
import type { JSAnimation, ScrollObserver } from 'animejs';
import { DEFAULT_PROFILE, LANYARD_IMAGE_PREFIX } from '@/lib/profile';
import { GITHUB_PROJECTS, WORLD_IMAGE_PREFIX, resolveWorldSection, visibleWorldScenes } from '@/lib/github-projects';
import type { GithubProject, ResolvedWorldSection, VisibleWorldScene } from '@/lib/github-projects';
import type { Profile } from '@/lib/profile';
import PhysicsWrapper from '@/components/PhysicsWrapper';
import ScrollHero from '@/components/ScrollHero';
import { useI18n, LocText, LANG_OPTIONS } from '@/lib/i18n';
import type { I18n, UiKey } from '@/lib/i18n';

const NAV: { label: string; key: UiKey; href: string }[] = [
  { label: 'About', key: 'nav.about', href: '#about' },
  { label: 'Skills', key: 'nav.skills', href: '#skills' },
  { label: 'Activity', key: 'nav.activity', href: '#contributions' },
  { label: 'Certificates', key: 'nav.certificates', href: '#certificates' },
  { label: 'Work', key: 'nav.work', href: '#projects' },
  { label: 'Journey', key: 'nav.journey', href: '#story' },
  { label: 'Contact', key: 'nav.contact', href: '#contact' },
];

const MARQUEE_ITEMS = [
  'IT Support',
  'Network Administration',
  'Next.js',
  'TypeScript',
  'Python',
  'Tailwind CSS',
  'Docker',
  'Linux',
  'PostgreSQL',
  'System Maintenance',
];

const SKILLS = [
  {
    group: { en: 'Infrastructure', id: 'Infrastruktur' },
    icon: <LayersIcon className="w-5 h-5" />,
    items: [{ en: 'IT Support & Troubleshooting', id: 'Dukungan IT & Pemecahan Masalah' }, { en: 'Network Administration', id: 'Administrasi Jaringan' }, { en: 'System Maintenance', id: 'Perawatan Sistem' }, { en: 'Hardware Diagnostics', id: 'Diagnostik Perangkat Keras' }],
  },
  {
    group: { en: 'Languages', id: 'Bahasa Pemrograman' },
    icon: <CodeIcon className="w-5 h-5" />,
    items: ['Next.js / TypeScript', 'JavaScript', 'Python', 'HTML / CSS', 'Tailwind CSS'],
  },
  {
    group: { en: 'Tools', id: 'Alat' },
    icon: <WrenchIcon className="w-5 h-5" />,
    items: ['Git / GitHub', 'Docker', 'Linux / Windows Server', 'PostgreSQL / MySQL'],
  },
];

const STATS = [
  { to: 6, suffix: '+', label: 'Years in IT' },
  { to: 13, suffix: '+', label: 'Projects shipped' },
  { to: 14, suffix: '+', label: 'Technologies' },
  { to: 24, suffix: '/7', label: 'Support uptime' },
];

function useReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    () => false
  );
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const clampTo = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Runs `callback` at most once per animation frame while the page scrolls or resizes. */
function useScrollFrame(callback: () => void, enabled: boolean) {
  const callbackRef = useRef(callback);
  useEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    if (!enabled) return;
    let raf = 0;
    const run = () => {
      raf = 0;
      callbackRef.current();
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(run);
    };
    run();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      cancelAnimationFrame(raf);
      callbackRef.current(); // settle on the final scroll position when switched off
    };
  }, [enabled]);
}

/** True while the element is within `margin` of the viewport, so scroll effects can sleep elsewhere. */
function useNearViewport(ref: RefObject<Element | null>, margin = '40% 0px') {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: margin });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, margin]);
  return near;
}

/**
 * Springy cursor trail shown only while the loader is on screen (own implementation of the
 * smooth-cursor idea: a spring chain that tapers, thins over interactive elements, squashes
 * while pressed, and glows at the head). Fine pointers only; unmounts with the loader.
 */
function LoaderCursorTrail() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Mount after hydration so reduced-motion users never get the canvas in the DOM at all.
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);

  useEffect(() => {
    if (!mounted) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--color-active').trim() || '#c6ff33';
    const hex = accent.replace('#', '');
    const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) || 0);
    const rgba = (a: number) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;

    const POINTS = 48;
    const points = Array.from({ length: POINTS }, () => ({ x: -100, y: -100, vx: 0, vy: 0 }));
    const pointer = { x: -100, y: -100, seen: false, down: false, interactive: false };
    let widthScale = 1;
    let widthVel = 0;
    let raf = 0;
    let running = false;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(canvas.clientWidth * dpr);
      canvas.height = Math.round(canvas.clientHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const step = (now: number) => {
      raf = 0;
      if (document.hidden) { running = false; return; }
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000 || 0.016));
      last = now;

      // Width eases toward thin-over-interactive / squashed-while-pressed, springing back after.
      const targetScale = pointer.down ? 0.55 : pointer.interactive ? 0.45 : 1;
      widthVel += (targetScale - widthScale) * 320 * dt;
      widthVel *= Math.exp(-16 * dt);
      widthScale += widthVel * dt;

      // Spring chain: head chases the pointer, each point chases the one before it.
      for (let s = 0; s < 2; s++) {
        const h = dt / 2;
        for (let i = 0; i < POINTS; i++) {
          const p = points[i];
          const t = i === 0 ? pointer : points[i - 1];
          const stiffness = i === 0 ? 420 : 300 - (i / POINTS) * 130;
          p.vx += (t.x - p.x) * stiffness * h;
          p.vy += (t.y - p.y) * stiffness * h;
          const damp = Math.exp(-(i === 0 ? 26 : 20) * h);
          p.vx *= damp;
          p.vy *= damp;
          p.x += p.vx * h;
          p.y += p.vy * h;
        }
      }

      const w = canvas.clientWidth;
      const hgt = canvas.clientHeight;
      ctx.clearRect(0, 0, w, hgt);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const maxWidth = 15 * widthScale;
      // Layered tapered ribbons (glow, body, core) drawn as one filled path each,
      // so the trail stays continuous instead of beading at segment joints.
      for (const [mult, alpha] of [[2.4, 0.07], [1, 0.3], [0.42, 0.85]] as const) {
        const left: [number, number][] = [];
        const right: [number, number][] = [];
        for (let i = 0; i < POINTS; i++) {
          const p = points[i];
          const q = points[Math.min(POINTS - 1, i + 1)];
          const o = points[Math.max(0, i - 1)];
          let dx = o.x - q.x;
          let dy = o.y - q.y;
          const len = Math.hypot(dx, dy) || 1;
          dx /= len; dy /= len;
          const half = (maxWidth * mult * (1 - i / POINTS)) / 2;
          left.push([p.x - dy * half, p.y + dx * half]);
          right.push([p.x + dy * half, p.y - dx * half]);
        }
        ctx.fillStyle = rgba(alpha);
        ctx.beginPath();
        ctx.moveTo(left[0][0], left[0][1]);
        for (let i = 1; i < POINTS; i++) ctx.lineTo(left[i][0], left[i][1]);
        for (let i = POINTS - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
        ctx.closePath();
        ctx.fill();
      }
      // Head glow.
      const head = points[0];
      const glow = ctx.createRadialGradient(head.x, head.y, 0, head.x, head.y, 34 * widthScale);
      glow.addColorStop(0, rgba(0.35));
      glow.addColorStop(1, rgba(0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(head.x, head.y, 34 * widthScale, 0, Math.PI * 2);
      ctx.fill();

      raf = requestAnimationFrame(step);
    };

    const start = () => {
      if (running || document.hidden) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(step);
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      if (!pointer.seen) {
        pointer.seen = true;
        for (const p of points) { p.x = event.clientX; p.y = event.clientY; p.vx = 0; p.vy = 0; }
      }
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      const el = event.target instanceof Element ? event.target : null;
      pointer.interactive = !!el?.closest('a, button, [role="button"], input, select, textarea, label');
      start();
    };
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || event.pointerType === 'pen') pointer.down = true;
    };
    const onUp = () => { pointer.down = false; };
    const onVisibility = () => { if (!document.hidden && pointer.seen) start(); };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [mounted]);

  if (!mounted) return null;
  return <canvas ref={canvasRef} aria-hidden="true" data-loader-trail className="pointer-events-none absolute inset-0 z-[5] h-full w-full" />;
}

function CinematicLoader({ reduced, profile, onComplete, lang }: { reduced: boolean; profile: Profile; onComplete: () => void; lang: string }) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    let live = true;
    let raf = 0;
    let value = 0;
    let resourcesReady = false;
    let finishing = false;
    const started = performance.now();
    const minimum = reduced ? 180 : 750;
    const fontsReady = 'fonts' in document ? document.fonts.ready.then(() => undefined) : Promise.resolve();
    fontsReady.then(() => { resourcesReady = true; }, () => { resourcesReady = true; });

    const onPointerMove = (event: PointerEvent) => {
      if (reduced) return;
      overlay.style.setProperty('--loader-x', `${event.clientX}px`);
      overlay.style.setProperty('--loader-y', `${event.clientY}px`);
      overlay.style.setProperty('--loader-shift-x', `${((event.clientX / window.innerWidth) - 0.5) * 18}px`);
      overlay.style.setProperty('--loader-shift-y', `${((event.clientY / window.innerHeight) - 0.5) * 18}px`);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const finish = () => {
      if (!live || finishing) return;
      finishing = true;
      cancelAnimationFrame(raf);
      setProgress(100);
      if (reduced) {
        document.body.style.overflow = previousOverflow;
        onComplete();
        return;
      }
      animate(overlay.querySelectorAll<HTMLElement>('[data-loader-piece]'), {
        opacity: [1, 0],
        translateY: [0, -32],
        duration: 480,
        delay: stagger(45),
        ease: 'inQuad',
      });
      animate(overlay, {
        translateY: ['0%', '-105%'],
        duration: 1050,
        delay: 260,
        ease: 'inOutExpo',
        onComplete: () => {
          if (!live) return;
          document.body.style.overflow = previousOverflow;
          onComplete();
        },
      });
    };

    const tick = (now: number) => {
      if (!live) return;
      const elapsed = now - started;
      const everythingReady = resourcesReady;
      const ceiling = everythingReady ? 100 : 92;
      const target = Math.min(ceiling, (elapsed / minimum) * 100);
      value += (target - value) * 0.085;
      if (everythingReady && elapsed >= minimum) value += (100 - value) * 0.18;
      setProgress(Math.min(99, Math.floor(value)));
      if (everythingReady && elapsed >= minimum && value > 97.8) finish();
      else raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const failsafe = window.setTimeout(() => {
      resourcesReady = true;
      finish();
    }, 3200);

    return () => {
      live = false;
      cancelAnimationFrame(raf);
      clearTimeout(failsafe);
      window.removeEventListener('pointermove', onPointerMove);
      document.body.style.overflow = previousOverflow;
    };
  }, [onComplete, reduced]);

  return (
    <div ref={overlayRef} className="cinematic-loader fixed inset-0 z-[100] overflow-hidden bg-surface-dim text-cotton" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Loading portfolio">
      <div className="loader-grid absolute inset-0" aria-hidden="true" />
      <div className="loader-cursor-glow" aria-hidden="true" />
      {!reduced && <LoaderCursorTrail />}
      <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-10">
        <div data-loader-piece className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[.22em] text-on-surface-variant">
          <span>{profile.shortName.toUpperCase()} / PORTFOLIO</span><span>{profile.locationShort.toUpperCase()}</span>
        </div>
        <div className="loader-center mx-auto w-full max-w-6xl">
          <p data-loader-piece className="mb-5 font-mono text-[10px] font-bold tracking-[.26em] text-cyan sm:text-xs"><LocText idText="MENYIAPKAN PENGALAMAN ANDA" enText="CRAFTING YOUR EXPERIENCE" lang={lang} /></p>
          <div data-loader-piece className="loader-signal relative">
            <div className="loader-signal-ring loader-signal-ring-a" aria-hidden="true" />
            <div className="loader-signal-ring loader-signal-ring-b" aria-hidden="true" />
            <div className="loader-monogram" aria-hidden="true"><span>M</span><i>H</i></div>
            <span className="loader-chip loader-chip-a">DESIGN</span>
            <span className="loader-chip loader-chip-b">CODE</span>
            <span className="loader-chip loader-chip-c">SYSTEMS</span>
          </div>
          <div data-loader-piece className="mt-2 flex items-end justify-between gap-5">
            <p className="max-w-xs font-mono text-[9px] font-bold leading-relaxed tracking-[.18em] text-on-surface-variant sm:text-[10px]">{lang === 'id' ? <>GERAKKAN KURSOR<br />ANTARMUKA SEDANG MENDENGARKAN</> : <>MOVE YOUR CURSOR<br />THE INTERFACE IS LISTENING</>}</p>
            <div className="text-right">
              <p className="mb-1 font-mono text-[9px] font-bold tracking-[.22em] text-on-surface-variant">{lang === 'id' ? 'MEMUAT' : 'LOADING'}</p>
              <div className="font-display text-[clamp(3.6rem,10vw,8rem)] font-black leading-[.72] tracking-[-.07em] tabular-nums">{String(progress).padStart(2, '0')}<span className="text-[.3em] text-yellow">%</span></div>
            </div>
          </div>
          <div data-loader-piece className="mt-7 h-2 overflow-hidden rounded-full border-2 border-ink bg-cotton shadow-[4px_5px_0_var(--color-ink)]">
            <div className="h-full origin-left bg-lime transition-transform duration-100" style={{ transform: `scaleX(${progress / 100})` }} />
          </div>
        </div>
        <div data-loader-piece className="flex items-center justify-between font-mono text-[10px] font-bold tracking-[.16em] text-on-surface-variant">
          <span>IT SUPPORT × FULL-STACK</span><span className="flex items-center gap-2 text-active"><i className="loader-status-dot" /> <LocText idText="SISTEM ONLINE" enText="SYSTEMS ONLINE" lang={lang} /></span>
        </div>
      </div>
    </div>
  );
}

// ponytail: tiny Lenis-style lerp on fine pointers; native scroll elsewhere. Rung 5 — no new dep.
function SmoothScroll() {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !window.matchMedia('(pointer: fine)').matches) return;
    const html = document.documentElement;
    html.style.scrollBehavior = 'auto';
    let target = window.scrollY;
    let cur = window.scrollY;
    let raf = 0;
    let running = false;

    let lastFrame = 0;
    // Frame-rate independent ease (≈ the old 0.12-per-frame feel at 60Hz, same on 120/144Hz screens).
    const tick = (now: number) => {
      running = false;
      const dt = lastFrame ? Math.min(64, now - lastFrame) : 16.7;
      lastFrame = now;
      cur += (target - cur) * (1 - Math.exp(-dt / 130));
      if (Math.abs(target - cur) < 0.4) cur = target;
      window.scrollTo(0, cur);
      if (Math.abs(target - cur) > 0.4) {
        running = true;
        raf = requestAnimationFrame(tick);
      } else {
        lastFrame = 0;
      }
    };
    const start = () => {
      if (!running) {
        running = true;
        raf = requestAnimationFrame(tick);
      }
    };
    const onWheel = (e: WheelEvent) => {
      // Leave pinch/ctrl-zoom and sideways gestures to the browser.
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      // Firefox reports wheel notches in lines (deltaMode 1), not pixels.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const max = html.scrollHeight - window.innerHeight;
      target = Math.min(max, Math.max(0, target + e.deltaY * unit));
      start();
    };
    const onNativeScroll = () => {
      if (!running) {
        target = window.scrollY;
        cur = window.scrollY;
        return;
      }
      // A scroll we didn't cause (scrollTo, keyboard, scrollbar drag): yield to it instead of fighting.
      if (Math.abs(window.scrollY - cur) > 2) {
        cancelAnimationFrame(raf);
        running = false;
        lastFrame = 0;
        target = window.scrollY;
        cur = window.scrollY;
      }
    };
    const onAnchorClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest('a[href^="#"]');
      if (!a) return;
      const href = a.getAttribute('href')!;
      const el = document.querySelector(href);
      if (!el) return;
      e.preventDefault();
      const offset = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
      target = Math.max(0, el.getBoundingClientRect().top + window.scrollY - offset);
      start();
    };

    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('scroll', onNativeScroll, { passive: true });
    window.addEventListener('click', onAnchorClick, { capture: true });
    return () => {
      html.style.scrollBehavior = '';
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onNativeScroll);
      window.removeEventListener('click', onAnchorClick, { capture: true } as EventListenerOptions);
      cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return null;
}

function ScrollMomentum() {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return;
    /* Transform the two orbs directly: a CSS variable on <html>
       changed every frame invalidates styles across the document. */
    const orbs = document.querySelectorAll<HTMLElement>('.ambient-orb');
    let last = window.scrollY;
    let velocity = 0;
    let raf = 0;
    const frame = () => {
      velocity *= 0.86;
      orbs.forEach((orb, i) => {
        orb.style.transform = `translate3d(0, ${(velocity * (i === 0 ? 1.6 : -1.2)).toFixed(2)}px, 0)`;
      });
      if (Math.abs(velocity) > 0.02) raf = requestAnimationFrame(frame);
      else raf = 0;
    };
    const onScroll = () => {
      const next = window.scrollY;
      velocity = Math.max(-12, Math.min(12, velocity + (next - last) * 0.16));
      last = next;
      if (!raf) raf = requestAnimationFrame(frame);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      orbs.forEach((orb) => { orb.style.transform = ''; });
    };
  }, [reduced]);

  return null;
}

function Tilt({
  children,
  className,
  max = 9,
}: {
  children: ReactNode;
  className?: string;
  max?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced || window.matchMedia('(hover: none)').matches) return;
    let raf = 0;
    const cur = { x: 0, y: 0 };
    const goal = { x: 0, y: 0 };
    const loop = () => {
      raf = 0;
      cur.x += (goal.x - cur.x) * 0.14;
      cur.y += (goal.y - cur.y) * 0.14;
      el.style.transform = `perspective(900px) rotateX(${cur.x.toFixed(2)}deg) rotateY(${cur.y.toFixed(2)}deg)`;
      if (Math.abs(goal.x - cur.x) > 0.05 || Math.abs(goal.y - cur.y) > 0.05) {
        raf = requestAnimationFrame(loop);
      }
    };
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      goal.x = -((e.clientY - r.top) / r.height - 0.5) * max;
      goal.y = ((e.clientX - r.left) / r.width - 0.5) * max;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const onLeave = () => {
      goal.x = 0;
      goal.y = 0;
      if (!raf) raf = requestAnimationFrame(loop);
    };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
      cancelAnimationFrame(raf);
    };
  }, [max, reduced]);

  return (
    <div ref={ref} className={className} style={{ willChange: 'transform' }}>
      {children}
    </div>
  );
}

function SplitWords({
  text,
  className,
  gradientWords = [],
  delay = 0,
}: {
  text: string;
  className?: string;
  gradientWords?: string[];
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const spans = Array.from(el.querySelectorAll<HTMLElement>('[data-w]'));
    if (reduced) {
      spans.forEach((s) => {
        s.style.opacity = '1';
        s.style.transform = 'none';
      });
      return;
    }
    let anim: JSAnimation | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !anim) {
          anim = animate(spans, {
            opacity: [0, 1],
            translateY: ['110%', '0%'],
            duration: 900,
            delay: stagger(40, { start: delay }),
            ease: 'outExpo',
          });
          io.disconnect();
        }
      },
      { threshold: 0.4 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.pause();
    };
  }, [delay, reduced]);

  const clean = (w: string) => w.replace(/[^a-zA-Z0-9'-]/g, '');

  return (
    <span ref={ref} className={className} aria-label={text} role="text">
      {text.split(' ').map((w, i) => (
        <span key={i} className="inline-block overflow-hidden align-bottom pb-[0.08em] -mb-[0.08em]">
          <span
            data-w
            aria-hidden="true"
            className={`inline-block will-change-transform ${
              gradientWords.includes(clean(w)) ? 'text-gradient' : ''
            }`}
          >
            {w}
            {'\u00A0'}
          </span>
        </span>
      ))}
    </span>
  );
}

function Reveal({
  children,
  className,
  delay = 0,
  y = 48,
  style,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.style.opacity = '1';
      return;
    }
    let anim: JSAnimation | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        anim?.pause();
        if (entry.isIntersecting) {
          anim = animate(el, {
            opacity: 1,
            translateY: 0,
            duration: 1000,
            delay,
            ease: 'outExpo',
          });
        } else {
          anim = animate(el, {
            opacity: 0,
            translateY: entry.boundingClientRect.top < 0 ? -y * 0.45 : y * 0.65,
            duration: 520,
            delay: 0,
            ease: 'inOutQuad',
          });
        }
      },
      { threshold: 0, rootMargin: '-7% 0px -7% 0px' }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.pause();
    };
  }, [delay, y, reduced]);

  return (
    <div ref={ref} className={className} style={{ opacity: 0, ...style }}>
      {children}
    </div>
  );
}

function RevealGroup({
  children,
  className,
  y = 48,
  staggerMs = 90,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  y?: number;
  staggerMs?: number;
  delay?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const items = Array.from(el.children).filter((c) =>
      (c as HTMLElement).classList.contains('reveal-item')
    );
    if (reduced) {
      items.forEach((c) => {
        (c as HTMLElement).style.opacity = '1';
      });
      return;
    }
    if (!items.length) return;
    let anim: JSAnimation | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        anim?.pause();
        if (entry.isIntersecting) {
          anim = animate(items, {
            opacity: 1,
            translateY: 0,
            duration: 900,
            delay: stagger(staggerMs, { start: delay }),
            ease: 'outExpo',
          });
        } else {
          anim = animate(items, {
            opacity: 0,
            translateY: entry.boundingClientRect.top < 0 ? -y * 0.35 : y * 0.5,
            duration: 450,
            delay: stagger(25),
            ease: 'inOutQuad',
          });
        }
      },
      { threshold: 0, rootMargin: '-6% 0px -6% 0px' }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.pause();
    };
  }, [y, staggerMs, delay, reduced]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

function Magnetic({
  children,
  className,
  strength = 0.35,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(hover: none)').matches) return;
    let ax: JSAnimation | null = null;
    let ay: JSAnimation | null = null;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) * strength;
      const y = (e.clientY - (r.top + r.height / 2)) * strength;
      ax?.pause();
      ay?.pause();
      ax = animate(el, { translateX: x, duration: 500, ease: 'outQuad' });
      ay = animate(el, { translateY: y, duration: 500, ease: 'outQuad' });
    };
    const onLeave = () => {
      ax?.pause();
      ay?.pause();
      ax = animate(el, { translateX: 0, duration: 800, ease: 'outElastic' });
      ay = animate(el, { translateY: 0, duration: 800, ease: 'outElastic' });
    };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
      ax?.pause();
      ay?.pause();
    };
  }, [strength]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

function Counter({
  to,
  suffix = '',
  decimals = 0,
  duration = 1800,
}: {
  to: number;
  suffix?: string;
  decimals?: number;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) {
      el.textContent = to.toFixed(decimals) + suffix;
      return;
    }
    const obj = { v: 0 };
    let anim: JSAnimation | null = null;
    let started = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting || started) return;
        started = true;
        anim = animate(obj, {
          v: to,
          duration,
          ease: 'outExpo',
          onUpdate: () => {
            el.textContent = obj.v.toFixed(decimals) + suffix;
          },
        });
        io.disconnect();
      },
      { threshold: 0.5 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.pause();
    };
  }, [to, suffix, decimals, duration, reduced]);

  return <span ref={ref}>0</span>;
}

function RoleRotator({ roles }: { roles: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced) return;
    let i = 0;
    let anim: JSAnimation | null = null;
    const id = setInterval(() => {
      const next = roles[(i + 1) % roles.length];
      anim?.pause();
      anim = animate(el, {
        opacity: [1, 0],
        translateY: [0, -12],
        duration: 300,
        ease: 'inQuad',
        onComplete: () => {
          el.textContent = next;
          anim = animate(el, {
            opacity: [0, 1],
            translateY: [12, 0],
            duration: 500,
            ease: 'outExpo',
          });
        },
      });
      i++;
    }, 3000);
    return () => {
      clearInterval(id);
      anim?.pause();
    };
  }, [roles, reduced]);

  return <span ref={ref}>{roles[0]}</span>;
}

function Marquee({ items }: { items: string[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    if (reduced) return;
    const anim = animate(track, {
      translateX: ['0%', '-50%'],
      duration: 28000,
      ease: 'linear',
      loop: true,
    });
    return () => {
      anim.pause();
    };
  }, [reduced]);

  const row = [...items, ...items];

  return (
    <div
      className="relative border-y border-line-strong py-5 overflow-hidden mask-x select-none"
      aria-hidden="true"
    >
      <div ref={trackRef} className="flex w-max">
        {row.map((item, i) => (
          <span
            key={`${item}-${i}`}
            className="flex items-center gap-8 pr-8 text-sm sm:text-base font-medium text-on-surface-variant/80 whitespace-nowrap"
          >
            {item}
            <span className="w-1.5 h-1.5 rounded-full bg-primary-container/70" />
          </span>
        ))}
      </div>
    </div>
  );
}

function SmartImage({
  src,
  alt,
  className,
  fallback,
  loading = 'lazy',
}: {
  src: string;
  alt: string;
  className?: string;
  fallback?: ReactNode;
  loading?: 'lazy' | 'eager';
}) {
  const [loadedSrc, setLoadedSrc] = useState('');
  const [failedSrc, setFailedSrc] = useState('');
  const status = failedSrc === src ? 'error' : loadedSrc === src ? 'ok' : 'loading';

  if (status === 'error' && fallback) {
    return <>{fallback}</>;
  }
  return (
    <div className={`${className ?? ''} ${status === 'loading' ? 'image-skeleton' : ''}`}>
      {/* Runtime GitHub proxy URLs are not static Next image assets; keep them browser-native. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading={loading}
        decoding="async"
        onLoad={() => setLoadedSrc(src)}
        onError={() => setFailedSrc(src)}
        className="absolute inset-0 h-full w-full object-cover image-loaded"
      />
    </div>
  );
}

function CursorSpotlight({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || window.matchMedia('(hover: none)').matches) return;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty('--spot-x', `${e.clientX - r.left}px`);
      el.style.setProperty('--spot-y', `${e.clientY - r.top}px`);
    };
    el.addEventListener('mousemove', onMove);
    return () => el.removeEventListener('mousemove', onMove);
  }, [reduced]);

  return (
    <div ref={ref} className={`spotlight-card ${className ?? ''}`}>
      {children}
    </div>
  );
}

function FlipText({
  text,
  className,
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    const chars = Array.from(el.querySelectorAll<HTMLElement>('[data-flip]'));
    let anim: JSAnimation | null = null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !anim) {
          anim = animate(chars, {
            rotateX: [90, 0],
            opacity: [0, 1],
            duration: 700,
            delay: stagger(22, { start: delay }),
            ease: 'outExpo',
          });
          io.disconnect();
        }
      },
      { threshold: 0.3 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      anim?.pause();
    };
  }, [delay, reduced]);

  return (
    <span ref={ref} className={className} aria-label={text} role="text">
      {text.split(' ').map((word, wi) => (
        <span key={wi} className="inline-block whitespace-nowrap">
          {word.split('').map((ch, i) => (
            <span
              key={i}
              className="inline-block overflow-hidden"
              style={{ perspective: '600px' }}
            >
              <span
                data-flip
                aria-hidden="true"
                className="inline-block will-change-transform"
                style={{ opacity: reduced ? 1 : 0, transformOrigin: 'bottom' }}
              >
                {ch}
              </span>
            </span>
          ))}
          {wi < text.split(' ').length - 1 ? '\u00A0' : null}
        </span>
      ))}
    </span>
  );
}

function AnimatedRays({ className }: { className?: string }) {
  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden opacity-40 ${className ?? ''}`}
      aria-hidden="true"
      style={{
        background:
          'conic-gradient(from 180deg at 50% 50%, transparent 0deg, color-mix(in srgb, var(--color-primary-container) 18%, transparent) 15deg, transparent 30deg, color-mix(in srgb, var(--color-secondary) 14%, transparent) 45deg, transparent 60deg, color-mix(in srgb, var(--color-primary-container) 18%, transparent) 75deg, transparent 90deg, color-mix(in srgb, var(--color-secondary) 14%, transparent) 105deg, transparent 120deg)',
        animation: 'rays-spin 28s linear infinite',
        maskImage: 'radial-gradient(ellipse 65% 65% at 50% 50%, #000 25%, transparent 70%)',
        WebkitMaskImage: 'radial-gradient(ellipse 65% 65% at 50% 50%, #000 25%, transparent 70%)',
      }}
    />
  );
}

function SectionHeading({
  index,
  kicker,
  title,
  gradient = [],
  useFlip = false,
}: {
  index: string;
  kicker: string;
  title: string;
  gradient?: string[];
  useFlip?: boolean;
}) {
  return (
    <Reveal className="mb-10 sm:mb-20">
      <div>
        <div className="flex items-center gap-4 font-mono text-xs font-bold tracking-[0.25em] uppercase text-on-surface-variant/70 mb-5">
          <span className="section-index">{index}</span>
          <span>{kicker}</span>
          <span className="h-[2px] flex-1 bg-line-strong" />
        </div>
        <h2 className="font-display font-black tracking-[-0.04em] text-cotton text-[clamp(2rem,9vw,2.6rem)] sm:text-6xl leading-[1.02] sm:leading-[.98] max-w-3xl [overflow-wrap:break-word]">
          {useFlip ? (
            <FlipText text={title} />
          ) : (
            <SplitWords text={title} gradientWords={gradient} />
          )}
        </h2>
      </div>
    </Reveal>
  );
}

/** Manual language switcher: a globe button with a dropdown. The choice
 *  overrides region detection and is remembered on the visitor's device. */
function LangButton({ i18n }: { i18n: I18n }) {
  const [open, setOpen] = useState(false);
  // Compact code in the pill (full names live in the dropdown) so the nav
  // never squeezes the CTA into wrapping, in any language.
  const current = (i18n.choice === 'auto' ? i18n.lang : i18n.choice).toUpperCase();
  const pick = (value: string) => {
    i18n.setChoice(value);
    setOpen(false);
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Change language"
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-line-strong px-2.5 text-xs font-bold tracking-wide text-on-surface-variant transition-colors hover:text-cotton"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-4.5 w-4.5" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3c2.5 2.6 3.9 5.7 3.9 9S14.5 18.4 12 21c-2.5-2.6-3.9-5.7-3.9-9S9.5 5.6 12 3Z" />
        </svg>
        <span>{current}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <>
          <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div role="listbox" aria-label="Language" className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-line-strong bg-surface-container p-1.5 shadow-2xl">
            <button
              type="button"
              role="option"
              aria-selected={i18n.choice === 'auto'}
              onClick={() => pick('auto')}
              className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition-colors hover:bg-white/5 ${i18n.choice === 'auto' ? 'font-bold text-cyan' : 'text-on-surface-variant'}`}
            >
              <span>{i18n.tx('lang.auto')}</span>
              {i18n.choice === 'auto' ? <span aria-hidden="true">✓</span> : null}
            </button>
            {LANG_OPTIONS.map((o) => (
              <button
                key={o.code}
                type="button"
                role="option"
                aria-selected={i18n.choice === o.code}
                onClick={() => pick(o.code)}
                className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl px-3 text-left text-sm transition-colors hover:bg-white/5 ${i18n.choice === o.code ? 'font-bold text-cyan' : 'text-on-surface-variant'}`}
              >
                <span>{o.label}</span>
                {i18n.choice === o.code ? <span aria-hidden="true">✓</span> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function Navbar({ theme, onToggle, i18n }: { theme: string; onToggle: () => void; i18n: I18n }) {
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [active, setActive] = useState('');
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const reduced = useReducedMotion();
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setHidden(y > last && y > 160);
      setScrolled(y > 24);
      last = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Mobile menu: Escape closes it, and the page behind it must not scroll.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', onKey); };
  }, [open]);

  useEffect(() => {
    const ids = NAV.map((n) => n.href.slice(1));
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) setActive(e.target.id);
        });
      },
      { rootMargin: '-40% 0px -55% 0px' }
    );
    ids.forEach((id) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    if (reduced) {
      el.style.opacity = '1';
      return;
    }
    const anim = animate(el, {
      translateY: [-80, 0],
      opacity: [0, 1],
      duration: 900,
      delay: 250,
      ease: 'outExpo',
    });
    return () => {
      anim.pause();
    };
  }, [reduced]);

  const MAIN_HREFS = ['#about', '#skills', '#projects', '#story', '#contact'];
  const mainLinks = NAV.filter((n) => MAIN_HREFS.includes(n.href));
  const moreLinks = NAV.filter((n) => !MAIN_HREFS.includes(n.href));
  const linkCls = (href: string) =>
    `inline-flex min-h-11 items-center whitespace-nowrap rounded-full px-2.5 py-2 text-[13px] font-medium transition-colors xl:px-3.5 xl:text-sm ${
      active === href.slice(1) ? 'bg-white/10 text-cotton' : 'text-on-surface-variant hover:bg-white/5 hover:text-cotton'
    }`;

  return (
    <>
      <header
        ref={headerRef}
        className={`fixed inset-x-0 top-3 z-50 flex justify-center px-3 sm:top-4 sm:px-4 transition-transform duration-500 ${
          hidden && !open ? '-translate-y-[160%]' : 'translate-y-0'
        }`}
      >
        <div
          className={`flex h-[52px] w-full max-w-[1060px] items-center gap-1.5 rounded-full border border-white/10 bg-surface/90 px-2 backdrop-blur-[6px] sm:h-14 sm:bg-surface/80 sm:px-2.5 sm:backdrop-blur-[10px] transition-shadow duration-500 ${
            scrolled ? 'shadow-[0_22px_55px_-18px_rgba(0,0,0,0.7)]' : 'shadow-[0_14px_40px_-18px_rgba(0,0,0,0.55)]'
          }`}
        >
          <a href="#top" className="brand-badge shrink-0 font-display font-black text-lg text-ink tracking-tight">
            hilmi<span>.</span>
            <span className="hidden xl:inline font-mono text-[10px] font-normal text-on-surface-variant/60 ml-2">
              my.id
            </span>
          </a>

          <nav className="mx-auto hidden items-center gap-0.5 lg:flex" aria-label="Primary">
            {mainLinks.map((item) => (
              <a key={item.href} href={item.href} className={linkCls(item.href)}>
                {i18n.tx(item.key)}
              </a>
            ))}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-haspopup="true"
                aria-expanded={moreOpen}
                className={`inline-flex items-center gap-1.5 ${linkCls('#more')}`}
              >
                {i18n.tx('nav.more')}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={`h-3.5 w-3.5 transition-transform ${moreOpen ? 'rotate-180' : ''}`} aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {moreOpen ? (
                <>
                  <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setMoreOpen(false)} />
                  <div className="absolute right-0 top-[calc(100%+12px)] z-50 w-52 rounded-2xl border border-white/10 bg-surface/95 p-2 shadow-2xl backdrop-blur-[16px]">
                    {moreLinks.map((item) => (
                      <a
                        key={item.href}
                        href={item.href}
                        onClick={() => setMoreOpen(false)}
                        className={`flex min-h-[44px] items-center justify-between rounded-xl px-3 text-sm transition-colors hover:bg-white/5 ${
                          active === item.href.slice(1) ? 'font-bold text-primary-container' : 'text-on-surface-variant'
                        }`}
                      >
                        {i18n.tx(item.key)}
                        <span className="font-mono text-[10px] text-on-surface-variant/50" aria-hidden="true">→</span>
                      </a>
                    ))}
                  </div>
                </>
              ) : null}
            </div>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 ml-auto lg:ml-0">
            <LangButton i18n={i18n} />
            <button
              onClick={onToggle}
              aria-label="Toggle color theme"
              className="h-11 w-11 shrink-0 rounded-full border border-line-strong flex items-center justify-center text-on-surface-variant hover:text-primary-container hover:border-primary-container/50 transition-colors"
            >
              {theme === 'dark' ? <SunIcon className="w-4.5 h-4.5" /> : <MoonIcon className="w-4.5 h-4.5" />}
            </button>
            <a
              href="#contact"
              className="hidden h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border-2 border-ink bg-yellow text-ink px-4 text-sm font-black shadow-[3px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 min-[480px]:inline-flex"
            >
              <LocText idText="Rekrut saya" enText="Hire me" lang={i18n.lang} />
            </a>
            <button
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              aria-expanded={open}
              className="lg:hidden h-11 w-11 shrink-0 rounded-full border border-line-strong flex items-center justify-center text-on-surface-variant"
            >
              <MenuIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      {open ? (
        <div className="fixed inset-0 z-[70] flex flex-col bg-surface/[.98] backdrop-blur-xl lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="flex h-[68px] shrink-0 items-center justify-between px-5 pt-[env(safe-area-inset-top)]">
            <a href="#top" onClick={() => setOpen(false)} className="brand-badge font-display font-black text-lg text-ink tracking-tight">
              hilmi<span>.</span>
            </a>
            <button
              onClick={() => setOpen(false)}
              aria-label="Close menu"
              className="w-12 h-12 rounded-full border border-line-strong flex items-center justify-center text-cotton"
            >
              <XIcon className="w-5 h-5" />
            </button>
          </div>
          <nav className="flex flex-1 flex-col overflow-y-auto px-6 py-2" aria-label="Menu">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className={`flex min-h-[60px] items-center justify-between py-3 text-[1.7rem] font-display font-black tracking-tight border-b border-line ${
                  active === item.href.slice(1) ? 'text-primary-container' : 'text-cotton'
                }`}
              >
                {i18n.tx(item.key)}
                <span className="font-mono text-sm text-on-surface-variant/50" aria-hidden="true">→</span>
              </a>
            ))}
          </nav>
          <div className="shrink-0 px-6 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Language">
              {(['id', 'en'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => i18n.setChoice(code)}
                  aria-pressed={i18n.lang === code}
                  className={`min-h-12 rounded-full border-2 text-sm font-black ${i18n.lang === code ? 'border-ink bg-yellow text-ink' : 'border-line-strong text-on-surface-variant'}`}
                >
                  {code === 'id' ? 'Bahasa Indonesia' : 'English'}
                </button>
              ))}
            </div>
            <a
              href="#contact"
              onClick={() => setOpen(false)}
              className="flex h-14 items-center justify-center rounded-full border-2 border-ink bg-yellow text-ink font-display text-base font-black shadow-[4px_5px_0_var(--color-ink)]"
            >
              <LocText idText="Rekrut saya" enText="Hire me" lang={i18n.lang} />
            </a>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Decorative sticker you can pick up and throw; it springs back to its spot. Fine pointers only. */
function DragSticker({ className, children, reduced }: { className: string; children: ReactNode; reduced: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia('(pointer: fine)').matches) return;
    el.dataset.drag = 'true';
    const pos = { x: 0, y: 0 };
    let tilt = 0;
    let anim: JSAnimation | null = null;
    let origin = { px: 0, py: 0, x: 0, y: 0 };
    let grabbed = false;

    const apply = () => {
      el.style.setProperty('--dx', `${pos.x.toFixed(1)}px`);
      el.style.setProperty('--dy', `${pos.y.toFixed(1)}px`);
      el.style.setProperty('--dr', `${tilt.toFixed(2)}deg`);
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      anim?.pause();
      grabbed = true;
      el.setPointerCapture(e.pointerId);
      el.dataset.dragging = 'true';
      origin = { px: e.clientX, py: e.clientY, x: pos.x, y: pos.y };
    };
    const onMove = (e: PointerEvent) => {
      if (!grabbed) return;
      const nx = clampTo(origin.x + e.clientX - origin.px, -420, 420);
      const ny = clampTo(origin.y + e.clientY - origin.py, -420, 420);
      tilt = clampTo((nx - pos.x) * 0.7, -14, 14); // lean into the movement
      pos.x = nx;
      pos.y = ny;
      apply();
    };
    const onUp = () => {
      if (!grabbed) return;
      grabbed = false;
      delete el.dataset.dragging;
      anim = animate(pos, {
        x: 0,
        y: 0,
        duration: reduced ? 220 : 950,
        ease: reduced ? 'outQuad' : 'outElastic(1, .55)',
        onUpdate: () => {
          tilt *= 0.9;
          apply();
        },
        onComplete: () => {
          tilt = 0;
          apply();
        },
      });
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      anim?.pause();
      delete el.dataset.drag;
      delete el.dataset.dragging;
      ['--dx', '--dy', '--dr'].forEach((name) => el.style.removeProperty(name));
    };
  }, [reduced]);

  return (
    <div ref={ref} className={`globe-sticker ${className}`} aria-hidden="true">
      {children}
    </div>
  );
}

function GlobeScene({ reduced, location }: { reduced: boolean; location: string }) {
  const sceneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || reduced || window.matchMedia('(hover: none)').matches) return;
    const onMove = (event: PointerEvent) => {
      const bounds = scene.getBoundingClientRect();
      const x = (event.clientX - bounds.left) / bounds.width - 0.5;
      const y = (event.clientY - bounds.top) / bounds.height - 0.5;
      scene.style.setProperty('--globe-rx', `${(-y * 12).toFixed(2)}deg`);
      scene.style.setProperty('--globe-ry', `${(x * 18).toFixed(2)}deg`);
    };
    const onLeave = () => {
      scene.style.setProperty('--globe-rx', '0deg');
      scene.style.setProperty('--globe-ry', '0deg');
    };
    scene.addEventListener('pointermove', onMove);
    scene.addEventListener('pointerleave', onLeave);
    return () => {
      scene.removeEventListener('pointermove', onMove);
      scene.removeEventListener('pointerleave', onLeave);
    };
  }, [reduced]);

  return (
    <div ref={sceneRef} className="globe-scene" aria-label="A playful interactive globe representing remote-ready digital work">
      <div className="globe-shadow" aria-hidden="true" />
      <div className="globe-asset-wrap" aria-hidden="true">
        <Image src="/assets/hilmi-orbit-world.webp" alt="" width={1254} height={1254} sizes="(max-width: 768px) 80vw, 40vw" className="globe-asset" />
      </div>
      <div className="globe-pin pin-kendari" aria-hidden="true"><span /> {location}</div>
      <DragSticker className="sticker-code" reduced={reduced}>&lt;/&gt;</DragSticker>
      <DragSticker className="sticker-spark" reduced={reduced}>✦</DragSticker>
      <DragSticker className="sticker-cloud" reduced={reduced}>24/7</DragSticker>
      <div className="globe-caption" aria-hidden="true">
        <span>REMOTE READY</span>
        <span className="caption-dot" />
        <span>WORLDWIDE</span>
      </div>
    </div>
  );
}

/* Coloured particle portrait, generated in code on a 2D canvas from the
   admin photo (profile.lanyardPhoto) — our own lightweight take on a
   particle image: the photo is sampled into a capped field of coloured
   dots (size/opacity from luminance, colour from the source pixel with
   saturation lifted) over a faint copy of the real photo, so the face
   reads from the dots and stays recognisable underneath. Moving the
   cursor/touch across the card makes nearby particles swirl apart
   (tangential + radial force) and reform on a light spring when it
   passes, parting to reveal the photo like a lens.

   Performance is the point of this version (the ASCII grid before it
   felt heavy on Hilmi's phone): a hard particle budget (~3,300 desktop,
   ~1,600 on narrow / low-core devices), DPR capped at 1.5 (1.25
   mobile), one physics step, no per-particle shadow/gradient, colours
   cached at build time, and zero work at rest — the rAF loop only runs
   while the pointer is moving over the card or particles are still
   settling, then draws one still frame and stops completely. No
   automatic sweep on arrival. Pauses offscreen / flipped / hidden tab;
   reduced-motion gets the still particle portrait. Without a photo
   the same pipeline renders an H. placeholder, still interactive. */
type ParticleField = {
  n: number;
  ox: Float32Array; oy: Float32Array;
  x: Float32Array; y: Float32Array;
  vx: Float32Array; vy: Float32Array;
  rad: Float32Array; alpha: Float32Array;
  color: string[];
};
function ParticlePortrait({ src, lang, reduced, active }: {
  src?: string; lang: string; reduced: boolean; active: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<ParticleField | null>(null);
  const geomRef = useRef({ w: 0, h: 0, dpr: 1 });
  const pointerRef = useRef({ x: -999, y: -999, vx: 0, vy: 0, active: false, lastAt: 0 });
  const rafRef = useRef(0);
  const runningRef = useRef(false);
  const activeRef = useRef(active);
  const reducedRef = useRef(reduced);
  const frameMsRef = useRef(0);
  const frameCountRef = useRef(0);
  useEffect(() => {
    activeRef.current = active;
    reducedRef.current = reduced;
  });
  const imgRef = useRef<HTMLImageElement | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const f = fieldRef.current;
    if (!canvas || !f) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { w, h, dpr } = geomRef.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const p = pointerRef.current;
    const radius = 80;
    for (let i = 0; i < f.n; i++) {
      let prox = 0;
      if (p.active) {
        const dx = f.x[i] - p.x;
        if (dx > -radius && dx < radius) {
          const dy = f.y[i] - p.y;
          if (dy > -radius && dy < radius) {
            const d = Math.sqrt(dx * dx + dy * dy);
            if (d < radius) prox = 1 - d / radius;
          }
        }
      }
      ctx.globalAlpha = prox > 0 ? Math.min(1, f.alpha[i] + prox * 0.35) : f.alpha[i];
      ctx.fillStyle = f.color[i];
      ctx.beginPath();
      ctx.arc(f.x[i], f.y[i], prox > 0 ? f.rad[i] * (1 + prox * 0.9) : f.rad[i], 0, 6.2832);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }, []);

  const build = useCallback(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    if (w < 40 || h < 40) return;
    // Hard budget: narrow screens and low-core phones get half the field.
    const weak = window.innerWidth < 820 || (navigator.hardwareConcurrency || 8) <= 4;
    const budget = weak ? 1150 : 3300;
    const dpr = Math.min(weak ? 1.25 : 1.5, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const spacing = Math.sqrt((w * h) / budget);
    const cols = Math.max(24, Math.floor(w / spacing));
    const rows = Math.max(24, Math.floor(h / spacing));
    const cellW = w / cols;
    const cellH = h / rows;
    geomRef.current = { w, h, dpr };

    // Source: the admin photo, or a drawn H. placeholder pattern.
    const sample = document.createElement('canvas');
    sample.width = cols;
    sample.height = rows;
    const sctx = sample.getContext('2d', { willReadFrequently: true });
    if (!sctx) return;
    const img = imgRef.current;
    if (src && img && img.complete && img.naturalWidth > 0) {
      // Exactly the same cover-crop as the faint photo underneath
      // (object-fit: cover, object-position: 50% 16%), so the particles
      // sit precisely on the photo's own structure.
      const targetAspect = w / h;
      const srcAspect = img.naturalWidth / img.naturalHeight;
      let sw = img.naturalWidth;
      let sh = img.naturalHeight;
      let sx = 0;
      let sy = 0;
      if (srcAspect > targetAspect) {
        sw = img.naturalHeight * targetAspect;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / targetAspect;
        sy = (img.naturalHeight - sh) * 0.16;
      }
      sctx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
    } else {
      const g = sctx.createLinearGradient(0, 0, cols, rows);
      g.addColorStop(0, '#1b1b26');
      g.addColorStop(0.55, '#101016');
      g.addColorStop(1, '#241238');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, cols, rows);
      const lime = sctx.createRadialGradient(cols * 0.2, rows * 0.16, 2, cols * 0.2, rows * 0.16, cols * 0.75);
      lime.addColorStop(0, 'rgba(198,255,51,0.5)');
      lime.addColorStop(1, 'rgba(198,255,51,0)');
      sctx.fillStyle = lime;
      sctx.fillRect(0, 0, cols, rows);
      const violet = sctx.createRadialGradient(cols * 0.88, rows * 0.3, 2, cols * 0.88, rows * 0.3, cols * 0.8);
      violet.addColorStop(0, 'rgba(125,57,235,0.65)');
      violet.addColorStop(1, 'rgba(125,57,235,0)');
      sctx.fillStyle = violet;
      sctx.fillRect(0, 0, cols, rows);
      sctx.fillStyle = '#e8e4da';
      sctx.beginPath();
      sctx.arc(cols / 2, rows * 0.4, cols * 0.21, 0, Math.PI * 2);
      sctx.fill();
      sctx.beginPath();
      sctx.ellipse(cols / 2, rows * 1.02, cols * 0.42, rows * 0.34, 0, Math.PI, Math.PI * 2);
      sctx.fill();
      sctx.fillStyle = '#17171c';
      sctx.font = `900 ${Math.round(cols * 0.3)}px sans-serif`;
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillText('H.', cols / 2, rows * 0.42);
    }

    let data: Uint8ClampedArray;
    try {
      data = sctx.getImageData(0, 0, cols, rows).data;
    } catch {
      return; // tainted canvas (unexpected): leave the faint photo visible
    }
    const lumAt = (x: number, y: number) => {
      const i = (clampTo(y, 0, rows - 1) * cols + clampTo(x, 0, cols - 1)) * 4;
      return (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    };
    const cap = cols * rows;
    const f: ParticleField = {
      n: 0,
      ox: new Float32Array(cap), oy: new Float32Array(cap),
      x: new Float32Array(cap), y: new Float32Array(cap),
      vx: new Float32Array(cap), vy: new Float32Array(cap),
      rad: new Float32Array(cap), alpha: new Float32Array(cap),
      color: [],
    };
    const baseRad = Math.min(cellW, cellH);
    for (let y = 0; y < rows && f.n < budget; y++) {
      for (let x = 0; x < cols && f.n < budget; x++) {
        const i = (y * cols + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = lumAt(x, y);
        const edge = Math.max(
          Math.abs(lum - lumAt(x + 1, y)),
          Math.abs(lum - lumAt(x, y + 1)),
        );
        // Near-black background with no edge: skip the dot entirely.
        if (lum < 0.025 && edge < 0.08) continue;
        // Shadow lift (the photo's left side runs dark) + contrast/gamma
        // so hair, eyes, collar and tie read from the dots alone.
        const lifted = lum + (1 - lum) * lum * 0.42;
        let t = clamp01((lifted - 0.02) / 0.96);
        t = Math.pow(t, 0.52);
        if (edge > 0.055) t = clamp01(t + Math.min(0.3, edge * 1.5));
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const lift = 0.1 + (1 - t) * 0.12;
        const sat = (v: number) =>
          Math.round(clampTo(gray + (v - gray) * 1.45, 0, 255) * (1 - lift) + 255 * lift * t);
        const n = f.n++;
        f.ox[n] = f.x[n] = (x + 0.5) * cellW;
        f.oy[n] = f.y[n] = (y + 0.5) * cellH;
        f.rad[n] = baseRad * (0.17 + 0.3 * t);
        f.alpha[n] = 0.38 + 0.62 * t;
        f.color[n] = `rgb(${sat(r)},${sat(g)},${sat(b)})`;
      }
    }
    fieldRef.current = f;
    wrap.dataset.particleCount = String(f.n);
    wrap.dataset.particleBudget = String(budget);
    wrap.dataset.particleDpr = String(dpr);
    draw();
  }, [src, draw]);

  const stopLoop = useCallback(() => {
    runningRef.current = false;
    cancelAnimationFrame(rafRef.current);
    if (wrapRef.current) wrapRef.current.dataset.particleState = 'idle';
  }, []);

  const resetParticles = useCallback(() => {
    const f = fieldRef.current;
    if (!f) return;
    f.x.set(f.ox);
    f.y.set(f.oy);
    f.vx.fill(0);
    f.vy.fill(0);
  }, []);

  const startLoop = useCallback(() => {
    if (runningRef.current || reducedRef.current || !activeRef.current || !fieldRef.current) return;
    runningRef.current = true;
    if (wrapRef.current) wrapRef.current.dataset.particleState = 'running';
    let last = performance.now();
    const tick = (now: number) => {
      if (!runningRef.current) return;
      if (!activeRef.current || document.hidden) {
        stopLoop();
        draw();
        return;
      }
      const t0 = performance.now();
      const dt = Math.min(0.033, (now - last) / 1000 || 1 / 60);
      last = now;
      const f = fieldRef.current;
      if (!f) { stopLoop(); return; }
      const p = pointerRef.current;
      const radius = 80;
      const speed = Math.hypot(p.vx, p.vy);
      const strength = 2600 * (0.5 + Math.min(1.3, speed / 1000));
      const damp = Math.exp(-7.5 * dt);
      let maxDisp = 0;
      let maxVel = 0;
      for (let i = 0; i < f.n; i++) {
        let ax = (f.ox[i] - f.x[i]) * 110;
        let ay = (f.oy[i] - f.y[i]) * 110;
        if (p.active) {
          const dx = f.x[i] - p.x;
          if (dx > -radius && dx < radius) {
            const dy = f.y[i] - p.y;
            if (dy > -radius && dy < radius) {
              const d = Math.sqrt(dx * dx + dy * dy);
              if (d < radius && d > 0.01) {
                const fall = 1 - d / radius;
                const push = strength * fall * fall;
                // Swirl: mostly tangential, some radial — dots orbit
                // apart around the cursor instead of just fleeing it.
                ax += ((dx / d) * 0.55 + (-dy / d) * 0.95) * push;
                ay += ((dy / d) * 0.55 + (dx / d) * 0.95) * push;
              }
            }
          }
        }
        f.vx[i] = (f.vx[i] + ax * dt) * damp;
        f.vy[i] = (f.vy[i] + ay * dt) * damp;
        f.x[i] += f.vx[i] * dt;
        f.y[i] += f.vy[i] * dt;
        const disp = Math.abs(f.x[i] - f.ox[i]) + Math.abs(f.y[i] - f.oy[i]);
        if (disp > maxDisp) maxDisp = disp;
        const vel = Math.abs(f.vx[i]) + Math.abs(f.vy[i]);
        if (vel > maxVel) maxVel = vel;
      }
      p.vx *= Math.pow(0.02, dt);
      p.vy *= Math.pow(0.02, dt);
      draw();
      // Frame-cost telemetry for verification (cheap: EMA + rare write).
      const cost = performance.now() - t0;
      frameMsRef.current = frameMsRef.current === 0 ? cost : frameMsRef.current * 0.9 + cost * 0.1;
      if (++frameCountRef.current % 20 === 0 && wrapRef.current) {
        wrapRef.current.dataset.particleFrameMs = frameMsRef.current.toFixed(2);
      }
      const pointerStill = !p.active || speed < 25;
      if (pointerStill && maxVel < 6 && (p.active || maxDisp < 0.6)) {
        // Settled (or holding a still parting under a resting cursor):
        // one still frame, then zero work until the pointer moves again.
        if (!p.active) resetParticles();
        draw();
        stopLoop();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [draw, stopLoop, resetParticles]);

  // Load the photo, (re)build the field on resize, draw the still portrait.
  useEffect(() => {
    let cancelled = false;
    if (src) {
      const img = new window.Image();
      img.onload = () => { if (!cancelled) { imgRef.current = img; build(); } };
      img.onerror = () => { if (!cancelled) { imgRef.current = null; build(); } };
      img.src = src;
    } else {
      imgRef.current = null;
      build();
    }
    const wrap = wrapRef.current;
    let ro: ResizeObserver | null = null;
    if (wrap && typeof ResizeObserver !== 'undefined') {
      let lastW = wrap.clientWidth;
      ro = new ResizeObserver(() => {
        if (Math.abs(wrap.clientWidth - lastW) > 6) {
          lastW = wrap.clientWidth;
          build();
        }
      });
      ro.observe(wrap);
    }
    return () => { cancelled = true; ro?.disconnect(); };
  }, [src, build]);

  useEffect(() => {
    if (!active) {
      pointerRef.current.active = false;
      stopLoop();
      resetParticles();
      draw();
    }
  }, [active, draw, stopLoop, resetParticles]);

  useEffect(() => () => stopLoop(), [stopLoop]);

  const updatePointer = (event: React.PointerEvent) => {
    const wrap = wrapRef.current;
    if (!wrap || reducedRef.current) return;
    const rect = wrap.getBoundingClientRect();
    const p = pointerRef.current;
    const nx = event.clientX - rect.left;
    const ny = event.clientY - rect.top;
    const now = performance.now();
    const dt = Math.max(8, now - p.lastAt) / 1000;
    if (p.active) {
      p.vx = p.vx * 0.55 + ((nx - p.x) / dt) * 0.45;
      p.vy = p.vy * 0.55 + ((ny - p.y) / dt) * 0.45;
    }
    p.x = nx;
    p.y = ny;
    p.lastAt = now;
    // Mouse button held = dragging the lanyard card: particles settle.
    p.active = !(event.pointerType === 'mouse' && event.buttons > 0);
    wrap.style.setProperty('--particle-x', `${(nx / rect.width) * 100}%`);
    wrap.style.setProperty('--particle-y', `${(ny / rect.height) * 100}%`);
    startLoop();
  };

  return (
    <div
      ref={wrapRef}
      className="lanyard-particle"
      data-testid="lanyard-particle"
      data-particle-state="idle"
      aria-hidden="true"
      onPointerMove={updatePointer}
      onPointerDown={updatePointer}
      onPointerLeave={() => { pointerRef.current.active = false; startLoop(); }}
      onPointerCancel={() => { pointerRef.current.active = false; }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin photo under the particle lens
        <img className="lanyard-particle-photo" src={src} alt="" draggable={false} />
      ) : null}
      <canvas ref={canvasRef} className="lanyard-particle-canvas" />
      <span className="lanyard-particle-spot" />
      <span className="lanyard-particle-chip">
        {lang === 'id' ? 'PARTIKEL · GERAKKAN KURSOR' : 'PARTICLES · MOVE CURSOR'}
      </span>
      {!src ? (
        <span className="lanyard-particle-empty">{lang === 'id' ? 'FOTO DARI ADMIN' : 'PHOTO FROM ADMIN'}</span>
      ) : null}
    </div>
  );
}

/* Lanyard ID card, our own lightweight version: DOM/CSS 3D card + a small
   elastic-strap simulation written straight to node transforms (no WebGL,
   no three.js). There is no box/stage panel: the black strap comes from
   far above the frame (virtual anchor ~980px above the About column,
   strap drawn further up and faded out), and the first time the About
   section reaches the upper viewport the card DROPS in from above the
   frame under gravity, the strap catches it with an elastic bounce or
   two, and it settles upright in the right column where the old fact
   table used to be. Drag it as far as you like in any direction; the
   strap stretches/thins and the card tilts in 3D with its velocity.
   A plain click/tap flips it. Photo comes from the admin Profil tab
   (profile.lanyardPhoto); without one an honest H. placeholder shows.
   Physics pauses offscreen / hidden tab; reduced-motion gets the card
   already at rest, strap still coming from above. Card typography
   scales with the card itself (container-query units). */
const LANYARD_ANCHOR_Y = -980;
function LanyardCard({ profile, i18n }: { profile: Profile; i18n: I18n }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const strapRefs = useRef<(SVGPathElement | null)[]>([]);
  const shadowRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const near = useNearViewport(stageRef, '25% 0px');
  const [flipped, setFlipped] = useState(false);
  const flippedRef = useRef(false);
  // Position is the card's top-centre (the clip) relative to the stage's
  // top-centre. The strap's virtual anchor sits LANYARD_ANCHOR_Y above the stage,
  // out of frame; rest pose is (0, restLength()).
  const sim = useRef({
    x: -34, y: -720, vx: 0, vy: 0,
    dragging: false, targetX: 0, targetY: 140, grabDX: 0, grabDY: 0,
    downX: 0, downY: 0, downAt: 0, moved: 0,
    tiltX: 0, tiltY: 0, tiltTargetX: 0, tiltTargetY: 0,
    introduced: false, dropAt: 0, raf: 0, last: 0,
  });

  const restLength = useCallback(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return 140;
    return clampTo(stage.clientHeight - card.offsetHeight - 84, 104, 190);
  }, []);

  const draw = useCallback(() => {
    const stage = stageRef.current;
    const card = cardRef.current;
    if (!stage || !card) return;
    const s = sim.current;
    const visible = s.introduced || reduced;
    const anchorX = stage.clientWidth / 2;
    const cardTopX = anchorX + s.x;
    const cardTopY = s.y;
    const cardW = card.offsetWidth;
    const theta = Math.atan2(s.x, Math.max(60, s.y - LANYARD_ANCHOR_Y));
    const rot = clampTo((theta * 180) / Math.PI * 0.85 + s.vx * 0.01, -42, 42);
    const speed = Math.hypot(s.vx, s.vy);
    const scale = 1 + Math.min(0.035, speed / 26000);
    const gloss = 50 + Math.sin(theta) * 85 + s.vx * 0.05 + s.tiltY * 1.6;
    card.style.opacity = visible ? '1' : '0';
    card.style.transform = `translate(${cardTopX - cardW / 2}px, ${cardTopY}px) rotate(${rot}deg) scale(${scale})`;
    card.style.zIndex = s.dragging ? '40' : '3';
    card.style.setProperty('--lanyard-gloss', `${clampTo(gloss, 4, 96)}%`);
    card.style.setProperty('--lanyard-tilt-x', `${s.tiltX.toFixed(2)}deg`);
    card.style.setProperty('--lanyard-tilt-y', `${s.tiltY.toFixed(2)}deg`);
    // Soft ground shadow on the section background: grows and darkens as
    // the card falls toward its rest height, shrinks while it is high.
    const shadow = shadowRef.current;
    if (shadow) {
      const prox = clampTo(1 - (restLength() - s.y) / 760, 0.22, 1.12);
      shadow.style.opacity = visible ? `${0.1 + prox * 0.3}` : '0';
      shadow.style.transform = `translate(calc(-50% + ${s.x * 0.92}px), 0) scale(${prox})`;
    }
    // Strap: cubic from far above the frame (faded out by the gradient)
    // down to the clip. Taut and thinner under load, bowing when slack
    // so it reads as woven fabric, not a rigid rod.
    const dist = Math.hypot(s.x, s.y - LANYARD_ANCHOR_Y);
    const natural = (restLength() - LANYARD_ANCHOR_Y) - 34;
    const slack = clampTo((natural - dist) / natural, 0, 1);
    const bow = (-s.vx * 0.035) + Math.sign(s.x || 1) * slack * 52;
    const midX = (anchorX + cardTopX) / 2 + bow;
    const midY = (LANYARD_ANCHOR_Y + cardTopY) / 2 + slack * 46;
    const d = `M ${anchorX} -1750 C ${anchorX + bow * 0.15} -760, ${midX} ${midY}, ${cardTopX} ${cardTopY + 15}`;
    strapRefs.current.forEach((path) => {
      if (!path) return;
      path.setAttribute('d', d);
      path.style.opacity = visible ? '1' : '0';
    });
    const tension = clampTo((dist - natural) / 460, 0, 1);
    strapRefs.current[0]?.setAttribute('stroke-width', `${19 - tension * 5}`);
    strapRefs.current[1]?.setAttribute('stroke-width', `${13 - tension * 3.5}`);
    // Small white H. mark riding the strap just above the clip, like the
    // printed logo on a real lanyard.
    const mark = markRef.current;
    if (mark) {
      const markY = cardTopY - 66;
      const t = (markY - LANYARD_ANCHOR_Y) / Math.max(60, cardTopY - LANYARD_ANCHOR_Y);
      const markX = anchorX + (cardTopX - anchorX) * t + bow * 0.35;
      mark.style.opacity = visible ? '1' : '0';
      mark.style.transform = `translate(${markX}px, ${markY}px) translate(-50%, -50%) rotate(${(theta * 180) / Math.PI}deg)`;
    }
  }, [restLength, reduced]);

  useEffect(() => {
    const s = sim.current;
    if (reduced && !s.introduced) {
      s.introduced = true;
      s.x = 0; s.y = restLength(); s.vx = 0; s.vy = 0;
    }
    draw();
    const onResize = () => draw();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [draw, restLength, reduced]);

  useEffect(() => {
    if (reduced || !near) return;
    const s = sim.current;
    let alive = true;
    const GRAVITY = 1900; // px/s^2
    const STRAP_K = 50; // strap spring, stiffening progressively
    const STRAP_K2 = 0.15;
    const tick = (now: number) => {
      if (!alive) return;
      const stage = stageRef.current;
      const card = cardRef.current;
      if (!stage || !card) { s.raf = requestAnimationFrame(tick); return; }
      if (!s.introduced) {
        const rect = stage.getBoundingClientRect();
        if (rect.bottom < 0) {
          // Scrolled straight past: settle at rest, no unseen drop.
          s.introduced = true;
          s.x = 0; s.y = restLength(); s.vx = 0; s.vy = 0;
        } else if (rect.top <= window.innerHeight * 0.42) {
          // The drop: start with the whole card above the viewport frame,
          // strap slack, gravity does the rest.
          s.introduced = true;
          s.dropAt = now;
          s.x = -34;
          s.y = -rect.top - card.offsetHeight - 26;
          s.vx = 90; s.vy = 0;
        } else {
          draw();
          s.raf = requestAnimationFrame(tick);
          return;
        }
      }
      const dt = Math.min(0.033, s.last ? (now - s.last) / 1000 : 1 / 60);
      s.last = now;
      const t = now / 1000;
      const rest = restLength();
      const distRest = rest - LANYARD_ANCHOR_Y;
      // Unstretched length chosen so gravity equilibrium sits at rest.
      const seq = (-STRAP_K + Math.sqrt(STRAP_K * STRAP_K + 4 * STRAP_K2 * GRAVITY)) / (2 * STRAP_K2);
      const natural = distRest - seq;
      const sinceDrop = s.dropAt ? (now - s.dropAt) / 1000 : 99;
      const steps = 4;
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        let ax = 0;
        let ay = GRAVITY;
        const dx = s.x;
        const dy = s.y - LANYARD_ANCHOR_Y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        if (dist > natural) {
          const stretch = dist - natural;
          const pull = STRAP_K * stretch + (STRAP_K2 * stretch * stretch) / (1 + stretch / 220);
          // Radial damping, extra-strong just after the drop so the card
          // bounces once or twice instead of yo-yoing.
          const vr = (s.vx * dx + s.vy * dy) / dist;
          const radialDamp = 4.5 + 8 * Math.exp(-sinceDrop * 1.4);
          const force = pull + radialDamp * vr;
          ax -= (dx / dist) * force;
          ay -= (dy / dist) * force;
        }
        if (s.dragging) {
          const gap = Math.hypot(s.targetX - s.x, s.targetY - s.y);
          const k = 120 + Math.min(140, gap * 0.35);
          ax += (s.targetX - s.x) * k - s.vx * 16;
          ay += (s.targetY - s.y) * k - s.vy * 16 - GRAVITY * 0.55;
        } else {
          ax += Math.sin(t * 0.7) * 8 + Math.sin(t * 1.63 + 1.2) * 4; // breeze
        }
        // Air drag (quadratic, caps the fall) + gentle general damping.
        ax -= s.vx * Math.abs(s.vx) * 0.00024 + s.vx * 0.52;
        ay -= s.vy * Math.abs(s.vy) * 0.00024 + s.vy * 0.52;
        s.vx += ax * h;
        s.vy += ay * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
      }
      // 3D tilt follows velocity (card flying/leaning into its motion)
      // plus whatever hover tilt the pointer asks for.
      const dynTiltX = clampTo(-s.vy * 0.011, -16, 12);
      const dynTiltY = clampTo(s.vx * 0.015, -20, 20);
      s.tiltX += (s.tiltTargetX + dynTiltX - s.tiltX) * Math.min(1, dt * 6);
      s.tiltY += (s.tiltTargetY + dynTiltY - s.tiltY) * Math.min(1, dt * 6);
      draw();
      s.raf = requestAnimationFrame(tick);
    };
    s.last = 0;
    s.raf = requestAnimationFrame(tick);
    const onVis = () => { s.last = 0; };
    document.addEventListener('visibilitychange', onVis);
    return () => { alive = false; cancelAnimationFrame(s.raf); document.removeEventListener('visibilitychange', onVis); };
  }, [near, reduced, draw, restLength]);

  const flip = useCallback(() => {
    flippedRef.current = !flippedRef.current;
    setFlipped(flippedRef.current);
  }, []);

  // Pointer position as a drag target for the clip, relative to the stage
  // top-centre. Limits only keep the card mostly on screen horizontally;
  // pulling far across (or up out of frame) is the point.
  const pointerTarget = (event: React.PointerEvent) => {
    const stage = stageRef.current;
    const s = sim.current;
    if (!stage) return { x: 0, y: restLength() };
    const rect = stage.getBoundingClientRect();
    const anchorAbsX = rect.left + rect.width / 2;
    const rawX = event.clientX - s.grabDX - anchorAbsX;
    const rawY = event.clientY - s.grabDY - rect.top;
    return {
      x: clampTo(rawX, -(anchorAbsX - 56), window.innerWidth - anchorAbsX - 56),
      y: clampTo(rawY, -560, rect.height + 200),
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button > 0) return;
    const stage = stageRef.current;
    if (!stage) return;
    const s = sim.current;
    const rect = stage.getBoundingClientRect();
    s.dragging = true;
    s.downX = event.clientX; s.downY = event.clientY;
    s.downAt = performance.now(); s.moved = 0;
    s.grabDX = event.clientX - (rect.left + rect.width / 2 + s.x);
    s.grabDY = event.clientY - (rect.top + s.y);
    const target = pointerTarget(event);
    s.targetX = target.x; s.targetY = target.y;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    draw();
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (!s.dragging) {
      if (event.pointerType !== 'touch' && !reduced) {
        const rect = event.currentTarget.getBoundingClientRect();
        s.tiltTargetY = ((event.clientX - rect.left) / rect.width - 0.5) * 14;
        s.tiltTargetX = -((event.clientY - rect.top) / rect.height - 0.5) * 10;
      }
      return;
    }
    s.moved = Math.max(s.moved, Math.hypot(event.clientX - s.downX, event.clientY - s.downY));
    const target = pointerTarget(event);
    s.targetX = target.x; s.targetY = target.y;
    if (reduced) { s.x = target.x; s.y = target.y; draw(); }
  };
  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const s = sim.current;
    if (!s.dragging) return;
    s.dragging = false;
    s.tiltTargetX = 0; s.tiltTargetY = 0;
    const quickTap = s.moved < 7 && performance.now() - s.downAt < 450;
    if (quickTap) flip();
    else if (reduced) { s.x = 0; s.y = restLength(); draw(); }
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    draw();
  };

  const role = i18n.lang === 'id' ? profile.primaryRole : (profile.primaryRoleEn || profile.primaryRole);
  const status = i18n.lang === 'id' ? profile.status : (profile.statusEn || profile.status);
  const githubShort = profile.github.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const websiteShort = profile.website.replace(/^https?:\/\//, '').replace(/\/$/, '');

  return (
    <div ref={stageRef} className="lanyard-stage" data-testid="lanyard-stage">
      <style>{`.lanyard-stage{position:relative;height:clamp(500px,calc(138vw + 30px),676px)}@media(max-width:767px){.lanyard-stage{height:clamp(440px,calc(122vw + 20px),520px)}}
.lanyard-strap{position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1}
.lanyard-band{stroke:url(#lanyard-strap-grad);stroke-linecap:round;opacity:0}
.lanyard-weave{stroke:url(#lanyard-weave-grad);stroke-linecap:round;stroke-dasharray:3 4;opacity:0}
.lanyard-strap-edge{stroke:rgba(255,255,255,.13);stroke-width:1.4;opacity:0}
.lanyard-strap-mark{position:absolute;top:0;left:0;z-index:2;pointer-events:none;font:900 13px/1 var(--font-space),sans-serif;letter-spacing:-.04em;color:rgba(255,255,255,.95);opacity:0;text-shadow:0 1px 2px rgba(0,0,0,.5)}
.lanyard-strap-mark span{color:#b8e62e}
.lanyard-shadow{position:absolute;left:50%;bottom:26px;width:250px;height:34px;border-radius:50%;background:radial-gradient(ellipse at center,rgba(5,4,14,.85),transparent 68%);filter:blur(7px);pointer-events:none;z-index:0;opacity:0}
.lanyard-card{position:absolute;top:0;left:0;width:clamp(238px,68vw,302px);aspect-ratio:67/100;container-type:inline-size;cursor:grab;touch-action:pan-y;outline:none;will-change:transform;transform-origin:50% 0;user-select:none;-webkit-user-select:none;perspective:1150px;opacity:0}
.lanyard-card:active{cursor:grabbing}
.lanyard-card:focus-visible{filter:drop-shadow(0 0 3px var(--color-active))}
.lanyard-clip{position:absolute;top:-8.2cqw;left:50%;transform:translateX(-50%);z-index:4;display:flex;flex-direction:column;align-items:center;pointer-events:none}
.lanyard-clip i{position:relative;width:11.5cqw;height:6.6cqw;border-radius:1.7cqw;background:linear-gradient(165deg,#f2f2f5,#b9b9c2 38%,#8e8e99 62%,#d7d7de);box-shadow:inset 0 1px 0 rgba(255,255,255,.9),inset 0 -1px 2px rgba(0,0,0,.28),0 2px 5px rgba(0,0,0,.3)}
.lanyard-clip i::before,.lanyard-clip i::after{content:"";position:absolute;top:50%;width:1.5cqw;height:1.5cqw;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f4f4f7,#7c7c87);transform:translateY(-50%)}
.lanyard-clip i::before{left:1.6cqw}
.lanyard-clip i::after{right:1.6cqw}
.lanyard-clip span{margin-top:-1.4cqw;width:7.8cqw;height:7.8cqw;border:1.8cqw solid #a9a9b4;border-radius:50%;box-shadow:inset 0 1px 1px rgba(255,255,255,.75),inset 0 -1px 1px rgba(0,0,0,.3),0 2px 3px rgba(0,0,0,.25)}
.lanyard-flip{position:absolute;inset:0;transform-style:preserve-3d;transition:transform .72s cubic-bezier(.2,.75,.25,1.12);transform:rotateX(var(--lanyard-tilt-x,0deg)) rotateY(var(--lanyard-tilt-y,0deg))}
.lanyard-flip.is-flipped{transform:rotateX(var(--lanyard-tilt-x,0deg)) rotateY(calc(180deg + var(--lanyard-tilt-y,0deg)))}
.lanyard-flip.is-reduced{transition:none}
.lanyard-edge{position:absolute;inset:0;border-radius:6.5cqw;background:linear-gradient(100deg,#cfcfd6,#f4f4f6 45%,#b9b9c2)}
.lanyard-edge.e1{transform:translateZ(2.5px)}
.lanyard-edge.e2{transform:translateZ(0);background:linear-gradient(100deg,#b4b4be,#e2e2e7 45%,#9d9da8)}
.lanyard-edge.e3{transform:translateZ(-2.5px);background:linear-gradient(100deg,#9a9aa5,#c9c9d1 45%,#83838f)}
.lanyard-edge.e4{transform:translateZ(-5px);background:linear-gradient(100deg,#83838f,#b0b0ba 45%,#6f6f7b)}
.lanyard-face{position:absolute;inset:0;border:1px solid rgba(18,16,28,.1);border-radius:6.5cqw;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;box-shadow:0 34px 60px rgba(8,6,20,.36),0 10px 20px rgba(8,6,20,.2),inset 0 1px 0 rgba(255,255,255,.95);background:linear-gradient(168deg,#ffffff,#f7f7f5 55%,#efefed);color:#17171c}
.lanyard-front{display:flex;flex-direction:column;padding:5cqw 6cqw 5.5cqw;transform:translateZ(5px)}
.lanyard-slot{width:17cqw;height:2.7cqw;margin:0 auto;border-radius:99px;background:linear-gradient(180deg,#17171c,#33333b);box-shadow:inset 0 2px 3px rgba(0,0,0,.8),0 1px 0 rgba(255,255,255,.85)}
.lanyard-toprow{margin-top:3.6cqw;display:flex;align-items:center;justify-content:space-between}
.lanyard-mark{font:900 8.5cqw/1 var(--font-space),sans-serif;letter-spacing:-.05em;color:rgba(23,23,28,.15)}
.lanyard-mark span{color:rgba(125,57,235,.38)}
.lanyard-handle{font:600 clamp(10px,3.8cqw,12px) var(--font-manrope),sans-serif;color:rgba(23,23,28,.48)}
.lanyard-photo{position:relative;margin-top:3.6cqw;flex:1 1 auto;min-height:36cqw;border-radius:4cqw;overflow:hidden;background:#ececef;box-shadow:inset 0 0 0 1px rgba(18,16,28,.06)}
.lanyard-photo img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none;filter:grayscale(1) contrast(1.06)}
.lanyard-photo-empty{height:100%;display:grid;place-content:center;text-align:center;background:linear-gradient(165deg,#f4f4f6,#e3e3e8)}
.lanyard-photo-empty span{font:900 26cqw/1 var(--font-space),sans-serif;letter-spacing:-.05em;color:rgba(23,23,28,.13)}
.lanyard-photo-empty small{font:700 2.9cqw var(--font-jet),monospace;letter-spacing:.26em;color:rgba(23,23,28,.42);margin-top:2.4cqw}
.lanyard-name{margin-top:5cqw;font:800 clamp(17px,6.8cqw,21.5px)/1.16 var(--font-space),sans-serif;letter-spacing:-.015em}
.lanyard-role{margin-top:1.5cqw;font:600 clamp(11px,4cqw,12.5px)/1.45 var(--font-manrope),sans-serif;color:rgba(23,23,28,.56)}
.lanyard-front-foot{margin-top:4.4cqw;padding-top:3.8cqw;border-top:1px solid rgba(23,23,28,.09);display:flex;align-items:center;justify-content:space-between}
.lanyard-status{display:inline-flex;align-items:center;gap:2cqw;font:700 clamp(9.5px,3.5cqw,11px) var(--font-manrope),sans-serif;color:rgba(23,23,28,.66);text-transform:capitalize}
.lanyard-status i{width:2.3cqw;height:2.3cqw;border-radius:50%;background:#8fd40f;flex:none;box-shadow:0 0 0 1.2cqw rgba(143,212,15,.18)}
.lanyard-year{font:600 clamp(9.5px,3.5cqw,11px) var(--font-jet),monospace;letter-spacing:.14em;color:rgba(23,23,28,.4)}
.lanyard-gloss{position:absolute;inset:0;pointer-events:none;background:linear-gradient(105deg,transparent calc(var(--lanyard-gloss,50%) - 32%),rgba(255,255,255,.2) var(--lanyard-gloss,50%),transparent calc(var(--lanyard-gloss,50%) + 32%))}
.lanyard-back{transform:rotateY(180deg) translateZ(5px);padding:6.5cqw 7.5cqw 6.5cqw;display:flex;flex-direction:column}
.lanyard-back .lanyard-slot{margin:0 auto 6.5cqw}
.lanyard-back-name{font:800 clamp(19px,7.6cqw,24px)/1.14 var(--font-space),sans-serif;letter-spacing:-.015em}
.lanyard-back-role{margin-top:1.8cqw;font:600 clamp(11.5px,4.2cqw,13px)/1.5 var(--font-manrope),sans-serif;color:rgba(23,23,28,.56)}
.lanyard-accent{margin-top:5.5cqw;width:11cqw;height:3px;border-radius:99px;background:#b8e62e}
.lanyard-info{margin-top:6.5cqw;display:grid;gap:5.2cqw}
.lanyard-info div{display:flex;align-items:baseline;justify-content:space-between;gap:5cqw;padding-bottom:4.4cqw;border-bottom:1px solid rgba(23,23,28,.07)}
.lanyard-info div:last-child{border-bottom:none;padding-bottom:0}
.lanyard-info dt{font:700 clamp(9px,3.3cqw,10px) var(--font-jet),monospace;letter-spacing:.18em;text-transform:uppercase;color:rgba(23,23,28,.42);flex:none}
.lanyard-info dd{font:650 clamp(11.5px,4.2cqw,13px) var(--font-manrope),sans-serif;text-align:right;overflow-wrap:anywhere}
.lanyard-back-foot{margin-top:auto;padding-top:6cqw;display:flex;align-items:center;justify-content:space-between}
.lanyard-back-foot .lanyard-mark{font-size:7cqw}
.lanyard-back-foot span:last-child{font:600 clamp(10px,3.8cqw,12px) var(--font-manrope),sans-serif;color:rgba(23,23,28,.48)}
.lanyard-back-watermark{position:absolute;right:-4cqw;bottom:9cqw;font:900 34cqw/1 var(--font-space),sans-serif;letter-spacing:-.06em;color:rgba(23,23,28,.045);pointer-events:none}
.lanyard-front{background:radial-gradient(120% 90% at 85% -10%,rgba(125,57,235,.26),transparent 55%),radial-gradient(90% 70% at -10% 0%,rgba(198,255,51,.14),transparent 50%),linear-gradient(168deg,#17171f,#0e0e13 58%,#12121a);color:#f5f5f2;border-color:rgba(255,255,255,.14);box-shadow:0 34px 60px rgba(8,6,20,.45),0 10px 20px rgba(8,6,20,.3),0 0 26px rgba(198,255,51,.08),inset 0 1px 0 rgba(255,255,255,.14)}
.lanyard-front .lanyard-slot{background:linear-gradient(180deg,#050508,#1c1c24);box-shadow:inset 0 2px 3px rgba(0,0,0,.9),0 1px 0 rgba(255,255,255,.22)}
.lanyard-front .lanyard-mark{color:rgba(255,255,255,.28)}
.lanyard-front .lanyard-mark span{color:rgba(198,255,51,.75)}
.lanyard-front .lanyard-handle{color:rgba(255,255,255,.55)}
.lanyard-front .lanyard-role{color:rgba(255,255,255,.58)}
.lanyard-front .lanyard-front-foot{border-top-color:rgba(255,255,255,.1)}
.lanyard-front .lanyard-status{color:rgba(255,255,255,.78)}
.lanyard-front .lanyard-status i{background:#c6ff33;box-shadow:0 0 0 1.2cqw rgba(198,255,51,.16)}
.lanyard-front .lanyard-year{color:rgba(255,255,255,.42)}
.lanyard-particle{position:relative;margin-top:3.6cqw;flex:1 1 auto;min-height:36cqw;border-radius:4cqw;overflow:hidden;background:#08080d;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1),inset 0 -34px 44px -18px rgba(8,8,13,.9)}
.lanyard-particle-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 16%;display:block;pointer-events:none;opacity:.34;filter:saturate(1.15) contrast(1.05)}
.lanyard-particle-canvas{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none}
.lanyard-particle-spot{position:absolute;inset:0;pointer-events:none;background:radial-gradient(150px circle at var(--particle-x,50%) var(--particle-y,38%),rgba(198,255,51,.13),rgba(125,57,235,.08) 45%,transparent 70%)}
.lanyard-particle-chip{position:absolute;left:3.4cqw;bottom:3.2cqw;font:700 clamp(8px,3cqw,9.5px) var(--font-jet),monospace;letter-spacing:.18em;color:rgba(198,255,51,.85);background:rgba(8,8,13,.55);border:1px solid rgba(198,255,51,.28);border-radius:99px;padding:1.4cqw 2.6cqw;pointer-events:none}
.lanyard-particle-empty{position:absolute;left:0;right:0;bottom:11cqw;text-align:center;font:700 2.9cqw var(--font-jet),monospace;letter-spacing:.26em;color:rgba(255,255,255,.55);pointer-events:none}
.lanyard-hint{position:absolute;bottom:8px;left:0;right:0;text-align:center;font:700 9.5px var(--font-jet),monospace;letter-spacing:.24em;color:var(--color-on-surface-variant);opacity:.5;pointer-events:none}
`}</style>
      <div ref={shadowRef} className="lanyard-shadow" aria-hidden="true" />
      <svg className="lanyard-strap" aria-hidden="true">
        <defs>
          <linearGradient id="lanyard-strap-grad" gradientUnits="userSpaceOnUse" x1="0" y1="-820" x2="0" y2="-90">
            <stop offset="0" stopColor="#141417" stopOpacity="0" />
            <stop offset="0.55" stopColor="#141417" stopOpacity="0.55" />
            <stop offset="1" stopColor="#141417" stopOpacity="1" />
          </linearGradient>
          <linearGradient id="lanyard-weave-grad" gradientUnits="userSpaceOnUse" x1="0" y1="-820" x2="0" y2="-90">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.16" />
          </linearGradient>
        </defs>
        <path ref={(n) => { strapRefs.current[0] = n; }} className="lanyard-band" fill="none" strokeWidth={19} />
        <path ref={(n) => { strapRefs.current[1] = n; }} className="lanyard-weave" fill="none" strokeWidth={13} />
        <path ref={(n) => { strapRefs.current[2] = n; }} className="lanyard-strap-edge" fill="none" transform="translate(-7.5 0)" />
        <path ref={(n) => { strapRefs.current[3] = n; }} className="lanyard-strap-edge" fill="none" transform="translate(7.5 0)" />
      </svg>
      <div ref={markRef} className="lanyard-strap-mark" aria-hidden="true">H<span>.</span></div>
      <div
        ref={cardRef}
        className="lanyard-card"
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={i18n.lang === 'id'
          ? `Kartu ID ${profile.name}. Seret jauh untuk mengayun, klik atau Enter untuk membalik kartu.`
          : `${profile.name} ID card. Drag far to swing, click or press Enter to flip.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => { sim.current.tiltTargetX = 0; sim.current.tiltTargetY = 0; }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); flip(); }
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            if (!reduced) sim.current.vx += event.key === 'ArrowLeft' ? -380 : 380;
          }
        }}
      >
        <div className="lanyard-clip" aria-hidden="true"><i /><span /></div>
        <div className={`lanyard-flip ${flipped ? 'is-flipped' : ''} ${reduced ? 'is-reduced' : ''}`}>
          <span className="lanyard-edge e4" aria-hidden="true" />
          <span className="lanyard-edge e3" aria-hidden="true" />
          <span className="lanyard-edge e2" aria-hidden="true" />
          <span className="lanyard-edge e1" aria-hidden="true" />
          <div className="lanyard-face lanyard-front">
            <div className="lanyard-slot" aria-hidden="true" />
            <div className="lanyard-toprow">
              <span className="lanyard-mark" aria-hidden="true">H<span>.</span></span>
              <span className="lanyard-handle">@mieeeg0reng_</span>
            </div>
            <ParticlePortrait src={profile.lanyardPhoto} lang={i18n.lang} reduced={reduced} active={near && !flipped} />
            <div className="lanyard-name">{profile.name}</div>
            <div className="lanyard-role">{role}</div>
            <div className="lanyard-front-foot">
              <span className="lanyard-status"><i />{status}</span>
              <span className="lanyard-year">TJKT · 2026</span>
            </div>
            <span className="lanyard-gloss" aria-hidden="true" />
          </div>
          <div className="lanyard-face lanyard-back" aria-hidden={!flipped}>
            <div className="lanyard-slot" aria-hidden="true" />
            <div className="lanyard-back-name">{profile.name}</div>
            <div className="lanyard-back-role">{role}</div>
            <div className="lanyard-accent" aria-hidden="true" />
            <dl className="lanyard-info">
              <div><dt>{i18n.lang === 'id' ? 'Lokasi' : 'Location'}</dt><dd>{profile.location}</dd></div>
              <div><dt>Status</dt><dd>{status}</dd></div>
              <div><dt>Web</dt><dd>{websiteShort}</dd></div>
              <div><dt>GitHub</dt><dd>{githubShort}</dd></div>
              <div><dt>Instagram</dt><dd>@mieeeg0reng_</dd></div>
            </dl>
            <span className="lanyard-back-watermark" aria-hidden="true">H.</span>
            <div className="lanyard-back-foot">
              <span className="lanyard-mark" aria-hidden="true">H<span>.</span></span>
              <span>@mieeeg0reng_</span>
            </div>
            <span className="lanyard-gloss" aria-hidden="true" />
          </div>
        </div>
      </div>
      <p className="lanyard-hint" aria-hidden="true">
        {i18n.lang === 'id' ? 'TARIK JAUH · LEPAS · KLIK BUAT BALIK' : 'PULL FAR · RELEASE · CLICK TO FLIP'}
      </p>
    </div>
  );
}

function About({ profile, i18n, projectCount }: { profile: Profile; i18n: I18n; projectCount: number }) {
  // The old fact-card table gave its spot to the lanyard stage; name and
  // role live on the card itself, the remaining facts sit in the strip
  // under the grid so nothing is lost and nothing overlaps the card.
  const facts = [
    { key: 'location', label: <LocText idText="Lokasi" enText="Location" lang={i18n.lang} />, value: profile.location },
    { key: 'focus', label: <LocText idText="Fokus" enText="Focus" lang={i18n.lang} />, value: <LocText idText={profile.focus} enText={profile.focusEn} lang={i18n.lang} /> },
    { key: 'status', label: <LocText idText="Status" enText="Status" lang={i18n.lang} />, value: <LocText idText={profile.status} enText={profile.statusEn} lang={i18n.lang} /> },
  ];
  return (
    <section id="about" className="relative mx-auto max-w-6xl px-5 sm:px-8 py-16 sm:py-36 scroll-mt-16 [overflow-x:clip]">
      <SectionHeading
        index="01"
        kicker={i18n.tx('about.kicker')}
        title={i18n.tx('about.title')}
        gradient={i18n.lang === 'id' ? ['kode'] : ['code']}
      />

      <div className="grid lg:grid-cols-12 gap-10 lg:gap-10 items-start">
        <Reveal delay={120} className="relative z-0 lg:col-span-7 lg:pt-4">
          <div className="about-copy space-y-5 text-on-surface-variant/90 leading-relaxed text-base sm:text-lg max-w-[62ch]">
            <p>
              I&rsquo;m {profile.name} — <LocText idText={profile.primaryRole} enText={profile.primaryRoleEn} lang={i18n.lang} />. <LocText idText={profile.about} enText={profile.aboutEn} lang={i18n.lang} />
            </p>
            <p>
              <LocText idText={profile.aboutSecondary} enText={profile.aboutSecondaryEn} lang={i18n.lang} />
            </p>
          </div>

          <RevealGroup className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-x-6 sm:gap-y-8 mt-9 sm:mt-12" staggerMs={100}>
            {STATS.map((s) => (s.label === 'Projects shipped' ? { ...s, to: projectCount } : s)).map((s) => (
              <div key={s.label} className="reveal-item stat-sticker">
                <div className="font-display font-black text-3xl sm:text-4xl text-ink">
                  <Counter to={s.to} suffix={s.suffix} />
                </div>
                <div className="text-[10px] font-mono font-bold uppercase tracking-wide text-ink/70 mt-1.5">{s.label}</div>
              </div>
            ))}
          </RevealGroup>
        </Reveal>

        <Reveal delay={200} className="relative z-20 lg:col-span-5">
          <LanyardCard profile={profile} i18n={i18n} />
        </Reveal>
      </div>

      <Reveal delay={120} className="relative z-0 mt-8 lg:mt-14">
        <dl className="grid sm:grid-cols-3 border-t border-[color:var(--color-line-strong)]">
          {facts.map((f) => (
            <div key={f.key} className="flex items-baseline justify-between gap-4 py-3.5 sm:block sm:py-5 sm:pr-8">
              <dt className="font-mono text-[10px] font-black tracking-[0.22em] text-on-surface-variant/70 uppercase">
                {f.label}
              </dt>
              <dd className="min-w-0 text-sm sm:text-base font-black text-right sm:text-left sm:mt-1.5 text-on-surface [overflow-wrap:anywhere]">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}

/* Skill cable scrollytelling (Hilmi's sketch + clarification): the
   Skills section pins while a zoomed camera slowly follows the cable
   head down one smooth S-curve. The cable ahead of the head stays
   grey; the trail already scrolled past turns lime-to-violet. When
   the head reaches an icon node, that skill's card (the old Magic
   Bento content) opens in a panel beside the cable, over a blurred
   tech-logo backdrop. At the end the camera zooms back out to show
   the whole coloured route before the pin releases. */
type BentoCard = {
  key: string;
  label: { id: string; en: string };
  title: { id: string; en: string };
  desc: { id: string; en: string };
  icon: ReactNode;
  img: string;
  accent: string;
  span: string;
  items?: (string | { id: string; en: string })[];
  chips: string[];
  link?: { href: string; label: { id: string; en: string }; external?: boolean };
};

const CABLE_PATH =
  'M330 -70 C330 30 258 66 208 118 C150 178 104 214 116 288 C128 362 292 348 402 392 C492 428 512 472 490 542 C466 618 238 612 152 676 C84 726 150 796 254 838 C336 871 332 940 332 1070';
const CABLE_NODES = [
  { x: 208, y: 118 }, { x: 116, y: 288 }, { x: 402, y: 392 },
  { x: 490, y: 542 }, { x: 152, y: 676 }, { x: 254, y: 838 },
];
/* Fraction of total cable length where the current tip reaches each
   node (measured along the bezier), used to auto-open its card. */
const CABLE_NODE_AT = [0.128, 0.239, 0.412, 0.521, 0.725, 0.855];

/* Cubic segments of CABLE_PATH, sampled once so the camera can find
   the cable head (x, y in the 600x1000 world) for any journey
   fraction without touching the DOM. */
const CABLE_SEGMENTS: [number, number][][] = [
  [[330, -70], [330, 30], [258, 66], [208, 118]],
  [[208, 118], [150, 178], [104, 214], [116, 288]],
  [[116, 288], [128, 362], [292, 348], [402, 392]],
  [[402, 392], [492, 428], [512, 472], [490, 542]],
  [[490, 542], [466, 618], [238, 612], [152, 676]],
  [[152, 676], [84, 726], [150, 796], [254, 838]],
  [[254, 838], [336, 871], [332, 940], [332, 1070]],
];
const CABLE_POINTS: { x: number; y: number; at: number }[] = (() => {
  const pts: { x: number; y: number }[] = [];
  for (const [p0, p1, p2, p3] of CABLE_SEGMENTS) {
    for (let i = 0; i <= 60; i += 1) {
      const t = i / 60;
      const u = 1 - t;
      pts.push({
        x: u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
        y: u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
      });
    }
  }
  let total = 0;
  const withLen = pts.map((pt, i) => {
    if (i > 0) total += Math.hypot(pt.x - pts[i - 1].x, pt.y - pts[i - 1].y);
    return { ...pt, len: total };
  });
  return withLen.map((pt) => ({ x: pt.x, y: pt.y, at: total ? pt.len / total : 0 }));
})();

function cablePointAt(frac: number) {
  const f = clamp01(frac);
  let lo = 0;
  let hi = CABLE_POINTS.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (CABLE_POINTS[mid].at < f) lo = mid + 1;
    else hi = mid;
  }
  const b = CABLE_POINTS[lo];
  const a = CABLE_POINTS[Math.max(0, lo - 1)];
  const span = b.at - a.at || 1;
  const t = clamp01((f - a.at) / span);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

const smoothstep = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};

/* Scroll fraction -> cable fraction. Anchors sit on each icon with a
   smoothstep between them, so the head slows as it arrives at an
   icon (a dwell) and eases away again; the last stretch completes
   the cable while the camera zooms out for the finale. */
const CABLE_STOPS: [number, number][] = [
  [0, 0], [0.13, 0.128], [0.27, 0.239], [0.41, 0.412], [0.55, 0.521],
  [0.69, 0.725], [0.83, 0.855], [0.94, 1], [1, 1],
];
function cableJourney(scrollFrac: number) {
  const f = clamp01(scrollFrac);
  for (let i = 1; i < CABLE_STOPS.length; i += 1) {
    const [x1, y1] = CABLE_STOPS[i];
    if (f <= x1) {
      const [x0, y0] = CABLE_STOPS[i - 1];
      return y0 + (y1 - y0) * smoothstep((f - x0) / (x1 - x0 || 1));
    }
  }
  return 1;
}

function MagicBento({ i18n, heading }: { i18n: I18n; heading: ReactNode }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const currentPathRef = useRef<SVGPathElement>(null);
  const glowPathRef = useRef<SVGPathElement>(null);
  const headHaloRef = useRef<SVGCircleElement>(null);
  const headCoreRef = useRef<SVGCircleElement>(null);
  const nodeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const labelRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const reduced = useReducedMotion();
  /* React state only for what a human sees change discretely: which
     card is open and how many nodes are lit. Everything continuous
     (camera, cable head, coloured trail, heading shrink) is driven
     straight through refs from one rAF loop below — re-rendering this
     whole section (72 backdrop logos included) on every scroll frame
     was the jank Hilmi felt on his phone. */
  const [active, setActive] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [litCount, setLitCount] = useState(0);
  const activeRef = useRef(0);
  const litRef = useRef(0);
  const manualAtRef = useRef<number | null>(null);
  const targetRef = useRef(0); // raw scroll progress 0..1
  const flowRef = useRef(0); // smoothed progress chasing the target
  const geomRef = useRef({ top: 0, height: 1, vh: 800 });
  const viewRef = useRef({ w: 640, h: 640 });
  const rafRef = useRef(0);
  const lastTsRef = useRef(0);
  const reducedRef = useRef(reduced);
  useEffect(() => { reducedRef.current = reduced; }, [reduced]);

  const openCard = useCallback((next: number) => {
    if (next === activeRef.current) return;
    setLeaving(activeRef.current);
    activeRef.current = next;
    setActive(next);
  }, []);

  const cards: BentoCard[] = [
    {
      key: 'infra',
      label: { id: 'Infrastruktur', en: 'Infrastructure' },
      title: { id: 'Infrastruktur & IT Support', en: 'Infrastructure & IT Support' },
      desc: {
        id: 'Menjaga sistem tetap jalan, mendiagnosis yang rumit, dan mendokumentasikannya dengan rapi — dari jaringan sampai perangkat keras.',
        en: 'Keeping systems running, diagnosing the tricky ones, and documenting them clearly — from networks to hardware.',
      },
      icon: <LayersIcon className="h-6 w-6" />,
      img: '/skill-icons/infrastruktur.webp',
      accent: 'bg-pink text-white',
      span: 'sm:col-span-2 lg:col-span-2',
      items: [
        ...SKILLS[0].items,
        'Docker',
        'Linux / Windows Server',
        { id: 'MikroTik RouterOS & Hotspot', en: 'MikroTik RouterOS & Hotspot' },
        { id: 'Switch & VLAN Lab Sekolah', en: 'School Lab Switches & VLANs' },
        { id: 'NAS & Penyimpanan Jaringan', en: 'NAS & Network Storage' },
      ],
      chips: ['IT Support', 'Network Admin', 'MikroTik', 'Packet Tracer', 'Debian'],
    },
    {
      key: 'fullstack',
      label: { id: 'Pengembangan Web', en: 'Web Development' },
      title: { id: 'Full-Stack Development', en: 'Full-Stack Development' },
      desc: {
        id: 'Produk web dari antarmuka sampai database — katalog UMKM, sistem PKL, dan portofolio ini sendiri.',
        en: 'Web products from interface to database — the MSME catalog, the internship system, and this portfolio itself.',
      },
      icon: <CodeIcon className="h-6 w-6" />,
      img: '/skill-icons/fullstack.webp',
      accent: 'bg-yellow text-ink',
      span: 'sm:col-span-2 lg:col-span-2',
      items: SKILLS[1].items,
      chips: ['PostgreSQL / MySQL'],
      link: { href: '#projects', label: { id: 'Lihat proyek', en: 'See projects' } },
    },
    {
      key: 'android',
      label: { id: 'Aplikasi Android', en: 'Android Apps' },
      title: { id: 'Android Apps', en: 'Android Apps' },
      desc: {
        id: 'Aplikasi ringan untuk HP RAM kecil: Ramzy untuk RAM & fokus, Netly untuk belajar jaringan.',
        en: 'Lightweight apps for low-RAM phones: Ramzy for RAM & focus, Netly for learning networks.',
      },
      icon: <WrenchIcon className="h-6 w-6" />,
      img: '/skill-icons/android.webp',
      accent: 'bg-yellow text-ink',
      span: '',
      chips: ['Ramzy', 'Netly', 'Kotlin', 'Java'],
      link: { href: '#projects', label: { id: 'Lihat proyek', en: 'See projects' } },
    },
    {
      key: 'ai-tools',
      label: { id: 'Alat Developer AI', en: 'AI Developer Tools' },
      title: { id: 'AI Developer Tools', en: 'AI Developer Tools' },
      desc: {
        id: 'Alat CLI untuk workflow AI: LensaREA menjaga token dari artefak beracun, OpenCode jalan native di Termux.',
        en: 'CLI tools for AI workflows: LensaREA guards tokens from poisoned artifacts, OpenCode runs natively on Termux.',
      },
      icon: <CodeIcon className="h-6 w-6" />,
      img: '/skill-icons/ai-tools.webp',
      accent: 'bg-pink text-white',
      span: '',
      chips: ['LensaREA', 'OpenCode Termux', 'MCP', 'CLI'],
      link: { href: 'https://github.com/MHFADev/lensa-rea', label: { id: 'Buka GitHub', en: 'Open GitHub' }, external: true },
    },
    {
      key: 'network-lab',
      label: { id: 'Lab Jaringan', en: 'Network Lab' },
      title: { id: 'Network Lab & Classroom', en: 'Network Lab & Classroom' },
      desc: {
        id: 'Simulator topologi sentuh + CLI perangkat untuk siswa tanpa laptop, dan manajemen lab komputer kelas.',
        en: 'Touch topology simulator + device CLI for students without a laptop, plus classroom computer-lab management.',
      },
      icon: <LayersIcon className="h-6 w-6" />,
      img: '/skill-icons/network-lab.webp',
      accent: 'bg-yellow text-ink',
      span: 'sm:col-span-2 lg:col-span-2',
      chips: ['Netly', 'Vyrja Classroom', 'Packet Tracer'],
      link: { href: '#projects', label: { id: 'Lihat proyek', en: 'See projects' } },
    },
    {
      key: 'open-source',
      label: { id: 'Open Source', en: 'Open Source' },
      title: { id: 'Open Source / GitHub', en: 'Open Source / GitHub' },
      desc: {
        id: '13 proyek GitHub publik — aplikasi, web, game, sampai alat CLI — dibangun dan dirilis terbuka.',
        en: '13 public GitHub projects — apps, websites, a game, and CLI tools — built and released in the open.',
      },
      icon: <GitHubIcon className="h-6 w-6" />,
      img: '/skill-icons/open-source.webp',
      accent: 'bg-pink text-white',
      span: 'sm:col-span-2 lg:col-span-2',
      chips: ['Git / GitHub', '13 proyek'],
      link: { href: 'https://github.com/MHFADev', label: { id: 'Profil GitHub', en: 'GitHub profile' }, external: true },
    },
  ];

  /* One rAF loop drives everything continuous, straight through refs:
     scroll target -> exponentially damped flow (delta-time based, so
     60/90/120Hz all feel identical) -> camera, cable head, coloured
     trail, heading, nodes. No React re-render per frame, no layout
     reads per frame (geometry is cached and refreshed once per scroll
     burst / resize), and the loop stops completely once settled. */
  const applyFlow = useCallback(() => {
    const isReduced = reducedRef.current;
    const flow = flowRef.current;
    const journey = cableJourney(isReduced ? targetRef.current : flow);
    const head = cablePointAt(journey);
    const { w: vw, h: vh } = viewRef.current;
    const isDesktopCam = vw >= 560;
    const baseZoom = isDesktopCam ? 1.42 : 1.0;
    const startZoom = isDesktopCam ? 1.08 : 0.86;
    const fitZoom = Math.min(vw / 640, vh / 1060);
    const finale = isReduced ? 0 : smoothstep((flow - 0.86) / 0.12);
    const zoom = isReduced
      ? vw / 600
      : (startZoom + (baseZoom - startZoom) * smoothstep(flow / 0.13)) * (1 - finale) + fitZoom * finale;
    const activeIdx = activeRef.current;
    const nextNode = CABLE_NODES[Math.min(CABLE_NODES.length - 1, activeIdx + (journey < CABLE_NODE_AT[activeIdx] ? 0 : 1))];
    const focusX = clampTo(head.x + (nextNode.x - head.x) * 0.16, 165, 435);
    const focusY = clampTo(head.y + (nextNode.y - head.y) * 0.16 + 26, 175, 885);
    const camX = isReduced
      ? 0
      : clampTo(
          vw / 2 - (focusX * (1 - finale) + 300 * finale) * zoom,
          Math.min(60 * zoom, vw - 650 * zoom),
          Math.max(60 * zoom, vw - 650 * zoom),
        );
    const camY = isReduced
      ? 0
      : clampTo(
          vh / 2 - (focusY * (1 - finale) + 500 * finale) * zoom,
          Math.min(52, vh - 1050 * zoom),
          Math.max(52, vh - 1050 * zoom),
        );
    const camera = cameraRef.current;
    if (camera) {
      camera.style.transform = `translate3d(${camX.toFixed(1)}px, ${camY.toFixed(1)}px, 0) scale(${zoom.toFixed(4)})`;
      camera.dataset.zoom = zoom.toFixed(3);
      camera.dataset.progress = flow.toFixed(3);
    }
    const dash = (100 * (1 - (isReduced ? 1 : journey))).toFixed(2);
    if (currentPathRef.current) currentPathRef.current.style.strokeDashoffset = dash;
    if (glowPathRef.current) glowPathRef.current.style.strokeDashoffset = dash;
    const headOn = journey > 0.002 && journey < 0.999;
    if (headHaloRef.current) {
      headHaloRef.current.setAttribute('cx', head.x.toFixed(1));
      headHaloRef.current.setAttribute('cy', head.y.toFixed(1));
      headHaloRef.current.style.opacity = headOn ? '0.16' : '0';
    }
    if (headCoreRef.current) {
      headCoreRef.current.setAttribute('cx', head.x.toFixed(1));
      headCoreRef.current.setAttribute('cy', head.y.toFixed(1));
      headCoreRef.current.style.opacity = headOn ? '1' : '0';
    }
    /* Nodes counter-scale against the camera so icons stay readable
       and tappable at every zoom. In the finale they ease back a
       little and their text labels fade out entirely — at overview
       zoom the counter-scaled labels overlapped neighbouring icons
       and read as clipped ("...TRUKTUR"); icon + number alone is
       the clean finale, the card carries the words. */
    const nodeScale = isReduced ? 1 : clampTo(0.92 / zoom, 0.68, 2.1) * (1 - 0.2 * finale);
    for (const btn of nodeRefs.current) {
      if (btn) btn.style.transform = `translate(-50%, -50%) scale(${nodeScale.toFixed(3)})`;
    }
    const labelOpacity = isReduced ? 1 : 1 - finale;
    for (const label of labelRefs.current) {
      if (label) label.style.opacity = labelOpacity.toFixed(3);
    }
    if (!isReduced) {
      const shrink = smoothstep(flow / 0.16);
      if (headingRef.current) {
        headingRef.current.style.transform = `translate3d(0, ${(-20 * shrink).toFixed(1)}px, 0) scale(${(1 - 0.4 * shrink).toFixed(3)})`;
        headingRef.current.style.opacity = String(1 - 0.5 * shrink);
      }
      /* The stage rises into the space the shrinking heading frees —
         transform only, never an animated margin (layout per frame). */
      if (stageRef.current) {
        stageRef.current.style.transform = `translate3d(0, ${(-40 * shrink).toFixed(1)}px, 0)`;
      }
    }
    /* Discrete state, only when it actually changes: lit nodes and
       the auto-opened card (hysteresis stops boundary flicker, a
       manual tap holds until scroll has moved on meaningfully). */
    let lit = 0;
    for (let i = 0; i < CABLE_NODE_AT.length; i += 1) {
      if (journey >= CABLE_NODE_AT[i] - 0.02) lit = i + 1;
    }
    if (lit !== litRef.current) {
      litRef.current = lit;
      setLitCount(lit);
    }
    const manualAt = manualAtRef.current;
    if (manualAt !== null) {
      if (Math.abs(targetRef.current - manualAt) < 0.075) return;
      manualAtRef.current = null;
    }
    let next = 0;
    for (let i = 0; i < CABLE_NODE_AT.length; i += 1) {
      if (journey >= CABLE_NODE_AT[i] - 0.004) next = i;
    }
    if (next < activeRef.current && journey > CABLE_NODE_AT[activeRef.current] - 0.03) return;
    openCard(next);
  }, [openCard]);

  useEffect(() => {
    const track = trackRef.current;
    const viewport = viewportRef.current;
    if (!track || !viewport) return;
    let disposed = false;

    const measure = () => {
      const rect = track.getBoundingClientRect();
      geomRef.current = { top: rect.top + window.scrollY, height: rect.height, vh: window.innerHeight || 800 };
    };
    const readTarget = () => {
      const { top, height, vh } = geomRef.current;
      const y = window.scrollY;
      targetRef.current = reducedRef.current
        ? clamp01((vh * 0.82 - (top - y)) / Math.max(1, height * 0.92))
        : clamp01((y - top) / Math.max(1, height - vh));
    };
    const step = (now: number) => {
      rafRef.current = 0;
      if (disposed) return;
      const dt = Math.min(250, Math.max(1, now - lastTsRef.current));
      lastTsRef.current = now;
      readTarget();
      if (reducedRef.current) {
        flowRef.current = targetRef.current;
        applyFlow();
        return;
      }
      /* Heavy lag so travelling the cable feels like a journey, but
         one shared smoothed value for head, camera and colour so
         nothing trails behind anything else. */
      const diff = targetRef.current - flowRef.current;
      flowRef.current += diff * (1 - Math.exp(-dt / 420));
      const settled = Math.abs(targetRef.current - flowRef.current) < 0.0004;
      if (settled) flowRef.current = targetRef.current;
      applyFlow();
      if (!settled) rafRef.current = requestAnimationFrame(step);
    };
    const kick = (remeasure: boolean) => {
      if (remeasure) measure();
      if (!rafRef.current) {
        lastTsRef.current = performance.now();
        rafRef.current = requestAnimationFrame(step);
      }
    };
    const onScroll = () => kick(false);
    const onResize = () => kick(true);

    measure();
    readTarget();
    flowRef.current = targetRef.current;
    applyFlow();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    /* Geometry can shift when content above finishes loading; refresh
       the cache as the section approaches, never during the journey. */
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) kick(true); },
      { rootMargin: '120% 0px' },
    );
    io.observe(track);
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (Math.abs(viewRef.current.w - width) > 1 || Math.abs(viewRef.current.h - height) > 1) {
        viewRef.current = { w: width, h: height };
        applyFlow();
      }
    });
    ro.observe(viewport);
    return () => {
      disposed = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      io.disconnect();
      ro.disconnect();
    };
  }, [applyFlow]);

  // The outgoing card layer unmounts once its exit has played.
  useEffect(() => {
    if (leaving === null) return;
    const t = window.setTimeout(() => setLeaving(null), reduced ? 0 : 620);
    return () => window.clearTimeout(t);
  }, [leaving, reduced]);

  const renderCardBody = (cardData: BentoCard, index: number, entering: boolean) => (
    <>
      <span aria-hidden="true" className={`block h-2.5 border-b-[3px] border-ink ${index % 2 ? 'bg-yellow' : 'bg-pink'}`} />
      <div className="flex h-full flex-col p-3.5 sm:p-6 lg:p-7">
        <div className="flex items-start justify-between gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- local generated skill icon */}
          <img src={cardData.img} alt="" draggable={false} style={entering ? { animationDelay: '0.05s' } : undefined} className="skill-card-icon h-10 w-10 scale-110 sm:h-20 sm:w-20 object-contain drop-shadow-[0_10px_18px_rgba(0,0,0,0.45)]" />
          <span aria-hidden="true" className="font-display text-3xl sm:text-4xl font-black tracking-[-.08em] text-cotton/10">
            {String(index + 1).padStart(2, '0')}
          </span>
        </div>
        <p style={entering ? { animationDelay: '0.22s' } : undefined} className="skill-card-rise mt-1 font-mono sm:mt-4 text-[10px] font-bold uppercase tracking-[.2em] text-cyan">
          <LocText idText={cardData.label.id} enText={cardData.label.en} lang={i18n.lang} />
        </p>
        <h3 style={entering ? { animationDelay: '0.34s' } : undefined} className="skill-card-rise mt-0.5 font-display text-lg leading-tight sm:mt-2 sm:text-2xl font-black tracking-tight text-cotton">
          <LocText idText={cardData.title.id} enText={cardData.title.en} lang={i18n.lang} />
        </h3>
        <p style={entering ? { animationDelay: '0.46s' } : undefined} className="skill-card-rise mt-1.5 line-clamp-2 text-[13px] leading-snug sm:mt-3 sm:line-clamp-none sm:leading-relaxed sm:text-sm text-on-surface-variant">
          <LocText idText={cardData.desc.id} enText={cardData.desc.en} lang={i18n.lang} />
        </p>
        {cardData.items ? (
          <ul className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 sm:mt-5 sm:gap-x-4 sm:gap-y-2.5">
            {cardData.items.map((item, itemIndex) => (
              <li key={typeof item === 'string' ? item : item.en} style={entering ? { animationDelay: `${0.56 + itemIndex * 0.09}s` } : undefined} className="skill-card-rise flex items-start gap-1.5 text-[11px] leading-tight sm:items-center sm:gap-2.5 sm:text-sm text-on-surface-variant">
                <CheckIcon className="mt-px h-3.5 w-3.5 shrink-0 text-primary-container sm:mt-0 sm:h-4 sm:w-4" />
                <span>{typeof item === 'string' ? item : <LocText idText={item.id} enText={item.en} lang={i18n.lang} />}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div style={entering ? { animationDelay: '0.78s' } : undefined} className="skill-card-rise mt-2.5 flex flex-wrap gap-1.5 sm:mt-6 sm:gap-2">
          {cardData.chips.map((chip) => (
            <span key={chip} className="inline-flex items-center rounded-full border-2 border-ink bg-yellow px-2.5 py-1 text-[11px] font-black text-ink">
              {chip}
            </span>
          ))}
        </div>
        {cardData.link ? (
          <a
            href={cardData.link.href}
            {...(cardData.link.external ? { target: '_blank', rel: 'noreferrer' } : {})}
            className="mt-2.5 inline-flex min-h-11 w-fit sm:mt-5 items-center gap-1.5 rounded-full border-2 border-line-strong px-4 py-2 text-xs font-black text-cotton outline-none transition-colors hover:border-cyan hover:text-cyan focus-visible:ring-4 focus-visible:ring-[#c6ff33]"
          >
            <LocText idText={cardData.link.label.id} enText={cardData.link.label.en} lang={i18n.lang} /> ↗
          </a>
        ) : null}
        <p className="mt-auto hidden pt-6 font-mono sm:block text-[10px] font-bold uppercase tracking-[.18em] text-on-surface-variant/60">
          <LocText idText="Gulir mengikuti kabel, atau ketuk icon-nya" enText="Scroll along the cable, or tap an icon" lang={i18n.lang} />
        </p>
      </div>
      
    </>
  );


  return (
    <div
      ref={trackRef}
      data-testid="skill-scrollstory"
      className={reduced ? 'relative' : 'relative h-[385svh] sm:h-[440svh] lg:h-[510svh]'}
    >
      <div
        data-testid="skill-pin"
        className={reduced ? 'relative' : 'sticky top-0 h-[100svh] overflow-clip'}
      >
        {/* Blurred tech-logo backdrop: a static cached layer behind
            the pinned stage, never repainted by the camera. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -inset-y-10 inset-x-0">
            <TechStack i18n={i18n} backdrop />
          </div>
        </div>
        <div
          className={
            reduced
              ? 'relative z-10 mx-auto max-w-6xl px-5 py-28 sm:px-8 sm:py-36'
              : 'relative z-10 mx-auto flex h-full max-w-6xl flex-col px-4 pb-4 pt-[4.75rem] sm:px-8 sm:pb-5 sm:pt-28'
          }
        >
          <div
            ref={headingRef}
            data-testid="skill-heading"
            className="relative z-20 shrink-0 will-change-transform"
            style={reduced ? undefined : { transformOrigin: 'top left', marginBottom: '-56px' }}
          >
            {heading}
          </div>
          <div
            ref={stageRef}
            className={
              reduced
                ? 'grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-10'
                : 'grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-3 will-change-transform sm:gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-none lg:gap-10'
            }
          >
      <div
        ref={viewportRef}
        data-testid="skill-cable"
        className={
          reduced
            ? 'skill-cable-viewport relative mx-auto h-[780px] w-full max-w-[620px] overflow-clip sm:h-[880px] lg:h-[960px]'
            : 'skill-cable-viewport relative min-h-0 w-full overflow-clip'
        }
      >
        <div
          ref={cameraRef}
          data-testid="skill-camera"
          data-zoom="1"
          data-progress="0"
          className="absolute left-0 top-0 h-[1000px] w-[600px] will-change-transform"
          style={{ transformOrigin: '0 0' }}
        >
        <svg
          aria-hidden="true"
          className="absolute inset-0 h-full w-full overflow-visible"
          viewBox="0 0 600 1000"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="cable-current" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7d39eb" />
              <stop offset="45%" stopColor="#c6ff33" />
              <stop offset="100%" stopColor="#c6ff33" />
            </linearGradient>
          </defs>
          {/* the whole cable ahead of the head: grey, always there */}
          <path d={CABLE_PATH} pathLength={100} stroke="#9aa0aa" strokeWidth="8"
            vectorEffect="non-scaling-stroke" strokeLinecap="round" opacity="0.1" />
          <path
            data-testid="skill-cable-grey"
            d={CABLE_PATH} pathLength={100} stroke="#9aa0aa" strokeWidth="2.5"
            vectorEffect="non-scaling-stroke" strokeLinecap="round" opacity="0.42" />
          {/* coloured trail already scrolled past; the glow is a wide
              low-opacity copy of the same path, not a drop-shadow
              filter repainting the whole cable every frame */}
          <path
            ref={glowPathRef}
            d={CABLE_PATH}
            pathLength={100}
            stroke="#c6ff33"
            strokeWidth="10"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset="100"
            opacity="0.16"
          />
          <path
            ref={currentPathRef}
            data-testid="skill-cable-current"
            d={CABLE_PATH}
            pathLength={100}
            stroke="url(#cable-current)"
            strokeWidth="3.5"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset="100"
          />
          {/* glowing cable head with a soft tail halo */}
          <circle ref={headHaloRef} cx="330" cy="-70" r="17" fill="#c6ff33" style={{ opacity: 0 }} />
          <circle
            ref={headCoreRef}
            data-testid="skill-cable-head"
            cx="330"
            cy="-70"
            r="7"
            fill="#eaffb0"
            style={{ opacity: 0 }}
          />
        </svg>

        {cards.map((node, i) => {
          const at = CABLE_NODES[i];
          const lit = i < litCount;
          const isActive = active === i;
          return (
            <button
              key={node.key}
              ref={(el) => { nodeRefs.current[i] = el; }}
              type="button"
              data-testid={`skill-node-${node.key}`}
              aria-pressed={isActive}
              aria-label={i18n.lang === 'id' ? node.title.id : node.title.en}
              onClick={() => { manualAtRef.current = targetRef.current; openCard(i); }}
              className="group absolute z-10 flex flex-col items-center gap-1.5 outline-none"
              style={{
                left: `${(at.x / 600) * 100}%`,
                top: `${(at.y / 1000) * 100}%`,
                transform: 'translate(-50%, -50%)',
              }}
            >
              <span
                className={`relative grid h-[68px] w-[68px] place-items-center rounded-full border-[3px] p-1 transition-[border-color,background-color,box-shadow,opacity,filter,scale] duration-500 sm:h-[92px] sm:w-[92px] ${
                  isActive
                    ? 'scale-110 border-[#c6ff33] bg-surface-container shadow-[0_0_0_6px_rgba(198,255,51,0.18),0_18px_36px_rgba(0,0,0,0.45)]'
                    : lit
                      ? 'border-[#c6ff33]/70 bg-surface-container/90 shadow-[0_10px_26px_rgba(0,0,0,0.4)] group-hover:scale-105'
                      : 'border-line-strong bg-surface-container/70 opacity-75 saturate-[0.55] group-hover:scale-105 group-hover:opacity-100'
                } group-focus-visible:ring-4 group-focus-visible:ring-[#c6ff33]`}
              >
                {isActive && !reduced ? (
                  <span key={`pulse-${active}`} aria-hidden="true" className="skill-node-pulse pointer-events-none absolute inset-0 rounded-full border-[3px] border-[#c6ff33]" />
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element -- local generated skill icon */}
                <img src={node.img} alt="" draggable={false} loading="lazy" className="max-h-full max-w-full scale-[1.18] object-contain" />
                <span
                  aria-hidden="true"
                  className={`absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full border-2 border-ink font-mono text-[10px] font-black ${lit ? 'bg-[#c6ff33] text-ink' : 'bg-surface-container text-on-surface-variant'}`}
                >
                  {i + 1}
                </span>
              </span>
              <span
                ref={(el) => { labelRefs.current[i] = el; }}
                data-testid={`skill-node-label-${node.key}`}
                className={`max-w-[112px] rounded-full px-2 py-1 text-center font-mono text-[9px] font-black uppercase leading-tight tracking-[.1em] transition-colors sm:max-w-[130px] sm:px-2.5 sm:tracking-[.12em] sm:text-[10px] ${
                  isActive ? 'bg-[#c6ff33] text-ink' : 'bg-black/45 text-white/85'
                }`}
              >
                <LocText idText={node.label.id} enText={node.label.en} lang={i18n.lang} />
              </span>
            </button>
          );
        })}
        </div>
      </div>

      <article
        data-testid="skill-card"
        className={
          reduced
            ? 'relative min-h-[560px] overflow-hidden rounded-[1.75rem] border-[3px] border-ink bg-surface-container/95 shadow-[8px_10px_0_var(--color-ink)] sm:min-h-[600px]'
            : 'relative max-h-[44svh] min-h-0 overflow-hidden rounded-[1.4rem] border-[3px] border-ink bg-surface-container/95 shadow-[6px_8px_0_var(--color-ink)] sm:rounded-[1.75rem] sm:shadow-[8px_10px_0_var(--color-ink)] lg:max-h-none lg:h-full'
        }
      >
        {leaving !== null && leaving !== active ? (
          <div key={`leaving-${cards[leaving].key}`} aria-hidden="true" className="skill-card-leave pointer-events-none absolute inset-0">
            {renderCardBody(cards[leaving], leaving, false)}
          </div>
        ) : null}
        <div key={cards[active].key} className={reduced ? 'h-full' : 'skill-card-enter h-full'}>
          {renderCardBody(cards[active], active, !reduced)}
        </div>
      </article>
          </div>
        </div>
      </div>
    </div>
  );
}

function Skills({ i18n }: { i18n: I18n }) {
  return (
    <section id="skills" className="relative overflow-clip border-y border-line-strong scroll-mt-16">
      <MagicBento
        i18n={i18n}
        heading={
          <SectionHeading
            index="02"
            kicker={i18n.tx('skills.kicker')}
            title={i18n.tx('skills.title')}
            gradient={i18n.lang === 'id' ? ['keandalan'] : ['reliability']}
          />
        }
      />
    </section>
  );
}

type CoreTechIcon = { slug: string; label: string; url: string; hex?: string; category?: string };

/* Expanding tech-logo grid, inspired by the general behaviour of React
   Bits Pro's Expanding Grid but implemented here from scratch (no Pro
   registry/license, no dependency): a field of small logo tiles from the
   admin core tech stack (/api/techstack, same data the old logo strip
   used — this replaces that strip). A soft "lens" trails the pointer
   with a long, smooth lag, magnifying and colourising tiles in place
   near its centre (tiles never shift sideways) while the rest stay
   monochrome and dim; left alone the lens drifts on its own.
   Clicking a tile opens it large in the centre with a caption. */
function TechStack({ i18n, backdrop = false }: { i18n: I18n; backdrop?: boolean }) {
  const [icons, setIcons] = useState<CoreTechIcon[] | null>(null);
  const [cols, setCols] = useState(12);
  const [open, setOpen] = useState<number | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lensRef = useRef({
    x: 5.5,
    y: 2,
    tx: 5.5,
    ty: 2,
    pointer: false,
    lastPointer: 0,
    // Where autoplay drift resumes from, so leaving hover never snaps
    // the target across the field: the drift target blends in from the
    // last pointer position over ~1.2s.
    driftFromX: 5.5,
    driftFromY: 2,
    driftBlend: 0,
  });
  const reduced = useReducedMotion();
  const [near, setNear] = useState(false);

  // Own observer (not useNearViewport): the grid only exists after the
  // icons load, so the observer must (re)attach once they arrive.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '25% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [icons]);

  useEffect(() => {
    let live = true;
    fetch('/api/techstack')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => live && setIcons(Array.isArray(list) ? list : []))
      .catch(() => live && setIcons([]));
    return () => {
      live = false;
    };
  }, []);

  // Column count follows the container width: 12 desktop, fewer on phones.
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setCols(w >= 900 ? 12 : w >= 560 ? 8 : 6);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [icons]);

  const rows = cols >= 12 ? 5 : cols >= 8 ? 6 : 7;
  const tileCount = cols * rows;
  // Repeat the admin logos to fill the field; the stride keeps neighbours
  // from matching horizontally or vertically.
  const tiles = icons?.length
    ? Array.from({ length: tileCount }, (_, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        return icons[(col * 7 + row * 11 + row * row * 3) % icons.length];
      })
    : [];

  // Lens animation: transform/opacity/filter written straight to the tile
  // nodes each frame (no React re-render), paused offscreen.
  useEffect(() => {
    if (backdrop || !icons?.length || !near) return;
    let raf = 0;
    let last = performance.now();
    const started = last;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(100, now - last);
      last = now;
      const lens = lensRef.current;
      if (!lens.pointer && !reduced) {
        // Autoplay drift: a slow Lissajous wander around the field,
        // blended in from wherever the pointer left the lens so the
        // hand-off eases instead of snapping to the drift path.
        const t = (now - started) / 1000;
        const driftX = cols / 2 - 0.5 + Math.sin(t * 0.3) * (cols / 2 - 1.6);
        const driftY = rows / 2 - 0.5 + Math.sin(t * 0.45 + 1.3) * (rows / 2 - 1.1);
        lens.driftBlend = Math.min(1, lens.driftBlend + dt / 1200);
        const b = lens.driftBlend;
        const ease = b * b * (3 - 2 * b);
        lens.tx = lens.driftFromX + (driftX - lens.driftFromX) * ease;
        lens.ty = lens.driftFromY + (driftY - lens.driftFromY) * ease;
      }
      // Long, smooth follow: exponential smoothing with a ~340ms time
      // constant, so the lens takes ~1s to settle onto the pointer
      // (95% of the way) with no overshoot or jitter, frame-rate
      // independent.
      const k = reduced ? 1 : 1 - Math.exp(-dt / 340);
      lens.x += (lens.tx - lens.x) * k;
      lens.y += (lens.ty - lens.y) * k;
      for (let i = 0; i < tileCount; i++) {
        const el = tileRefs.current[i];
        if (!el) continue;
        const col = i % cols;
        const row = Math.floor(i / cols);
        const dx = col - lens.x;
        const dy = row - lens.y;
        const d2 = dx * dx + dy * dy;
        const influence = Math.exp(-d2 / 2.6);
        const scale = 0.58 + influence * 0.62;
        // Magnify in place only: no sideways displacement, the tile
        // centre never moves — scale and colour do all the work.
        el.style.transform = `scale(${scale.toFixed(3)})`;
        el.style.opacity = (0.5 + influence * 0.5).toFixed(3);
        const img = el.firstElementChild as HTMLElement | null;
        if (img) img.style.filter = `grayscale(${(1 - influence).toFixed(3)})`;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [backdrop, icons, near, cols, rows, tileCount, reduced]);

  if (!icons?.length) return null;

  const pointLens = (e: React.PointerEvent) => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return;
    const lens = lensRef.current;
    lens.pointer = true;
    lens.lastPointer = performance.now();
    lens.tx = clampTo(((e.clientX - rect.left) / rect.width) * cols - 0.5, 0, cols - 1);
    lens.ty = clampTo(((e.clientY - rect.top) / rect.height) * rows - 0.5, 0, rows - 1);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && open !== null) {
      e.preventDefault();
      setOpen(null);
      tileRefs.current[focusIdx]?.focus();
      return;
    }
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: cols,
      ArrowUp: -cols,
    };
    const delta = moves[e.key];
    if (delta === undefined) return;
    e.preventDefault();
    const next = clampTo(focusIdx + delta, 0, tileCount - 1);
    setFocusIdx(next);
    const lens = lensRef.current;
    lens.pointer = true;
    lens.tx = next % cols;
    lens.ty = Math.floor(next / cols);
    tileRefs.current[next]?.focus();
  };

  const openIcon = open !== null ? tiles[open] : null;

  if (backdrop) {
    // Blurred tech-logo field behind the skill cable: decoration only,
    // logos stay faintly coloured so the cable reads on top of them.
    const field = Array.from({ length: 72 }, (_, i) => icons[(i * 7 + Math.floor(i / 8) * 11) % icons.length]);
    return (
      <div aria-hidden="true" data-testid="skills-logo-backdrop" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="skills-logo-field grid h-full w-full grid-cols-5 content-around gap-8 p-6 opacity-[0.34] sm:grid-cols-8 sm:gap-10 sm:p-8 sm:opacity-[0.42]">
          {field.map((icon, i) => (
            <span key={i} className={`flex items-center justify-center${i >= 36 ? ' max-sm:hidden' : ''}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- runtime icon CDN, decorative backdrop */}
              <img src={icon.url} alt="" loading="lazy" draggable={false} className="h-11 w-11 object-contain sm:h-20 sm:w-20" />
            </span>
          ))}
        </div>
        {/* Uniform surface wash over the whole section: the logo
            field reads as faint texture everywhere at the same
            brightness, inside and outside the cable stage, so no
            stage rectangle can form. Follows the theme surface. */}
        <div className="absolute inset-0 bg-surface/50" />
      </div>
    );
  }

  return (
    <Reveal className="mt-16" delay={120}>
      <div
        ref={gridRef}
        role="group"
        aria-label={i18n.lang === 'id' ? 'Grid logo tech stack. Gerakkan kursor atau gunakan tombol panah, Enter membuka logo.' : 'Tech stack logo grid. Move the cursor or use arrow keys, Enter opens a logo.'}
        className="relative touch-pan-y select-none"
        style={{ aspectRatio: `${cols} / ${rows}` }}
        onPointerMove={pointLens}
        onPointerDown={pointLens}
        onPointerLeave={() => {
          const lens = lensRef.current;
          lens.pointer = false;
          lens.driftFromX = lens.tx;
          lens.driftFromY = lens.ty;
          lens.driftBlend = 0;
        }}
        onKeyDown={onKeyDown}
      >
        <div
          className="grid h-full w-full"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}
        >
          {tiles.map((icon, i) => (
            <span key={i} className="flex items-center justify-center">
              <button
                type="button"
                ref={(el) => {
                  tileRefs.current[i] = el;
                }}
                tabIndex={i === focusIdx ? 0 : -1}
                aria-label={icon.label}
                aria-expanded={open === i}
                onFocus={() => setFocusIdx(i)}
                onClick={() => setOpen(open === i ? null : i)}
                className="flex aspect-square w-[86%] items-center justify-center rounded-[22%] border-2 border-ink/70 bg-[#f4f4ee] p-[16%] shadow-[3px_4px_0_rgba(0,0,0,0.45)] outline-none will-change-transform focus-visible:ring-4 focus-visible:ring-[#c6ff33]"
                style={{ transform: 'scale(0.58)', opacity: 0.5 }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- runtime icon CDN, same as before */}
                <img
                  src={icon.url}
                  alt={icon.label}
                  loading="lazy"
                  draggable={false}
                  className="max-h-full max-w-full object-contain"
                  style={{ filter: 'grayscale(1)' }}
                />
              </button>
            </span>
          ))}
        </div>

        {/* Centre headline, fades away while a tile is open. */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center transition-opacity duration-500 motion-reduce:transition-none ${open !== null ? 'opacity-0' : 'opacity-100'}`}
        >
          <div className="rounded-[1.75rem] bg-black/40 px-7 py-5 backdrop-blur-[3px] sm:px-10 sm:py-6">
          <p className="font-display text-3xl font-black tracking-[-0.03em] text-white sm:text-5xl">
            Tech stack
          </p>
          <p className="mt-2 font-mono text-[10px] font-bold uppercase tracking-[.18em] text-white/75 sm:text-[11px]">
            <LocText
              idText={`${icons.length} teknologi inti · gerakkan kursor, ketuk logo`}
              enText={`${icons.length} core technologies · move the cursor, tap a logo`}
              lang={i18n.lang}
            />
          </p>
          </div>
        </div>

        {openIcon ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center">
            <button
              type="button"
              aria-label={i18n.lang === 'id' ? 'Tutup' : 'Close'}
              onClick={() => setOpen(null)}
              className="absolute inset-0 cursor-zoom-out bg-black/45 backdrop-blur-[2px] outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#c6ff33]"
            />
            <div className="relative flex w-[min(78vw,300px)] flex-col items-center rounded-[1.75rem] border-[3px] border-ink bg-[#f4f4ee] px-6 py-7 text-center shadow-[10px_12px_0_#c6ff33] [animation:image-arrive_.35s_ease_both] motion-reduce:[animation:none]">
              {/* eslint-disable-next-line @next/next/no-img-element -- runtime icon CDN, same as before */}
              <img src={openIcon.url} alt={openIcon.label} className="h-24 w-24 object-contain sm:h-28 sm:w-28" />
              <p className="mt-5 font-display text-2xl font-black tracking-tight text-ink">{openIcon.label}</p>
              <p className="mt-1 font-mono text-[11px] font-bold uppercase tracking-[.16em] text-ink/60">
                {openIcon.category ?? (i18n.lang === 'id' ? 'Tech stack inti' : 'Core tech stack')}
              </p>
              <button
                type="button"
                onClick={() => setOpen(null)}
                className="mt-5 inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-ink px-5 py-2 text-xs font-black text-white outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[#c6ff33]"
              >
                <LocText idText="Tutup" enText="Close" lang={i18n.lang} />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Reveal>
  );
}

function toTitle(name: string) {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

type ContributionCell = { date: string; level: number; week: number; day: number };
type ContributionData = { username: string; total: number | null; updatedAt: string; cells: ContributionCell[] };

function GitHubContributions({ profile, i18n }: { profile: Profile; i18n: I18n }) {
  const [data, setData] = useState<ContributionData | null>(null);
  const [error, setError] = useState(false);
  const username = profile.github.split('/').filter(Boolean).pop() || 'MHFADev';

  useEffect(() => {
    let live = true;
    const load = () => {
      fetch(`/api/github/contributions?username=${encodeURIComponent(username)}`, { cache: 'no-store' })
        .then((response) => response.ok ? response.json() : Promise.reject(new Error('contribution request failed')))
        .then((next) => {
          if (!live) return;
          setData(next as ContributionData);
          setError(false);
        })
        .catch(() => live && setError(true));
    };
    load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [username]);

  return (
    <section id="contributions" className="relative border-y border-line-strong scroll-mt-16">
      <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-32">
        <SectionHeading index="03" kicker={i18n.tx('activity.kicker')} title={i18n.tx('activity.title')} gradient={i18n.lang === 'id' ? ['publik'] : ['public']} />
        <PhysicsWrapper>
          <div className="contribution-panel rounded-[1.4rem] border-[3px] border-ink bg-surface-container/80 p-4 sm:rounded-[1.75rem] sm:p-8">
          <div className="flex flex-col gap-5 border-b border-line-strong pb-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-3 font-mono text-[10px] font-bold tracking-[.18em] text-cyan uppercase">
                <GitHubIcon className="h-4 w-4" />
                <span>{data?.username ?? username}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-lime" aria-hidden="true" />
                <span><LocText idText="KALENDER LANGSUNG" enText="LIVE CALENDAR" lang={i18n.lang} /></span>
              </div>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-on-surface-variant"><LocText idText="Kontribusi publik dari GitHub, diperbarui otomatis setiap lima menit saat halaman ini terbuka." enText="Public contributions from GitHub, refreshed automatically every five minutes while this page is open." lang={i18n.lang} /></p>
            </div>
            <div className="shrink-0 text-left sm:text-right">
              <div className="font-display text-4xl font-black text-cotton">{data?.total?.toLocaleString(i18n.lang === 'id' ? 'id-ID' : 'en-US') ?? '—'}</div>
              <div className="font-mono text-[10px] font-bold tracking-[.16em] text-on-surface-variant/65 uppercase"><LocText idText="kontribusi / tahun terakhir" enText="contributions / last year" lang={i18n.lang} /></div>
            </div>
          </div>
          {data ? (
            <div className="contribution-scroll mt-7" aria-label={`GitHub contribution calendar for ${data.username}`}>
              <div className="contribution-grid" role="grid" aria-label="GitHub contribution levels">
                {data.cells.map((cell) => (
                  <span
                    key={cell.date}
                    role="gridcell"
                    aria-label={`${cell.date}, activity level ${cell.level} of 4`}
                    title={`${cell.date} · activity level ${cell.level} of 4`}
                    data-level={cell.level}
                    className="contribution-cell"
                    style={{ gridColumn: cell.week + 1, gridRow: cell.day + 1 }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-7 flex min-h-28 items-center justify-center rounded-xl border border-dashed border-line-strong font-mono text-xs text-on-surface-variant/65">{error ? <LocText idText="AKTIVITAS GITHUB SEMENTARA TIDAK TERSEDIA" enText="GITHUB ACTIVITY TEMPORARILY UNAVAILABLE" lang={i18n.lang} /> : <LocText idText="MEMUAT AKTIVITAS GITHUB…" enText="LOADING GITHUB ACTIVITY…" lang={i18n.lang} />}</div>
          )}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 text-[10px] font-mono font-bold tracking-[.12em] text-on-surface-variant/65 uppercase">
            <span>{data ? <LocText idText={`Disinkronkan ${new Date(data.updatedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`} enText={`Synced ${new Date(data.updatedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`} lang={i18n.lang} /> : <LocText idText="Menyinkronkan dengan GitHub" enText="Syncing with GitHub" lang={i18n.lang} />}</span>
            <a href={profile.github} target="_blank" rel="noreferrer" className="font-black text-cyan underline decoration-cyan/40 underline-offset-4 hover:text-cotton"><LocText idText="Buka profil GitHub ↗" enText="Open GitHub profile ↗" lang={i18n.lang} /></a>
            </div>
          </div>
        </PhysicsWrapper>
      </div>
    </section>
  );
}

type ProjectIcon = { slug: string; label: string; url: string; hex?: string; category?: string };
type Project = { name: string; url: string; title: string; desc: string; titleEn?: string; descEn?: string; techStack: ProjectIcon[] };

const FALLBACK_PROJECTS: Project[] = [
  {
    name: 'infrastructure-operations.webp',
    url: '/foto/WhatsApp%20Image%202026-07-22%20at%2009.57.08.webp',
    title: 'Infrastructure Operations',
    desc: 'Reliable network, hardware, and system support shaped around clear documentation and calm incident response.',
    techStack: [
      { slug: 'linux', label: 'Linux', url: 'https://cdn.simpleicons.org/linux' },
      { slug: 'cisco', label: 'Cisco', url: 'https://cdn.simpleicons.org/cisco' },
      { slug: 'wireshark', label: 'Wireshark', url: 'https://cdn.simpleicons.org/wireshark' },
    ],
  },
  {
    name: 'support-automation.webp',
    url: '/foto/IMG_20260709_130641.webp',
    title: 'Support Automation',
    desc: 'Purpose-built tools that turn repetitive support work into fast, traceable, and human-friendly workflows.',
    techStack: [
      { slug: 'powershell', label: 'PowerShell', url: 'https://cdn.simpleicons.org/powershell' },
      { slug: 'python', label: 'Python', url: 'https://cdn.simpleicons.org/python' },
      { slug: 'windows11', label: 'Windows', url: 'https://cdn.simpleicons.org/windows11' },
    ],
  },
  {
    name: 'full-stack-platforms.webp',
    url: '/foto/WhatsApp%20Image%202026-07-09%20at%2012.06.57.webp',
    title: 'Full-Stack Platforms',
    desc: 'Polished web products built from interface to database with a focus on clarity, speed, and dependable delivery.',
    techStack: [
      { slug: 'nextdotjs', label: 'Next.js', url: 'https://cdn.simpleicons.org/nextdotjs/ffffff' },
      { slug: 'typescript', label: 'TypeScript', url: 'https://cdn.simpleicons.org/typescript' },
      { slug: 'postgresql', label: 'PostgreSQL', url: 'https://cdn.simpleicons.org/postgresql' },
    ],
  },
];


type Certificate = { name: string; url: string; title: string; issuer: string; year: string; desc: string; verifyUrl: string; titleEn?: string; descEn?: string };

function Certificates({ i18n, onOpenDownloads }: { i18n: I18n; onOpenDownloads: (focusKey: string, trigger: HTMLElement) => void }) {
  const [certificates, setCertificates] = useState<Certificate[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/api/certificates').then((response) => response.ok ? response.json() : []).then((data) => live && setCertificates(Array.isArray(data) ? data : [])).catch(() => live && setCertificates([]));
    return () => { live = false; };
  }, []);
  if (certificates?.length === 0) return null;
  return (
    <section id="certificates" className="relative border-y border-line-strong scroll-mt-16">
      <div className="relative z-10 mx-auto max-w-6xl px-5 py-16 sm:px-8 sm:py-36">
        <SectionHeading index="04" kicker={i18n.tx('certs.kicker')} title={i18n.tx('certs.title')} gradient={i18n.lang === 'id' ? ['praktik'] : ['practice']} />
        <p className="mb-8 max-w-xl text-[15px] leading-relaxed text-on-surface-variant sm:mb-12 sm:text-lg"><LocText idText="Catatan ringkas kursus dan sertifikasi yang menjaga pekerjaan tetap berpijak pada sistem nyata, bukan sekadar layar yang dipoles." enText="A compact record of the courses and certifications that keep the work grounded in real systems, not just polished screens." lang={i18n.lang} /></p>
        {certificates === null ? <div className="py-10 font-mono text-xs text-on-surface-variant/60">LOADING CREDENTIALS…</div> : <div className="grid gap-5 md:grid-cols-2">{certificates.map((certificate, index) => {
          const isPdf = certificate.name.toLowerCase().endsWith('.pdf');
          return <Reveal key={certificate.name} delay={index * 80}><article className="certificate-card group relative overflow-hidden rounded-[1.4rem] border-[3px] border-ink bg-surface-container/80 p-4 sm:rounded-[1.75rem] sm:p-6">
            <div className="certificate-preview relative mb-5 flex aspect-[16/10] items-center justify-center overflow-hidden rounded-xl border-2 border-ink bg-surface sm:mb-6 sm:aspect-[16/9]"><span className="certificate-watermark" aria-hidden="true">{isPdf ? 'PDF' : 'CERT'}</span>{isPdf ? <div className="relative z-[1] text-center"><div className="font-display text-5xl font-black text-pink">PDF</div><div className="mt-2 font-mono text-[10px] tracking-[.2em] text-on-surface-variant">CREDENTIAL FILE</div></div> : <img src={certificate.url} alt={`${certificate.title || 'Certificate'} preview`} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />}</div>
            <div className="flex items-start justify-between gap-4"><div><p className="font-mono text-[10px] font-bold tracking-[.18em] text-cyan">{certificate.issuer || (i18n.lang === 'id' ? 'SERTIFIKASI' : 'CERTIFICATION')} {certificate.year ? `· ${certificate.year}` : ''}</p><h3 className="mt-2 font-display text-2xl font-black tracking-tight text-cotton"><LocText idText={certificate.title || toTitle(certificate.name)} enText={certificate.titleEn} lang={i18n.lang} /></h3></div><span className="certificate-mark" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span></div>{certificate.desc ? <p className="mt-4 text-sm leading-relaxed text-on-surface-variant"><LocText idText={certificate.desc} enText={certificate.descEn} lang={i18n.lang} /></p> : null}<div className="mt-6 flex flex-wrap gap-3"><button type="button" onClick={(event) => onOpenDownloads(`cert:${certificate.name}`, event.currentTarget)} className="cartoon-button inline-flex min-h-12 items-center rounded-full px-5 py-2 text-xs font-black"><LocText idText="Unduh sertifikat" enText="Download certificate" lang={i18n.lang} /></button>{certificate.verifyUrl ? <a href={certificate.verifyUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 py-2 text-xs font-bold text-cyan hover:border-cyan"><LocText idText="Verifikasi kredensial" enText="Verify credential" lang={i18n.lang} /></a> : null}</div>
          </article></Reveal>;
        })}</div>}
      </div>
    </section>
  );
}


/* Download folder popup: CV + certificates from the admin data, presented
   as papers spreading out of an opening folder over a blurred page.
   Original implementation; files come from /api/cv and /api/certificates. */
type DownloadFile = {
  key: string;
  title: string;
  subtitle: string;
  href: string;
  downloadName: string;
  thumb: string | null;
  badge: string;
};

function DownloadFolderPopup({ i18n, profile, focusKey, onClose }: { i18n: I18n; profile: Profile; focusKey: string; onClose: () => void }) {
  const id = i18n.lang === 'id';
  const [certificates, setCertificates] = useState<Certificate[] | null>(null);
  const [shown, setShown] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const focusedOnceRef = useRef(false);

  useEffect(() => {
    let live = true;
    fetch('/api/certificates')
      .then((response) => (response.ok ? response.json() : []))
      .then((data) => live && setCertificates(Array.isArray(data) ? data : []))
      .catch(() => live && setCertificates([]));
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => live && setShown(true)));
    return () => { live = false; cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])'))
        .filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const files: DownloadFile[] = [
    ...(profile.cvFileName ? [{
      key: 'cv',
      title: `CV — ${profile.shortName}`,
      subtitle: profile.cvFileName,
      href: '/api/cv',
      downloadName: profile.cvFileName.toLowerCase().endsWith('.pdf') ? profile.cvFileName : 'cv.pdf',
      thumb: null,
      badge: 'CV',
    }] : []),
    ...(certificates ?? []).map((certificate) => {
      const isPdf = certificate.name.toLowerCase().endsWith('.pdf');
      return {
        key: `cert:${certificate.name}`,
        title: (id ? certificate.title : certificate.titleEn || certificate.title) || toTitle(certificate.name),
        subtitle: [certificate.issuer, certificate.year].filter(Boolean).join(' · ') || certificate.name,
        href: certificate.url,
        downloadName: certificate.name,
        thumb: isPdf ? null : certificate.url,
        badge: isPdf ? 'PDF' : 'CERT',
      };
    }),
  ];
  const loading = certificates === null;
  const spread = files.slice(0, 6);
  const extra = files.slice(6);
  const open = shown && !loading;

  useEffect(() => {
    if (!open || focusedOnceRef.current) return;
    focusedOnceRef.current = true;
    const target = dialogRef.current?.querySelector<HTMLElement>(`[data-download-key="${CSS.escape(focusKey)}"]`)
      ?? dialogRef.current?.querySelector<HTMLElement>('[data-download-key]')
      ?? closeRef.current;
    target?.focus({ preventScroll: true });
  }, [open, focusKey]);

  const mid = (spread.length - 1) / 2;
  return (
    <div className={`folder-popup-backdrop${shown ? ' is-shown' : ''}`} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={id ? 'Unduh CV dan sertifikat' : 'Download CV and certificates'}
        className="folder-popup"
      >
        <button ref={closeRef} type="button" onClick={onClose} aria-label={id ? 'Tutup' : 'Close'} className="folder-popup-close">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        <h2 className="folder-popup-title">{id ? 'Pilih file untuk diunduh' : 'Pick a file to download'}</h2>
        <div className={`folder-stage${open ? ' is-open' : ''}`} data-count={spread.length}>
          <div className="folder-back" aria-hidden="true">
            <span className="folder-tab">{id ? 'CV & Sertifikat' : 'CV & Certificates'}</span>
          </div>
          {spread.map((file, index) => {
            const rel = index - mid;
            return (
              <a
                key={file.key}
                href={file.href}
                download={file.downloadName}
                data-download-key={file.key}
                aria-label={`${id ? 'Unduh' : 'Download'} ${file.title}`}
                className={`folder-paper${file.key === focusKey ? ' is-picked' : ''}`}
                style={{
                  '--rel': rel,
                  '--rot': `${rel * 6}deg`,
                  '--arc': `${Math.max(0, 26 - Math.abs(rel) * 13)}px`,
                  '--delay': `${120 + index * 80}ms`,
                  zIndex: 10 + index,
                } as CSSProperties}
              >
                {file.thumb ? (
                  <span className="folder-paper-thumb">{/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={file.thumb} alt="" loading="lazy" /></span>
                ) : (
                  <span className="folder-paper-doc" aria-hidden="true">
                    <span className="folder-paper-badge">{file.badge}</span>
                    <span className="folder-paper-line" style={{ width: '88%' }} />
                    <span className="folder-paper-line" style={{ width: '72%' }} />
                    <span className="folder-paper-line" style={{ width: '80%' }} />
                  </span>
                )}
                <span className="folder-paper-title">{file.title}</span>
                <span className="folder-paper-sub">{file.subtitle}</span>
                <span className="folder-paper-cta" aria-hidden="true">↓ {id ? 'Unduh' : 'Download'}</span>
              </a>
            );
          })}
          {loading ? <p className="folder-popup-note">{id ? 'Memuat file…' : 'Loading files…'}</p> : null}
          {!loading && files.length === 0 ? (
            <p className="folder-popup-note">{id ? 'Belum ada CV atau sertifikat yang diunggah.' : 'No CV or certificates uploaded yet.'}</p>
          ) : null}
          <div className="folder-front" aria-hidden="true">
            <span className="folder-front-label">{id ? 'CV & Sertifikat' : 'CV & Certificates'}</span>
            {!loading && files.length > 0 ? <span className="folder-front-count">{files.length} {id ? 'file' : files.length === 1 ? 'file' : 'files'}</span> : null}
          </div>
        </div>
        {extra.length > 0 ? (
          <div className="folder-extra">
            {extra.map((file) => (
              <a key={file.key} href={file.href} download={file.downloadName} data-download-key={file.key} className="folder-extra-row">
                <span className="folder-extra-badge" aria-hidden="true">{file.badge}</span>
                <span className="folder-extra-text"><strong>{file.title}</strong><small>{file.subtitle}</small></span>
                <span aria-hidden="true">↓</span>
              </a>
            ))}
          </div>
        ) : null}
        <p className="folder-popup-hint">{id ? 'Ketuk kertasnya untuk mengunduh' : 'Tap a paper to download'}</p>
      </div>
    </div>
  );
}

/* GitHub-project catalogue lives in @/lib/github-projects (shared with
   the admin panel); admin overrides arrive via /api/github-projects. */


/* Project-distribution meter, inspired by React Bits' ContextMeter but
   rebuilt for this site (no extra dependency): a segmented dial of the
   visible GitHub projects grouped by kind, expanding to a per-group
   breakdown. Counts come from the live catalogue/admin overrides, so
   hiding a project in admin moves its slice to "not shown". */
const PROJECT_GROUPS: { id: string; en: string; color: string; slugs: string[] }[] = [
  { id: 'Android & Termux', en: 'Android & Termux', color: '#c6ff33', slugs: ['ramzy', 'netly', 'opencode-termux'] },
  { id: 'Web & sistem', en: 'Web & systems', color: '#ff5cbb', slugs: ['politeknik-ssr', 'umkm-kemayoran', 'new-porto', 'ramzy-landing'] },
  { id: 'Alat developer', en: 'Developer tools', color: '#42dcff', slugs: ['lensa-rea', 'smartsort-cli', 'github-profile'] },
  { id: 'Lab, game & vision', en: 'Lab, game & vision', color: '#ffd23f', slugs: ['vyrja-classroom', 'aetheria-pixels', 'handtracking-ar'] },
];

function ProjectContextMeter({ i18n, projects }: { i18n: I18n; projects: GithubProject[] }) {
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState(-1);
  const [focused, setFocused] = useState(-1);
  const [pinned, setPinned] = useState(-1);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const bodyId = useId();
  const id = i18n.lang === 'id';

  const limit = Math.max(projects.length, GITHUB_PROJECTS.length);
  const grouped = new Set(PROJECT_GROUPS.flatMap((g) => g.slugs));
  const items = [
    ...PROJECT_GROUPS.map((g) => ({
      label: id ? g.id : g.en,
      color: g.color,
      count: projects.filter((p) => g.slugs.includes(p.slug)).length,
    })),
    {
      label: id ? 'Lainnya' : 'Other',
      color: '#a678ff',
      count: projects.filter((p) => !grouped.has(p.slug)).length,
    },
  ].filter((item) => item.count > 0);

  const total = projects.length;
  const segments = 48;
  const ends: number[] = [];
  items.reduce((sum, item) => {
    const next = sum + item.count;
    ends.push(next / limit);
    return next;
  }, 0);
  const current = hover >= 0 ? hover : focused >= 0 ? focused : pinned;
  const chosen = items[current];
  const pct = (n: number) => `${Math.round((n / limit) * 100)}%`;
  const title = id ? 'Distribusi proyek' : 'Project mix';
  const unit = id ? 'proyek' : total === 1 ? 'project' : 'projects';

  const close = () => {
    setOpen(false);
    setHover(-1);
    setFocused(-1);
    setPinned(-1);
  };

  return (
    <div
      data-context-meter
      className="w-full max-w-[340px] tabular-nums"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          close();
          toggleRef.current?.focus({ preventScroll: true });
        }
      }}
    >
      <div className="overflow-hidden rounded-[1.4rem] border-[3px] border-ink bg-surface-container text-cotton shadow-[6px_7px_0_var(--color-ink)]">
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={`${title}: ${total} / ${limit} ${unit} ${id ? 'tampil' : 'shown'}`}
          onClick={() => (open ? close() : setOpen(true))}
          className="flex min-h-11 w-full items-center gap-3 px-3.5 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
        >
          <span
            aria-hidden="true"
            className={`relative grid shrink-0 place-items-center transition-all duration-300 motion-reduce:transition-none ${open ? 'h-[68px] w-[68px]' : 'h-10 w-10'}`}
          >
            <svg viewBox="0 0 80 80" className="h-full w-full">
              {Array.from({ length: segments }, (_, i) => {
                const owner = ends.findIndex((end) => end > (i + 0.5) / segments);
                const lit = chosen && owner === current;
                return (
                  <g key={i} transform={`rotate(${(360 * i) / segments} 40 40)`}>
                    <line
                      x1="40"
                      y1="3"
                      x2="40"
                      y2={lit ? 16 : 12}
                      stroke={items[owner]?.color ?? 'var(--color-line-strong)'}
                      strokeWidth="3.4"
                      strokeLinecap="round"
                      opacity={chosen && !lit ? 0.22 : 1}
                      style={{ transition: 'opacity 220ms ease, y2 220ms ease' }}
                    />
                  </g>
                );
              })}
            </svg>
            <span
              className={`absolute text-[13px] font-black tracking-tight transition-all duration-300 motion-reduce:transition-none ${open ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}`}
            >
              {pct(chosen?.count ?? total)}
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-black tracking-tight">{chosen?.label ?? title}</span>
            <span className="mt-0.5 block truncate text-xs font-semibold text-on-surface-variant">
              {chosen
                ? `${chosen.count} ${unit} · ${pct(chosen.count)}`
                : `${total} / ${limit} ${unit} ${id ? 'tampil' : 'shown'}`}
            </span>
          </span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className={`h-5 w-5 shrink-0 text-on-surface-variant transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>

        <div
          id={bodyId}
          aria-hidden={!open}
          inert={!open}
          className={`grid transition-all duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}
        >
          <div className="min-h-0 overflow-hidden">
            <div
              className="mx-2 mb-2 grid gap-0.5 rounded-[1rem] border-2 border-ink bg-surface p-1.5"
              onPointerLeave={() => setHover(-1)}
            >
              {items.map((item, i) => (
                <button
                  key={item.label}
                  type="button"
                  aria-pressed={pinned === i}
                  onPointerMove={(e) => {
                    if (e.pointerType === 'mouse') setHover(i);
                  }}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible')) setFocused(i);
                  }}
                  onBlur={() => setFocused(-1)}
                  onClick={() => setPinned(pinned === i ? -1 : i)}
                  className={`flex min-h-11 items-center gap-2.5 rounded-[0.7rem] px-2.5 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-lime ${current === i ? 'bg-surface-container-high' : ''}`}
                >
                  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-[3px] border border-ink" style={{ background: item.color }} />
                  <span className="min-w-0 flex-1 truncate font-bold">{item.label}</span>
                  <span aria-hidden="true" className="flex h-[5px] w-14 shrink-0 overflow-hidden rounded-full bg-line-strong">
                    <span
                      className="block h-full rounded-full transition-all duration-300 motion-reduce:transition-none"
                      style={{
                        background: item.color,
                        width: open ? `${(item.count / limit) * 100}%` : '0%',
                        opacity: chosen && current !== i ? 0.45 : 1,
                        transitionDelay: open ? `${i * 45}ms` : '0ms',
                      }}
                    />
                  </span>
                  <span className="w-14 shrink-0 text-right text-xs font-black">
                    {item.count} · {pct(item.count)}
                  </span>
                </button>
              ))}
              <div className="flex items-center justify-between gap-3 px-2.5 pb-1.5 pt-2 text-xs font-semibold text-on-surface-variant">
                <span>{id ? 'Tidak tampil' : 'Not shown'}</span>
                <span>
                  {limit - total} {unit}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* Curved project reel, scroll-driven: the section is tall and the panel
   sticks while page scroll scrubs through the projects (delta-based, so
   auto-slide / buttons / drag share one position and never fight scroll).
   Cards ride a shallow arc; fast movement adds capped motion blur on the
   card layer only. No WebGL, no scroll hijack, no extra dependency. */
const GALLERY_ACCENTS = ['#c6ff33', '#ff5cbb', '#42dcff', '#ffd23f'];

/* Decorative section-05 backdrop, own combination of two ideas: tilted
   reels of project previews gliding with scroll (reel gallery) receding
   into fogged depth layers (passage gallery). Pure decoration: blurred,
   dimmed, pointer-events-none, aria-hidden, behind all section content.
   The accent glow follows the gallery's centred project. */
/* One tidy system: every row shares the plane's single -4deg tilt and a
   uniform plate size/gap, so the wall reads as aligned gallery rows.
   Depth comes from symmetric scale/opacity (centre rows largest and
   brightest, outer rows receding into fog). Drift is per-row px/sec. */
const BACKDROP_ROWS = [
  { top: '1%', dir: 1, drift: 41, scale: 0.78, opacity: 0.52 },
  { top: '18%', dir: -1, drift: 47, scale: 0.9, opacity: 0.72 },
  { top: '35%', dir: 1, drift: 54, scale: 1.04, opacity: 0.96 },
  { top: '52%', dir: -1, drift: 54, scale: 1.04, opacity: 0.96 },
  { top: '69%', dir: 1, drift: 47, scale: 0.9, opacity: 0.72 },
  { top: '86%', dir: -1, drift: 41, scale: 0.78, opacity: 0.52 },
] as const;

type BackdropImage = { src: string; source: 'admin' | 'github' | 'world' };

/* Mixed pool so the wall feels crowded with real work: admin-saved photo
   projects first-class, GitHub previews, and Jelajahi Dunia scenes,
   round-robin interleaved so neighbours never share a source run. */
function buildBackdropPool(admin: Project[] | null, github: GithubProject[], world: VisibleWorldScene[]): BackdropImage[] {
  const groups: BackdropImage[][] = [
    (admin ?? []).map((p) => ({ src: p.url, source: 'admin' as const })),
    github.map((p) => ({ src: `/projects/${p.slug}.webp`, source: 'github' as const })),
    world.map((scene) => ({ src: scene.img, source: 'world' as const })),
  ];
  const seen = new Set<string>();
  const pool: BackdropImage[] = [];
  const longest = Math.max(0, ...groups.map((g) => g.length));
  for (let i = 0; i < longest; i += 1) {
    for (const group of groups) {
      const item = group[i];
      if (item && item.src && !seen.has(item.src)) {
        seen.add(item.src);
        pool.push(item);
      }
    }
  }
  return pool;
}

/* Per-row sequence: a coprime stride walks the whole pool so adjacent
   plates (and the plate above/below) are never the same image. */
function backdropSequence(pool: BackdropImage[], rowIndex: number): BackdropImage[] {
  const count = Math.min(10, pool.length);
  let stride = 7;
  while (stride > 1 && pool.length % stride === 0) stride -= 1;
  return Array.from({ length: count }, (_, k) => pool[(rowIndex * 3 + k * stride) % pool.length]);
}

function ProjectsBackdrop({ images, accent }: { images: BackdropImage[]; accent: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const driftRef = useRef(0);
  const scrollRef = useRef(0);
  const reduced = useReducedMotion();
  const near = useNearViewport(rootRef, '15% 0px');
  const poolKey = images.map((image) => image.src).join('|');

  useEffect(() => {
    const rows = rowRefs.current;
    const place = () => {
      rows.forEach((row, i) => {
        if (!row) return;
        const cfg = BACKDROP_ROWS[i];
        const period = (row.scrollWidth / 2) * cfg.scale;
        if (!period) return;
        const travel = ((driftRef.current * (cfg.drift / 50) + scrollRef.current * (cfg.drift / 50)) % period + period) % period;
        const x = cfg.dir === 1 ? -travel : travel - period;
        row.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0) scale(${cfg.scale})`;
      });
    };
    if (reduced || !near) {
      place();
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const root = rootRef.current;
      if (root) {
        /* Frame-rate independent drift: ~50px/sec base, eased scroll
           contribution so neither ever steps or jumps. */
        const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
        driftRef.current += dt * (window.innerWidth < 768 ? 26 : 50);
        const rect = root.getBoundingClientRect();
        const vh = window.innerHeight;
        const progress = clamp01((vh - rect.top) / Math.max(1, rect.height + vh));
        const target = progress * 900;
        scrollRef.current += (target - scrollRef.current) * (1 - Math.exp(-dt / 0.12));
        place();
      }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [near, reduced, poolKey]);

  if (images.length === 0) return null;
  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-projects-backdrop=""
      className="pointer-events-none absolute inset-y-0 left-1/2 z-0 w-screen -translate-x-1/2"
    >
      {/* Sticky viewport layer: the reels stay behind the content for the
          whole tall section without a section-sized blur repaint. */}
      <div className="sticky top-0 h-svh overflow-hidden" style={{ perspective: '1100px' }}>
      {/* Accent glow synced to the centred gallery project. */}
      <div
        key={accent}
        className="absolute inset-0 [animation:image-arrive_.8s_ease_both] motion-reduce:[animation:none]"
        style={{ background: `radial-gradient(52% 30% at 50% 46%, ${accent}2e, transparent 70%)` }}
      />
      {/* Single tilted plane: all rows parallel, uniform plates and gaps. */}
      <div className="absolute inset-[-6%_-4%] opacity-40 [filter:blur(2px)_grayscale(25%)_saturate(0.95)] sm:opacity-[0.58] sm:[filter:blur(3px)_grayscale(18%)_saturate(1.05)]" style={{ transform: 'rotate(-4deg)' }}>
        {BACKDROP_ROWS.map((cfg, rowIndex) => {
          const seq = backdropSequence(images, rowIndex);
          return (
            <div
              key={rowIndex}
              ref={(el) => { rowRefs.current[rowIndex] = el; }}
              data-backdrop-row={rowIndex}
              className={`absolute left-[-10%] w-max origin-left gap-4 will-change-transform ${rowIndex > 2 ? 'hidden sm:flex' : 'flex'}`}
              style={{ top: cfg.top, opacity: cfg.opacity, transform: `scale(${cfg.scale})` }}
            >
              {[...seq, ...seq].map((image, i) => (
                <span
                  key={`${image.src}-${i}`}
                  data-backdrop-source={image.source}
                  className="block aspect-[16/10] w-[104px] shrink-0 overflow-hidden rounded-lg border border-line-strong sm:w-[188px] lg:w-[220px]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- decorative reuse of site imagery */}
                  <img src={image.src} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                </span>
              ))}
            </div>
          );
        })}
      </div>
      {/* Passage fog + readability scrim: fades reels into the section
          background at the edges and behind the content column. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(to bottom, var(--color-surface) 0%, transparent 12%, transparent 88%, var(--color-surface) 100%), linear-gradient(to right, var(--color-surface) 0%, transparent 14%, transparent 86%, var(--color-surface) 100%), radial-gradient(72% 52% at 50% 50%, color-mix(in srgb, var(--color-surface) 38%, transparent), transparent 78%)',
        }}
      />
      </div>
    </div>
  );
}

function GithubProjectGallery({ i18n, projects, onCenterChange }: { i18n: I18n; projects: GithubProject[]; onCenterChange?: (index: number) => void }) {
  const total = projects.length;
  const panelRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const reduced = useReducedMotion();
  const near = useNearViewport(panelRef, '10% 0px');
  const [center, setCenter] = useState(0);

  const offsetRef = useRef(0);
  const offsetTargetRef = useRef(0);
  const velocityRef = useRef(0);
  const autoDirRef = useRef<1 | -1>(1);
  const lastScrollRef = useRef(0);
  const scrollYRef = useRef(0);
  const velSmoothRef = useRef(0);
  const blurRef = useRef(0);
  const dragRef = useRef<{ id: number; startX: number; lastX: number; lastT: number; moved: boolean; captured: boolean } | null>(null);
  const hoverRef = useRef(false);
  const focusRef = useRef(false);
  const lastInteractRef = useRef(0);
  const suppressClickRef = useRef(0);
  const centerRef = useRef(0);
  const onCenterChangeRef = useRef(onCenterChange);
  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
  });

  // Finite reel (scroll has a start and an end): no wrap-around.
  const wrapDelta = useCallback((d: number) => d, []);
  const clampOffset = useCallback(
    (v: number) => Math.max(0, Math.min(Math.max(0, total - 1), v)),
    [total],
  );

  const spacing = useCallback(() => {
    const el = panelRef.current;
    if (!el) return 300;
    const v = parseFloat(getComputedStyle(el).getPropertyValue('--gs'));
    return Number.isFinite(v) && v > 0 ? v : 300;
  }, []);

  const render = useCallback(() => {
    const gap = spacing();
    const offset = offsetRef.current;
    projects.forEach((_, i) => {
      const el = cardRefs.current[i];
      if (!el) return;
      const rel = wrapDelta(i - offset);
      const dist = Math.abs(rel);
      const x = rel * gap;
      const y = Math.pow(Math.min(dist, 3.4), 1.55) * 15;
      const rotateY = Math.max(-52, Math.min(52, -rel * 19));
      const rotateZ = Math.max(-7, Math.min(7, rel * 2.4));
      const scale = 1 - Math.min(dist, 3) * 0.075;
      el.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotateY(${rotateY.toFixed(1)}deg) rotateZ(${rotateZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      el.style.opacity = dist > 3.55 ? '0' : String(Math.max(0.18, 1 - Math.max(0, dist - 1.6) * 0.38));
      el.style.zIndex = String(100 - Math.round(dist * 10));
      el.style.visibility = dist > 3.65 ? 'hidden' : 'visible';
      el.style.pointerEvents = dist > 3.55 ? 'none' : 'auto';
      el.style.boxShadow = dist < 0.5
        ? `12px 14px 0 ${GALLERY_ACCENTS[i % GALLERY_ACCENTS.length]}`
        : '7px 8px 0 rgba(0,0,0,0.85)';
    });
    const idx = Math.max(0, Math.min(total - 1, Math.round(offset)));
    if (idx !== centerRef.current) {
      centerRef.current = idx;
      setCenter(idx);
      onCenterChangeRef.current?.(idx);
    }
  }, [spacing, total, wrapDelta, projects]);

  const goTo = useCallback(
    (index: number) => {
      const target = clampOffset(index);
      lastInteractRef.current = performance.now();
      velocityRef.current = 0;
      offsetTargetRef.current = target;
      if (reduced) {
        offsetRef.current = target;
        render();
      }
    },
    [clampOffset, reduced, render],
  );

  const step = useCallback(
    (dir: 1 | -1) => {
      lastInteractRef.current = performance.now();
      velocityRef.current = 0;
      offsetTargetRef.current = clampOffset(Math.round(offsetTargetRef.current) + dir);
      if (reduced) {
        offsetRef.current = offsetTargetRef.current;
        render();
      }
    },
    [clampOffset, reduced, render],
  );

  useEffect(() => {
    render();
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [render]);

  // Page scroll scrubs the reel while the panel is stuck: scroll *deltas*
  // move the shared target, so auto-slide/buttons/drag never jump when
  // scroll takes over or lets go. No wheel hijack — the page scrolls
  // normally through the tall section and out the other side.
  useEffect(() => {
    if (reduced || total < 2) return;
    scrollYRef.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - scrollYRef.current;
      scrollYRef.current = y;
      const section = sectionRef.current;
      const sticky = stickyRef.current;
      if (!section || !sticky || delta === 0) return;
      if (Math.abs(delta) > window.innerHeight * 1.2) return; // anchor jump: resync only
      const rect = section.getBoundingClientRect();
      const stickyTop = parseFloat(getComputedStyle(sticky).top) || 0;
      const stuck = rect.top <= stickyTop + 1 && rect.bottom >= stickyTop + sticky.offsetHeight - 1;
      if (!stuck) return;
      const travel = Math.max(1, section.offsetHeight - sticky.offsetHeight);
      const pxPerCard = travel / (total - 1);
      offsetTargetRef.current = clampOffset(offsetTargetRef.current + delta / pxPerCard);
      velocityRef.current = 0;
      lastScrollRef.current = performance.now();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [clampOffset, reduced, total]);

  useEffect(() => {
    if (!near || reduced) return;
    const trackEl = trackRef.current;
    let raf = 0;
    let last = performance.now();
    let prevOffset = offsetRef.current;
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!dragRef.current) {
        if (Math.abs(velocityRef.current) > 0.35) {
          // Drag inertia, then snap to the nearest card.
          offsetRef.current = clampOffset(offsetRef.current + velocityRef.current * dt);
          offsetTargetRef.current = offsetRef.current;
          velocityRef.current *= Math.exp(-dt * 2.4);
          if (Math.abs(velocityRef.current) <= 0.35) {
            velocityRef.current = 0;
            offsetTargetRef.current = clampOffset(Math.round(offsetRef.current));
          }
        } else {
          // Auto-slide: idle and visible. Ping-pongs at the ends; scroll,
          // drag or keyboard focus pause it and user input wins. Hover alone
          // does not pause it — a resting cursor should not freeze the reel.
          const idleMs = window.innerWidth < 768 ? 6000 : 3500;
          const idle = now - lastInteractRef.current > idleMs && now - lastScrollRef.current > idleMs;
          if (idle && !focusRef.current && total > 1) {
            offsetTargetRef.current = clampOffset(offsetTargetRef.current + autoDirRef.current * dt * (window.innerWidth < 768 ? 0.13 : 0.24));
            if (offsetTargetRef.current >= total - 1 && autoDirRef.current === 1) {
              autoDirRef.current = -1;
              lastInteractRef.current = now - 1500; // brief pause at the end
            } else if (offsetTargetRef.current <= 0 && autoDirRef.current === -1) {
              autoDirRef.current = 1;
              lastInteractRef.current = now - 1500;
            }
          }
          const diff = offsetTargetRef.current - offsetRef.current;
          const scrubbing = now - lastScrollRef.current < 250;
          offsetRef.current += diff * Math.min(1, dt * (scrubbing ? 11 : 6.5));
          if (Math.abs(diff) < 0.0015) offsetRef.current = offsetTargetRef.current;
        }
      }
      render();

      // Motion blur proportional to reel velocity, on the card layer only,
      // capped hard and cleared at rest (cheap on low-end phones).
      const vel = (offsetRef.current - prevOffset) / dt;
      prevOffset = offsetRef.current;
      velSmoothRef.current += (vel - velSmoothRef.current) * 0.35;
      const speed = Math.abs(velSmoothRef.current);
      const blurCap = window.innerWidth < 768 ? 3 : 6;
      const blur = Math.max(0, Math.min(blurCap, (speed - 0.9) * 2.4));
      const track = trackRef.current;
      if (track && Math.abs(blur - blurRef.current) > 0.12) {
        blurRef.current = blur;
        if (blur < 0.15) {
          track.style.filter = '';
          track.style.transform = '';
        } else {
          const stretch = 1 + Math.min(0.028, speed * 0.008);
          const skew = Math.max(-3.5, Math.min(3.5, -velSmoothRef.current * 1.1));
          track.style.filter = `blur(${blur.toFixed(2)}px)`;
          track.style.transform = `scaleX(${stretch.toFixed(3)}) skewX(${skew.toFixed(2)}deg)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      if (trackEl) {
        trackEl.style.filter = '';
        trackEl.style.transform = '';
      }
      blurRef.current = 0;
    };
  }, [clampOffset, near, reduced, render, total]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragRef.current = { id: e.pointerId, startX: e.clientX, lastX: e.clientX, lastT: performance.now(), moved: false, captured: false };
    velocityRef.current = 0;
    lastInteractRef.current = performance.now();
    // Capture only once a real drag starts, so plain clicks still reach cards.
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - drag.lastX;
    if (Math.abs(e.clientX - drag.startX) > 6) {
      drag.moved = true;
      if (!drag.captured) {
        drag.captured = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (dx !== 0) {
      const gap = spacing();
      offsetRef.current = clampOffset(offsetRef.current - dx / gap);
      offsetTargetRef.current = offsetRef.current;
      const dt = Math.max(1, now - drag.lastT) / 1000;
      const v = -(dx / gap) / dt;
      velocityRef.current = velocityRef.current * 0.65 + v * 0.35;
      drag.lastX = e.clientX;
      drag.lastT = now;
      lastInteractRef.current = now;
      if (reduced) render();
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    lastInteractRef.current = performance.now();
    if (drag.moved) suppressClickRef.current = performance.now();
    if (reduced || Math.abs(velocityRef.current) <= 0.35) {
      velocityRef.current = 0;
      offsetTargetRef.current = clampOffset(Math.round(offsetRef.current));
      if (reduced) {
        offsetRef.current = offsetTargetRef.current;
        render();
      }
    }
  };

  const onCardClick = (e: React.MouseEvent, index: number) => {
    if (e.timeStamp - suppressClickRef.current < 250) {
      e.preventDefault();
      return;
    }
    if (Math.abs(wrapDelta(index - offsetRef.current)) > 0.5) {
      e.preventDefault();
      goTo(index);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'Enter' && e.target === e.currentTarget) {
      e.preventDefault();
      window.open(projects[centerRef.current]?.github ?? projects[0].github, '_blank', 'noopener,noreferrer');
    }
  };

  const initialTransform = (i: number) => {
    const rel = wrapDelta(i);
    const dist = Math.abs(rel);
    const y = Math.pow(Math.min(dist, 3.4), 1.55) * 15;
    const rotateY = Math.max(-52, Math.min(52, -rel * 19));
    const rotateZ = Math.max(-7, Math.min(7, rel * 2.4));
    const scale = 1 - Math.min(dist, 3) * 0.075;
    return `translate(-50%, -50%) translate3d(calc(var(--gs) * ${rel}), ${y.toFixed(1)}px, 0) rotateY(${rotateY.toFixed(1)}deg) rotateZ(${rotateZ.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
  };

  if (total === 0) return null;
  const current = projects[Math.min(center, total - 1)];

  return (
    <div ref={sectionRef} className="relative h-[185svh] motion-reduce:h-auto sm:h-[260svh] lg:h-[300svh]">
    {/* No card wrapper: the reel breaks out to the full viewport width and
        floats directly on the section background while this block sticks;
        page scroll scrubs 01 → last, then the section releases. */}
    <div ref={stickyRef} className="sticky top-[4.25rem] ml-[calc(50%-50vw)] w-screen max-w-none motion-reduce:static motion-reduce:ml-0 motion-reduce:w-auto sm:top-20 lg:top-24">
    <div
      ref={panelRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={i18n.lang === 'id' ? 'Galeri proyek GitHub, geser untuk menjelajah' : 'GitHub project gallery, drag to explore'}
      className="relative h-[332px] select-none overflow-hidden [--gs:198px] min-[400px]:h-[356px] sm:h-[500px] sm:[--gs:300px] lg:h-[560px] lg:[--gs:352px]"
      onMouseEnter={() => { hoverRef.current = true; }}
      onMouseLeave={() => { hoverRef.current = false; lastInteractRef.current = performance.now(); }}
      onFocus={() => { focusRef.current = true; }}
      onBlur={() => { focusRef.current = false; lastInteractRef.current = performance.now(); }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[16%] aspect-square w-[min(125%,980px)] -translate-x-1/2 rounded-full border border-dashed border-line-strong" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[30%] aspect-square w-[min(92%,720px)] -translate-x-1/2 rounded-full border border-line-strong opacity-60" />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[58%] h-40 w-full" viewBox="0 0 1000 160" preserveAspectRatio="none">
        <path d="M -20 30 Q 500 190 1020 30" fill="none" stroke="#c6ff33" strokeOpacity="0.35" strokeWidth="2.5" strokeDasharray="7 9" />
        <path d="M -20 62 Q 500 222 1020 62" fill="none" stroke="#ff5cbb" strokeOpacity="0.22" strokeWidth="2" strokeDasharray="3 10" />
      </svg>

      <div
        ref={trackRef}
        tabIndex={0}
        role="group"
        aria-label={i18n.lang === 'id' ? 'Kartu proyek. Gunakan tombol panah kiri dan kanan, Enter membuka GitHub kartu tengah.' : 'Project cards. Use left and right arrow keys, Enter opens the centre card on GitHub.'}
        className="absolute inset-0 cursor-grab touch-pan-y outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#c6ff33] active:cursor-grabbing"
        style={{ perspective: '1250px' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        onDragStart={(e) => e.preventDefault()}
      >
        {projects.map((p, i) => {
          const isCenter = i === center;
          return (
            <a
              key={p.slug}
              ref={(el) => { cardRefs.current[i] = el; }}
              href={p.github}
              target="_blank"
              rel="noreferrer"
              draggable={false}
              tabIndex={isCenter ? 0 : -1}
              aria-hidden={!isCenter}
              aria-label={`${p.title} — ${i18n.lang === 'id' ? 'buka di GitHub' : 'open on GitHub'}`}
              onClick={(e) => onCardClick(e, i)}
              className="absolute left-1/2 top-[45%] block w-[min(74vw,320px)] sm:w-[430px] lg:w-[470px] overflow-hidden rounded-[1.05rem] border-[3px] border-ink bg-[#15151d] text-white outline-none will-change-transform transition-[box-shadow] duration-300 focus-visible:ring-4 focus-visible:ring-[#c6ff33] sm:rounded-[1.15rem]"
              style={{ transform: initialTransform(i), zIndex: 100 - Math.round(Math.abs(wrapDelta(i)) * 10) }}
            >
              <span className="relative block aspect-[16/10] overflow-hidden border-b-[3px] border-ink">
                <Image
                  src={`/projects/${p.slug}.webp`}
                  alt={`${p.title} preview`}
                  width={1280}
                  height={800}
                  loading={i < 3 ? 'eager' : 'lazy'}
                  draggable={false}
                  className="h-full w-full object-cover"
                />
              </span>
              <span className="block px-3.5 pb-3.5 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3">
                <span className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border-2 border-ink bg-yellow px-2.5 py-1 font-mono text-[10px] font-black uppercase tracking-[.12em] text-ink">
                  {String(i + 1).padStart(2, '0')} · <LocText idText={p.category.id} enText={p.category.en} lang={i18n.lang} />
                </span>
                <span className="mt-1.5 block truncate font-display text-lg font-black tracking-tight sm:mt-2 sm:text-2xl">{p.title}</span>
              </span>
            </a>
          );
        })}
      </div>

      <p aria-hidden="true" className="pointer-events-none absolute left-5 top-4 z-[120] font-mono text-[11px] font-bold tracking-[.2em] text-on-surface-variant sm:left-8 sm:top-5">
        {String(center + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
      </p>
      <p className="pointer-events-none absolute bottom-4 left-5 z-[120] max-w-[calc(100%-9.5rem)] text-left font-mono text-[10px] font-bold uppercase leading-relaxed tracking-[.14em] text-on-surface-variant sm:bottom-5 sm:left-1/2 sm:w-max sm:max-w-[62%] sm:-translate-x-1/2 sm:text-center sm:text-[11px]">
        <LocText
          idText="Scroll untuk menjelajah · klik kartu tengah untuk membuka GitHub"
          enText="Scroll to explore · click the centre card to open GitHub"
          lang={i18n.lang}
        />
      </p>
      <div className="absolute bottom-3 right-4 z-[130] flex gap-2 sm:bottom-5 sm:right-8">
        <button
          type="button"
          aria-label={i18n.lang === 'id' ? 'Proyek sebelumnya' : 'Previous project'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => step(-1)}
          disabled={center === 0}
          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-ink bg-cotton disabled:opacity-35 sm:h-11 sm:w-11 text-lg font-black text-surface shadow-[3px_4px_0_rgba(0,0,0,0.85)] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[#c6ff33]"
        >
          ←
        </button>
        <button
          type="button"
          aria-label={i18n.lang === 'id' ? 'Proyek berikutnya' : 'Next project'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => step(1)}
          disabled={center === total - 1}
          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-ink bg-yellow disabled:opacity-35 sm:h-11 sm:w-11 text-lg font-black text-ink shadow-[3px_4px_0_rgba(0,0,0,0.85)] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-white"
        >
          →
        </button>
      </div>
    </div>

    {/* Detail for the centred project, merged into the section (no card):
        a hairline, type, chips and buttons on the section background.
        Fixed minimum height so swapping projects never shifts layout. */}
    <div className="mx-auto w-full max-w-6xl px-5 pb-1 pt-3 text-on-surface sm:px-8 sm:pb-2 sm:pt-6" aria-live="polite">
      <div key={current.slug} className="flex min-h-[228px] flex-col justify-center border-t border-line-strong pt-4 [animation:image-arrive_.45s_ease_both] motion-reduce:[animation:none] sm:min-h-[214px] sm:pt-6 md:min-h-[196px]">
        <div className="grid items-end gap-4 sm:gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-bold uppercase tracking-[.2em] text-cyan">
              {String(Math.min(center, total - 1) + 1).padStart(2, '0')} · <LocText idText={current.category.id} enText={current.category.en} lang={i18n.lang} />
            </p>
            <h4 className="mt-1.5 font-display text-[1.55rem] leading-tight font-black tracking-tight sm:mt-2 sm:text-4xl">{current.title}</h4>
            <p className="mt-2 line-clamp-3 max-w-2xl text-sm leading-relaxed text-on-surface-variant sm:mt-3 sm:line-clamp-none sm:text-base">
              <LocText idText={current.desc.id} enText={current.desc.en} lang={i18n.lang} />
            </p>
            {current.note ? (
              <p className="mt-2 font-mono text-[11px] leading-relaxed text-on-surface-variant/70">
                <LocText idText={current.note.id} enText={current.note.en} lang={i18n.lang} />
              </p>
            ) : null}
          </div>
          <div className="flex flex-col items-start gap-4 md:items-end">
            <div className="flex max-w-sm flex-wrap gap-2 md:justify-end" aria-label={`${current.title} technology stack`}>
              {current.tech.map((t) => (
                <span key={t} className="inline-flex items-center rounded-full border-2 border-ink bg-yellow px-2.5 py-1 text-[11px] font-black text-ink">
                  {t}
                </span>
              ))}
            </div>
            <div className="flex flex-wrap gap-3">
              <a
                href={current.github}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-12 items-center rounded-full border-2 border-ink bg-cotton px-5 py-2.5 text-xs font-black text-surface shadow-[3px_4px_0_rgba(0,0,0,0.85)] outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-4 focus-visible:ring-[#c6ff33] sm:min-h-11"
              >
                GitHub ↗
              </a>
              {current.live ? (
                <a
                  href={current.live}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-12 items-center rounded-full border-2 border-line-strong px-5 py-2.5 text-xs font-black text-on-surface outline-none transition-colors hover:border-cyan hover:text-cyan focus-visible:ring-4 focus-visible:ring-[#c6ff33] sm:min-h-11"
                >
                  Live ↗
                </a>
              ) : null}
            </div>
          </div>
        </div>
        <div className="mt-3 flex gap-1.5 sm:mt-5" role="group" aria-label={i18n.lang === 'id' ? 'Lompat ke proyek' : 'Jump to project'}>
          {projects.map((p, i) => (
            <button
              key={p.slug}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`${i + 1}. ${p.title}`}
              aria-current={i === center ? 'true' : undefined}
              className="group flex h-11 flex-1 items-center outline-none focus-visible:ring-2 focus-visible:ring-[#c6ff33]"
            >
              <span
                className="block w-full rounded-full transition-all duration-300"
                style={{
                  height: i === center ? 8 : 5,
                  background: i === center
                    ? GALLERY_ACCENTS[i % GALLERY_ACCENTS.length]
                    : i < center
                      ? 'color-mix(in srgb, var(--color-on-surface) 55%, transparent)'
                      : 'color-mix(in srgb, var(--color-on-surface) 18%, transparent)',
                }}
              />
            </button>
          ))}
        </div>
      </div>
    </div>
    </div>
    </div>
  );
}

function Projects({ i18n, githubProjects, worldScenes }: { i18n: I18n; githubProjects: GithubProject[]; worldScenes: VisibleWorldScene[] }) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [galleryCenter, setGalleryCenter] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const listNear = useNearViewport(listRef, '30% 0px');

  // --pp (-1 → 1) is how far each row sits from the viewport centre; the image drifts against the scroll.
  useScrollFrame(() => {
    const list = listRef.current;
    if (!list) return;
    const vh = window.innerHeight;
    list.querySelectorAll<HTMLElement>('.project-row').forEach((row) => {
      const rect = row.getBoundingClientRect();
      const p = clampTo((rect.top + rect.height / 2 - vh / 2) / (vh / 2 + rect.height / 2), -1, 1);
      row.style.setProperty('--pp', p.toFixed(3));
    });
  }, !reduced && !!projects && listNear);

  useEffect(() => {
    let live = true;
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        // Section 06 scene uploads share the photo storage folder with a
        // reserved prefix; they belong to the Jelajahi Dunia tab only.
        const photos = Array.isArray(list) ? list.filter((p) => { const n = String(p?.name ?? ''); return !n.startsWith(WORLD_IMAGE_PREFIX) && !n.startsWith(LANYARD_IMAGE_PREFIX); }) : [];
        if (live) setProjects(photos.length ? photos : FALLBACK_PROJECTS);
      })
      .catch(() => live && setProjects(FALLBACK_PROJECTS));
    return () => {
      live = false;
    };
  }, []);

  return (
    <section id="projects" className="relative mx-auto max-w-6xl px-5 sm:px-8 py-16 sm:py-36 scroll-mt-16">
      <ProjectsBackdrop
        images={buildBackdropPool(projects, githubProjects, worldScenes)}
        accent={GALLERY_ACCENTS[galleryCenter % GALLERY_ACCENTS.length]}
      />
      <div className="relative z-[1]">
        <SectionHeading
        index="05"
        kicker={i18n.tx('projects.kicker')}
        title={i18n.tx('projects.title')}
        gradient={i18n.lang === 'id' ? ['rilis'] : ['lately']}
      />

      <div ref={listRef} className="space-y-16 sm:space-y-32">
        {projects?.map((p, i) => (
          <Reveal key={p.name} delay={60}>
            <article className="project-row group relative grid lg:grid-cols-2 gap-6 lg:gap-16 items-center">
              <div className={`relative ${i % 2 === 1 ? 'lg:order-2' : ''}`}>
                <div
                  className={`project-backdrop absolute -inset-3 rounded-[1.75rem] border-[3px] border-ink pointer-events-none transition-transform duration-700 group-hover:rotate-0 project-backdrop-${(i % 3) + 1}`}
                  aria-hidden="true"
                />
                <Tilt className="relative">
                  <div className="relative rounded-2xl overflow-hidden border-[3px] border-ink bg-surface-container aspect-[16/11] animated-border shadow-[10px_12px_0_var(--color-ink)]">
                    <div className="absolute inset-0 overflow-hidden">
                      <div className="project-parallax">
                        <SmartImage
                          src={p.url}
                          alt={`${p.title || toTitle(p.name)} preview`}
                          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
                          fallback={<ProjectFallback name={p.title || toTitle(p.name)} />}
                        />
                      </div>
                    </div>
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-surface/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500"
                      aria-hidden="true"
                    />
                  </div>
                </Tilt>
              </div>

              <div className={`project-copy ${i % 2 === 1 ? 'lg:order-1 project-copy-reverse' : ''}`}>
                <div className="flex items-center gap-4 font-mono text-[11px] font-bold tracking-[0.2em] text-on-surface-variant/70 mb-5">
                  <span className="project-number">{String(i + 1).padStart(2, '0')}</span>
                  <span className="h-px w-10 bg-line-strong" aria-hidden="true" />
                  <span><LocText idText={p.title || toTitle(p.name)} enText={p.titleEn} lang={i18n.lang} /></span>
                </div>
                <h3 className="font-display font-black tracking-[-0.035em] text-[1.65rem] leading-tight sm:text-4xl text-cotton mb-3 sm:mb-4">
                  <LocText idText={p.title || toTitle(p.name)} enText={p.titleEn} lang={i18n.lang} />
                </h3>
                {p.desc && (
                  <p className="text-on-surface-variant/90 leading-relaxed mb-5 max-w-md text-[15px] sm:mb-7 sm:text-lg"><LocText idText={p.desc} enText={p.descEn} lang={i18n.lang} /></p>
                )}
                {p.techStack?.length ? (
                  <div className="flex flex-wrap gap-2" aria-label="Project technology stack">
                    {p.techStack.slice(0, 8).map((icon) => (
                      <span key={icon.slug} className="project-tech-chip inline-flex items-center gap-2 rounded-full border-2 border-ink bg-cotton px-3 py-2 text-xs font-black text-ink shadow-[3px_4px_0_var(--color-ink)]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- official runtime icon CDN */}
                        <img src={icon.url} alt="" className="h-4 w-4 object-contain" loading="lazy" />
                        {icon.label}
                      </span>
                    ))}
                    {p.techStack.length > 8 ? (
                      <span className="inline-flex items-center rounded-full border-2 border-ink bg-yellow px-3 py-2 text-xs font-black text-ink shadow-[3px_4px_0_var(--color-ink)]">+{p.techStack.length - 8}</span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </article>
          </Reveal>
        ))}

        {projects === null && (
          <Reveal delay={80}>
            <div className="flex items-center justify-center py-12">
              <span className="text-sm text-on-surface-variant/60 font-mono">LOADING PROJECTS…</span>
            </div>
          </Reveal>
        )}

        {projects?.length === 0 && (
          <Reveal delay={80}>
            <div className="border border-dashed border-line-strong rounded-2xl px-8 py-8 flex items-center justify-center text-center">
              <p className="text-sm text-on-surface-variant/60">
                No projects yet —{' '}
                <a href="#contact" className="text-primary-container font-medium underline-offset-4 hover:underline">
                  ask me about them
                </a>
                .
              </p>
            </div>
          </Reveal>
        )}
      </div>

      {githubProjects.length > 0 ? (
      <div className="mt-16 sm:mt-36">
        <div className="mb-6 grid items-start gap-4 sm:mb-10 sm:gap-6 lg:grid-cols-[1fr_auto] lg:gap-10">
          <div>
            <p className="font-mono text-[11px] font-bold tracking-[0.2em] text-on-surface-variant/70 uppercase">
              <LocText idText="Semua proyek GitHub" enText="All GitHub projects" lang={i18n.lang} />
            </p>
            <h3 className="mt-2 font-display text-3xl font-black tracking-[-0.035em] text-cotton underline decoration-lime decoration-4 underline-offset-8 sm:text-4xl">
              <LocText idText="Proyek GitHub" enText="GitHub projects" lang={i18n.lang} />
            </h3>
          </div>
          <div className="flex w-full max-w-md flex-col gap-5 lg:justify-self-end">
            <p className="text-base leading-relaxed text-on-surface-variant/90">
              <LocText
                idText="Semua proyek yang pernah saya bangun bareng Muse AI dan punya repo GitHub publik — aplikasi, web, game, sampai alat CLI. Geser galerinya; detail proyek yang di tengah tampil di bawahnya."
                enText="Every project I have built with Muse AI that has a public GitHub repo — apps, websites, a game, and CLI tools. Drag the gallery; the centred project’s details show below it."
                lang={i18n.lang}
              />
            </p>
            <ProjectContextMeter i18n={i18n} projects={githubProjects} />
          </div>
        </div>

        <GithubProjectGallery i18n={i18n} projects={githubProjects} onCenterChange={setGalleryCenter} />

        {/* Crawlable, human-visible index of the same visible projects.
            The gallery cards for non-centred projects are aria-hidden, so
            this list is the plain route to every repo for visitors (and
            search engines) that do not scrub the pinned gallery. It uses
            the exact same resolved list, so admin hidden/order overrides
            apply here too. */}
        <nav aria-label={i18n.lang === 'id' ? 'Indeks proyek GitHub' : 'GitHub project index'} className="mt-14 sm:mt-20">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
            <h4 className="font-display text-2xl font-black tracking-[-0.03em] text-cotton">
              <LocText idText="Indeks proyek" enText="Project index" lang={i18n.lang} />
            </h4>
            <p className="text-sm text-on-surface-variant/80">
              <LocText
                idText="Langsung ke repo GitHub tiap proyek, tanpa scroll galeri."
                enText="Jump straight to each project's GitHub repo, no gallery scrolling needed."
                lang={i18n.lang}
              />
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {githubProjects.map((project, i) => (
              <li
                key={project.slug}
                className="flex min-w-0 flex-col rounded-2xl border-2 border-line-strong bg-surface-container/60 p-4 transition-colors hover:border-lime sm:p-5"
              >
                <div className="mb-2 flex items-center justify-between gap-3 font-mono text-[11px] font-bold tracking-[0.18em] text-on-surface-variant/70 uppercase">
                  <span>{String(i + 1).padStart(2, '0')}</span>
                  <span className="truncate">
                    <LocText idText={project.category.id} enText={project.category.en} lang={i18n.lang} />
                  </span>
                </div>
                <h5 className="font-display text-lg font-black tracking-tight text-cotton">
                  <a
                    href={project.github}
                    target="_blank"
                    rel="noreferrer"
                    className="underline decoration-lime decoration-2 underline-offset-4 outline-none transition-colors hover:text-lime focus-visible:ring-2 focus-visible:ring-lime"
                  >
                    {project.title}
                  </a>
                </h5>
                <p className="mt-1.5 text-sm leading-relaxed text-on-surface-variant/90">
                  <LocText idText={project.desc.id} enText={project.desc.en} lang={i18n.lang} />
                </p>
                {project.note ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-on-surface-variant/70 italic">
                    <LocText idText={project.note.id} enText={project.note.en} lang={i18n.lang} />
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-3 text-xs text-on-surface-variant/70">
                  <span className="font-mono">{project.tech.join(' · ')}</span>
                  {project.live && project.live !== project.github ? (
                    <a
                      href={project.live}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-cotton underline decoration-lime decoration-2 underline-offset-4 outline-none hover:text-lime focus-visible:ring-2 focus-visible:ring-lime"
                    >
                      <LocText idText="Lihat live" enText="View live" lang={i18n.lang} />
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </nav>

      </div>
      ) : null}
      </div>
    </section>
  );
}

/* Section 06 catalogue + admin overrides live in @/lib/github-projects;
   the root component fetches overrides via /api/github-projects and the
   static defaults render first / stay as fallback on any failure.
   Presentation: an original concave carousel — the scene cards form a
   gallery wall curving around the viewer. One shared position drives
   everything: intro (-1) -> scenes (0..n-1) -> finale (n). Page scroll
   deltas scrub it while the section is pinned; drag, buttons, side-card
   clicks, keyboard and idle auto-slide move the same target, so nothing
   jumps when control changes hands. No wheel hijack. */
function WorldScroll({ i18n, section, scenes }: { i18n: I18n; section: ResolvedWorldSection; scenes: VisibleWorldScene[] }) {
  const total = scenes.length;
  const sectionRef = useRef<HTMLElement>(null);
  const stickyRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cardsLayerRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);
  const copyRefs = useRef<(HTMLDivElement | null)[]>([]);
  const parRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dimRefs = useRef<(HTMLDivElement | null)[]>([]);
  const introRef = useRef<HTMLDivElement>(null);
  const finaleRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const near = useNearViewport(sectionRef, '15% 0px');
  const [active, setActive] = useState(0);
  const scenesKey = scenes.map((scene) => `${scene.slug}:${scene.img}`).join('|');

  const posRef = useRef(-1);
  const targetRef = useRef(-1);
  const velocityRef = useRef(0);
  const autoDirRef = useRef<1 | -1>(1);
  const lastScrollRef = useRef(0);
  const scrollYRef = useRef(0);
  const velSmoothRef = useRef(0);
  const blurRef = useRef(0);
  const dragRef = useRef<{ id: number; startX: number; lastX: number; lastT: number; moved: boolean; captured: boolean } | null>(null);
  const focusRef = useRef(false);
  const lastInteractRef = useRef(0);
  const suppressClickRef = useRef(0);
  const activeRef = useRef(0);
  const scenesRef = useRef(scenes);
  useEffect(() => {
    scenesRef.current = scenes;
  });

  const clampPos = useCallback(
    (v: number) => Math.max(-1, Math.min(total, v)),
    [total],
  );

  const spacing = useCallback(() => {
    const el = stageRef.current;
    if (!el) return 420;
    const v = parseFloat(getComputedStyle(el).getPropertyValue('--ws'));
    return Number.isFinite(v) && v > 0 ? v : 420;
  }, []);

  const render = useCallback(() => {
    const gap = spacing();
    const pos = posRef.current;
    const blur = blurRef.current;
    scenesRef.current.forEach((_, i) => {
      const el = cardRefs.current[i];
      if (!el) return;
      const rel = i - pos;
      const dist = Math.abs(rel);
      const focus = clamp01(1 - dist);
      // Concave wall: neighbours swing around the viewer on an arc —
      // pushed sideways, rotated to face the centre, dropped back in z
      // and dipped along the curve.
      const x = rel * gap;
      const y = Math.pow(Math.min(dist, 3), 1.6) * 16;
      const z = -Math.min(dist, 3) * 190;
      const rotateY = clampTo(-rel * 30, -58, 58);
      const scale = 1 - Math.min(dist, 3) * 0.055;
      el.style.transform = `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(0)}px) rotateY(${rotateY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
      el.style.opacity = dist > 3.2 ? '0' : String(Math.max(0.22, 1 - Math.max(0, dist - 1.4) * 0.42));
      el.style.zIndex = String(60 - Math.round(dist * 10));
      el.style.visibility = dist > 3.3 ? 'hidden' : 'visible';
      el.style.pointerEvents = dist > 2.6 ? 'none' : 'auto';
      // Motion blur lives on the cards only (cap 6px, set by the tick
      // loop from scroll velocity); fog dims the curved-away neighbours.
      const bright = 1 - Math.min(dist, 2.4) * 0.16;
      el.style.filter = blur > 0.15 ? `blur(${blur.toFixed(2)}px) brightness(${bright.toFixed(2)})` : `brightness(${bright.toFixed(2)})`;
      const dim = dimRefs.current[i];
      if (dim) dim.style.opacity = String((1 - focus) * 0.5);
      const par = parRefs.current[i];
      if (par) par.style.translate = `${clampTo(-rel * 34, -52, 52).toFixed(1)}px 0`;
      const copy = copyRefs.current[i];
      if (copy) {
        copy.style.opacity = String(0.25 + focus * 0.75);
        copy.style.translate = `0 ${((1 - focus) * 20).toFixed(1)}px`;
      }
    });

    // Intro / finale overlays ride the same position: intro owns -1,
    // finale owns `total`; both fade and drift as scenes take over.
    const introT = clamp01(1 - (pos + 1));
    if (introRef.current) {
      introRef.current.style.opacity = String(introT);
      introRef.current.style.translate = `${(-(1 - introT) * 56).toFixed(1)}px 0`;
      introRef.current.style.pointerEvents = introT > 0.6 ? 'auto' : 'none';
      introRef.current.style.visibility = introT <= 0.02 ? 'hidden' : 'visible';
    }
    const finaleT = clamp01(pos - (total - 1));
    if (finaleRef.current) {
      finaleRef.current.style.opacity = String(finaleT);
      finaleRef.current.style.translate = `${((1 - finaleT) * 56).toFixed(1)}px 0`;
      finaleRef.current.style.pointerEvents = finaleT > 0.6 ? 'auto' : 'none';
      finaleRef.current.style.visibility = finaleT <= 0.02 ? 'hidden' : 'visible';
    }
    if (progressRef.current) {
      progressRef.current.style.transform = `scaleX(${clamp01((pos + 1) / (total + 1)).toFixed(4)})`;
    }
    const idx = Math.max(0, Math.min(total - 1, Math.round(pos)));
    if (idx !== activeRef.current) {
      activeRef.current = idx;
      setActive(idx);
    }
    const accent = scenesRef.current[idx]?.accent;
    if (glowRef.current && accent) glowRef.current.style.background = `radial-gradient(closest-side, ${accent}40, transparent 72%)`;
    if (stickyRef.current && accent) stickyRef.current.style.setProperty('--world-accent', accent);
  }, [spacing, total]);

  const goTo = useCallback(
    (index: number) => {
      lastInteractRef.current = performance.now();
      velocityRef.current = 0;
      targetRef.current = clampPos(index);
      if (reduced) {
        posRef.current = targetRef.current;
        render();
      }
    },
    [clampPos, reduced, render],
  );

  const step = useCallback(
    (dir: 1 | -1) => goTo(Math.round(targetRef.current) + dir),
    [goTo],
  );

  // Scene set changed via admin overrides: keep the position in range.
  useEffect(() => {
    targetRef.current = clampPos(targetRef.current);
    posRef.current = clampPos(posRef.current);
    render();
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [render, scenesKey]);

  // Page scroll scrubs the carousel while the section is pinned: scroll
  // deltas move the shared target, the page itself scrolls normally
  // through the tall section and out the other side.
  useEffect(() => {
    if (reduced || total < 1) return;
    scrollYRef.current = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - scrollYRef.current;
      scrollYRef.current = y;
      const sectionEl = sectionRef.current;
      const sticky = stickyRef.current;
      if (!sectionEl || !sticky || delta === 0) return;
      const rect = sectionEl.getBoundingClientRect();
      const stuck = rect.top <= 1 && rect.bottom >= sticky.offsetHeight - 1;
      if (!stuck) return;
      const travel = Math.max(1, sectionEl.offsetHeight - sticky.offsetHeight);
      const pxPerStage = travel / (total + 1);
      const proposed = targetRef.current + delta / pxPerStage;
      // Absolute stage for this scroll offset. Scroll deltas that would
      // overshoot it (entering the pin mid-step, re-entering after a fast
      // fling past the end) land exactly on it, while a deliberate offset
      // from drag/buttons/auto-slide is preserved.
      const absolute = -1 + clamp01(-rect.top / travel) * (total + 1);
      if (Math.abs(delta) > window.innerHeight * 1.2) {
        // Anchor jump or coalesced fast fling landing inside the pin:
        // resync to the absolute stage instead of dropping the movement.
        targetRef.current = absolute;
        velocityRef.current = 0;
        lastScrollRef.current = performance.now();
        return;
      }
      if (delta > 0 && proposed > absolute && targetRef.current <= absolute) targetRef.current = absolute;
      else if (delta < 0 && proposed < absolute && targetRef.current >= absolute) targetRef.current = absolute;
      else targetRef.current = clampPos(proposed);
      velocityRef.current = 0;
      lastScrollRef.current = performance.now();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [clampPos, reduced, total]);

  useEffect(() => {
    if (!near || reduced) return;
    const layerEl = cardsLayerRef.current;
    let raf = 0;
    let last = performance.now();
    let prevPos = posRef.current;
    const tick = (now: number) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000));
      last = now;
      if (!dragRef.current) {
        if (Math.abs(velocityRef.current) > 0.35) {
          posRef.current = clampPos(posRef.current + velocityRef.current * dt);
          targetRef.current = posRef.current;
          velocityRef.current *= Math.exp(-dt * 2.4);
          if (Math.abs(velocityRef.current) <= 0.35) {
            velocityRef.current = 0;
            targetRef.current = clampPos(Math.round(posRef.current));
          }
        } else {
          // Idle auto-slide between scenes only (intro/finale are reading
          // stops); ping-pongs, pauses on scroll/drag/focus.
          const inScenes = targetRef.current > -0.15 && targetRef.current < total - 0.85;
          const idle = now - lastInteractRef.current > 4000 && now - lastScrollRef.current > 4000;
          if (idle && inScenes && !focusRef.current && total > 1) {
            targetRef.current = Math.max(0, Math.min(total - 1, targetRef.current + autoDirRef.current * dt * 0.22));
            if (targetRef.current >= total - 1 && autoDirRef.current === 1) {
              autoDirRef.current = -1;
              lastInteractRef.current = now - 2200;
            } else if (targetRef.current <= 0 && autoDirRef.current === -1) {
              autoDirRef.current = 1;
              lastInteractRef.current = now - 2200;
            }
          }
          const diff = targetRef.current - posRef.current;
          const scrubbing = now - lastScrollRef.current < 250;
          posRef.current += diff * (1 - Math.exp(-dt * (scrubbing ? 11 : 6.5)));
          if (Math.abs(diff) < 0.0015) posRef.current = targetRef.current;
        }
      }
      // Motion blur from position velocity (scroll, drag throw, auto):
      // proportional, capped at 6px, cleared at rest. Slight stretch +
      // skew on the card layer sells the direction of travel.
      const vel = (posRef.current - prevPos) / dt;
      prevPos = posRef.current;
      velSmoothRef.current += (vel - velSmoothRef.current) * 0.35;
      const speed = Math.abs(velSmoothRef.current);
      blurRef.current = Math.max(0, Math.min(window.innerWidth < 768 ? 3 : 6, (speed - 0.55) * 2.6));
      const layer = cardsLayerRef.current;
      if (layer) {
        if (blurRef.current < 0.15) {
          layer.style.transform = '';
        } else {
          const stretch = 1 + Math.min(0.03, speed * 0.009);
          const skew = clampTo(-velSmoothRef.current * 1.2, -3.5, 3.5);
          layer.style.transform = `scaleX(${stretch.toFixed(3)}) skewX(${skew.toFixed(2)}deg)`;
        }
      }
      render();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      blurRef.current = 0;
      if (layerEl) layerEl.style.transform = '';
    };
  }, [clampPos, near, reduced, render, total]);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragRef.current = { id: e.pointerId, startX: e.clientX, lastX: e.clientX, lastT: performance.now(), moved: false, captured: false };
    velocityRef.current = 0;
    lastInteractRef.current = performance.now();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const now = performance.now();
    const dx = e.clientX - drag.lastX;
    if (Math.abs(e.clientX - drag.startX) > 6) {
      drag.moved = true;
      if (!drag.captured) {
        drag.captured = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
    }
    if (dx !== 0) {
      const gap = spacing();
      posRef.current = clampPos(posRef.current - dx / gap);
      targetRef.current = posRef.current;
      const dt = Math.max(1, now - drag.lastT) / 1000;
      const v = -(dx / gap) / dt;
      velocityRef.current = velocityRef.current * 0.65 + v * 0.35;
      drag.lastX = e.clientX;
      drag.lastT = now;
      lastInteractRef.current = now;
      if (reduced) render();
    }
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    dragRef.current = null;
    lastInteractRef.current = performance.now();
    if (drag.moved) suppressClickRef.current = performance.now();
    if (reduced || Math.abs(velocityRef.current) <= 0.35) {
      velocityRef.current = 0;
      targetRef.current = clampPos(Math.round(posRef.current));
      if (reduced) {
        posRef.current = targetRef.current;
        render();
      }
    }
  };

  const onCardClick = (e: React.MouseEvent, index: number) => {
    if (e.timeStamp - suppressClickRef.current < 250) return;
    if (Math.abs(index - posRef.current) > 0.5) goTo(index);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    }
  };

  // Every scene hidden in admin: drop the section entirely instead of
  // leaving an empty pinned shell behind.
  if (!total) return null;

  const initialTransform = (i: number) => {
    const rel = i + 1;
    const dist = Math.abs(rel);
    const y = Math.pow(Math.min(dist, 3), 1.6) * 16;
    const z = -Math.min(dist, 3) * 190;
    const rotateY = clampTo(-rel * 30, -58, 58);
    const scale = 1 - Math.min(dist, 3) * 0.055;
    return `translate(-50%, -50%) translate3d(calc(var(--ws) * ${rel}), ${y.toFixed(1)}px, ${z.toFixed(0)}px) rotateY(${rotateY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
  };

  return (
    <section
      id="story"
      ref={sectionRef}
      data-static={reduced ? 'true' : undefined}
      className="world-section relative border-y border-line-strong scroll-mt-16"
      style={{ '--world-stages': total + 1 } as CSSProperties}
    >
      <div ref={stickyRef} className="world-sticky sticky top-0 h-svh overflow-hidden">
        <div className="absolute inset-0 world-grid pointer-events-none" aria-hidden="true" />
        <div ref={glowRef} className="world-glow" aria-hidden="true" />
        <div className="absolute left-5 sm:left-8 top-[4.75rem] sm:top-24 z-30 flex items-center gap-3 sm:gap-4 font-mono text-[10px] sm:text-xs font-bold tracking-[0.2em] sm:tracking-[0.22em] text-on-surface-variant">
          <span className="text-yellow">06</span>
          <span><LocText idText="JELAJAHI DUNIA" enText="SCROLL THE WORLD" lang={i18n.lang} /></span>
          <span className="hidden sm:block w-24 h-px bg-line-strong" />
        </div>
        <div className="absolute right-5 sm:right-8 top-[4.75rem] sm:top-24 z-30 font-mono text-[10px] sm:text-xs font-bold tracking-[0.22em] text-on-surface-variant" aria-hidden="true">
          {String(active + 1).padStart(2, '0')} / {String(total).padStart(2, '0')}
        </div>

        <div
          ref={stageRef}
          role="region"
          aria-roledescription="carousel"
          aria-label={i18n.lang === 'id' ? 'Jelajahi dunia, dinding galeri melengkung. Seret atau gunakan tombol panah.' : 'Scroll the world, a curved gallery wall. Drag or use the arrow keys.'}
          className="world-stage absolute inset-0 select-none [--ws:56vw] sm:[--ws:400px] lg:[--ws:470px] xl:[--ws:520px]"
          onFocus={() => { focusRef.current = true; }}
          onBlur={() => { focusRef.current = false; lastInteractRef.current = performance.now(); }}
        >
          <div
            ref={cardsLayerRef}
            tabIndex={0}
            role="group"
            aria-label={i18n.lang === 'id' ? 'Kartu scene. Tombol panah kiri dan kanan berpindah scene.' : 'Scene cards. Left and right arrow keys move between scenes.'}
            className="absolute inset-0 cursor-grab touch-pan-y outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#c6ff33] active:cursor-grabbing"
            style={{ perspective: '1150px' }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onKeyDown={onKeyDown}
          >
            {scenes.map((scene, index) => (
              <article
                key={scene.slug}
                ref={(el) => { cardRefs.current[index] = el; }}
                className="world-card"
                style={{ '--scene-accent': scene.accent, transform: initialTransform(index) } as CSSProperties}
                onClick={(e) => onCardClick(e, index)}
                aria-current={active === index ? 'true' : undefined}
              >
                <div className="world-card-image">
                  <div
                    ref={(el) => { parRefs.current[index] = el; }}
                    className="world-parallax"
                  >
                    <SmartImage src={scene.img} alt={`${scene.title.en} — field work`} loading="lazy" className="absolute inset-0 w-full h-full object-cover" fallback={<ProjectFallback name={scene.title.en} />} />
                  </div>
                  <div ref={(el) => { dimRefs.current[index] = el; }} className="world-dim" aria-hidden="true" />
                  <div className="world-card-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</div>
                </div>
                <div ref={(el) => { copyRefs.current[index] = el; }} className="world-card-copy">
                  <p className="font-mono text-[10px] sm:text-xs font-bold tracking-[.18em] uppercase" style={{ color: scene.accent }}><LocText idText={scene.eyebrowEdited ? scene.eyebrow.id : scene.eyebrow.id.replace(/^\d+/, String(index + 1).padStart(2, '0'))} enText={scene.eyebrowEdited ? scene.eyebrow.en : scene.eyebrow.en.replace(/^\d+/, String(index + 1).padStart(2, '0'))} lang={i18n.lang} /></p>
                  <h3 className="font-display font-black text-xl sm:text-3xl tracking-[-.03em] text-cotton mt-2"><LocText idText={scene.title.id} enText={scene.title.en} lang={i18n.lang} /></h3>
                  <p className="text-on-surface-variant mt-2 text-sm sm:text-base leading-relaxed max-w-xl world-card-body"><LocText idText={scene.body.id} enText={scene.body.en} lang={i18n.lang} /></p>
                  <div className="flex flex-wrap gap-2 mt-4">
                    {scene.tags.map((tag, tagIndex) => <span key={`${tag.en}-${tagIndex}`} className="world-tag"><LocText idText={tag.id} enText={tag.en} lang={i18n.lang} /></span>)}
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div ref={introRef} className="world-intro">
            <span className="world-kicker"><LocText idText={section.kicker.id} enText={section.kicker.en} lang={i18n.lang} /></span>
            <h2 className="font-display font-black tracking-[-0.05em] text-[clamp(2.35rem,11vw,5.6rem)] leading-[.95] text-cotton mt-4 sm:mt-5">
              {section.headingEdited
                ? <span className="whitespace-pre-line"><LocText idText={section.heading.id} enText={section.heading.en} lang={i18n.lang} /></span>
                : i18n.lang === 'id' ? <>KERJA<br />NYATA.<br /><span className="text-pink">DUNIA</span> NYATA.</> : i18n.lang === 'en' ? <>REAL<br />WORK.<br /><span className="text-pink">REAL</span> WORLD.</> : <LocText idText={section.heading.id} enText={section.heading.en} lang={i18n.lang} />}
            </h2>
            <p className="mt-4 max-w-[19rem] text-on-surface-variant text-[15px] sm:mt-6 sm:max-w-md sm:text-lg leading-relaxed">
              <LocText idText={section.intro.id} enText={section.intro.en} lang={i18n.lang} />
            </p>
            <div className="mt-5 flex items-center gap-3 font-mono text-[11px] font-bold tracking-[.18em] text-cyan sm:mt-7">
              <LocText idText="TERUS GULIR" enText="KEEP SCROLLING" lang={i18n.lang} /> <span className="text-2xl">→</span>
            </div>
          </div>

          <div ref={finaleRef} className="world-finale" style={{ opacity: 0, visibility: 'hidden' }}>
            <div className="finale-face" aria-hidden="true"><span>•</span><span>ᴗ</span><span>•</span></div>
            <p className="world-kicker mt-7"><LocText idText="TUJUAN AKHIR" enText="FINAL DESTINATION" lang={i18n.lang} /></p>
            <h2 className="font-display font-black tracking-[-.05em] text-4xl sm:text-6xl text-cotton mt-4">{section.finaleEdited
                ? <span className="whitespace-pre-line"><LocText idText={section.finale.id} enText={section.finale.en} lang={i18n.lang} /></span>
                : i18n.lang === 'id' ? <>PROYEK BESAR<br /><span className="text-lime">ANDA BERIKUTNYA.</span></> : i18n.lang === 'en' ? <>YOUR NEXT<br /><span className="text-lime">BIG THING.</span></> : <LocText idText={section.finale.id} enText={section.finale.en} lang={i18n.lang} />}</h2>
            <a href="#contact" className="cartoon-button cartoon-button-primary inline-flex items-center gap-2 mt-8 rounded-full px-7 py-3.5 text-sm font-black">
              <LocText idText="Wujudkan sekarang" enText="Let's make it real" lang={i18n.lang} /> <ArrowUpRightIcon className="w-4 h-4" />
            </a>
          </div>
        </div>

        <nav className="world-steps" aria-label="Journey scenes">
          {scenes.map((scene, index) => (
            <button
              key={scene.slug}
              type="button"
              onClick={() => goTo(index)}
              aria-current={active === index ? 'step' : undefined}
              aria-label={`Scene ${index + 1}: ${scene.short.en}`}
              className="world-step"
              style={{ '--scene-accent': scene.accent } as CSSProperties}
            >
              <span className="world-step-count">{String(index + 1).padStart(2, '0')}</span>
              <span className="world-step-name"><LocText idText={scene.short.id} enText={scene.short.en} lang={i18n.lang} /></span>
            </button>
          ))}
        </nav>
        <div className="world-nav-btns">
          <button type="button" onClick={() => step(-1)} aria-label={i18n.lang === 'id' ? 'Scene sebelumnya' : 'Previous scene'} className="world-nav-btn">←</button>
          <button type="button" onClick={() => step(1)} aria-label={i18n.lang === 'id' ? 'Scene berikutnya' : 'Next scene'} className="world-nav-btn">→</button>
        </div>
        <div className="world-progress-wrap absolute bottom-[max(1rem,env(safe-area-inset-bottom))] left-5 right-5 h-1 rounded-full bg-line-strong overflow-hidden sm:bottom-5 sm:left-[7vw] sm:right-[7vw]">
          <div ref={progressRef} className="world-progress h-full origin-left" style={{ transform: 'scaleX(0)' }} />
        </div>
      </div>
    </section>
  );
}

function Contact({ profile, i18n, onOpenDownloads }: { profile: Profile; i18n: I18n; onOpenDownloads: (focusKey: string, trigger: HTMLElement) => void }) {
  const socials = [
    { label: 'GitHub', href: profile.github, icon: <GitHubIcon className="w-4 h-4" /> },
    { label: 'LinkedIn', href: profile.linkedin, icon: <LinkedInIcon className="w-4 h-4" /> },
    { label: 'Email', href: profile.email ? `mailto:${profile.email}` : '', icon: <MailIcon className="w-4 h-4" /> },
    { label: 'Phone', href: profile.phone ? `tel:${profile.phone.replace(/[^\d+]/g, '')}` : '', icon: <PhoneIcon className="w-4 h-4" /> },
    ...profile.extraLinks
      .filter((link) => link.label.trim() && /^(https?:\/\/|mailto:|tel:)/i.test(link.url.trim()))
      .map((link) => ({ label: link.label.trim(), href: link.url.trim(), icon: <ArrowUpRightIcon className="w-4 h-4" /> })),
  ].filter((social) => Boolean(social.href));
  return (
    <section id="contact" className="relative border-t border-line-strong scroll-mt-16">
      <div className="mx-auto max-w-6xl px-5 sm:px-8 py-16 sm:py-40">
        <SectionHeading
          index="07"
          kicker={i18n.tx('contact.kicker')}
          title={i18n.tx('contact.title')}
          useFlip
        />

        <Reveal delay={120}>
          <CursorSpotlight className="contact-card relative rounded-[1.6rem] border-[3px] border-ink bg-cyan p-6 sm:rounded-[2rem] sm:border-[4px] sm:p-12 grid lg:grid-cols-[1fr_.82fr] items-center gap-6 sm:gap-8 overflow-hidden text-ink">
            <div
              className="absolute -top-24 -right-24 w-72 h-72 rounded-full pointer-events-none"
              style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-primary-container) 16%, transparent) 0%, transparent 68%)' }}
              aria-hidden="true"
            />
            <div className="relative z-[3] max-w-xl">
              <p className="text-ink/80 font-medium text-base leading-relaxed mb-6 sm:text-lg sm:mb-8">
                <LocText idText={profile.availability} enText={profile.availabilityEn} lang={i18n.lang} />
              </p>
              <div className="flex flex-wrap gap-3">
                {socials.map((s) => (
                  <a
                    key={s.label}
                    href={s.href}
                    target={s.href.startsWith('http') ? '_blank' : undefined}
                    rel={s.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-full border-2 border-ink bg-cotton px-5 py-2.5 text-sm font-black text-ink shadow-[3px_4px_0_var(--color-ink)] hover:-translate-y-1 transition-transform"
                  >
                    {s.icon}
                    {s.label}
                  </a>
                ))}
                {profile.cvFileName ? (
                  <button type="button" onClick={(event) => onOpenDownloads('cv', event.currentTarget)} className="inline-flex min-h-11 items-center gap-2.5 rounded-full border-2 border-ink bg-yellow px-5 py-2.5 text-sm font-black text-ink shadow-[3px_4px_0_var(--color-ink)] transition-transform hover:-translate-y-1">
                    <LocText idText="Unduh CV" enText="Download CV" lang={i18n.lang} /> <span aria-hidden="true">↓</span>
                  </button>
                ) : null}
              </div>
            </div>

            <div className="contact-action relative z-[3] flex flex-col items-center">
              <Image
                src="/assets/hilmi-workstation-island.webp"
                alt="3D workstation with server, laptop, and network cables"
                width={1400}
                height={933}
                sizes="(max-width: 768px) 100vw, 448px"
                className="contact-asset w-full max-w-md"
                loading="lazy"
                decoding="async"
              />
              <Magnetic strength={0.25}>
                <a
                  href={profile.email ? `mailto:${profile.email}` : '#contact'}
                  className="cartoon-button cartoon-button-primary group relative inline-flex min-h-14 items-center gap-3 rounded-full px-7 py-4 text-base font-black sm:px-8 sm:py-5"
                >
                  Start a conversation
                  <ArrowUpRightIcon className="w-5 h-5 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </a>
              </Magnetic>
            </div>
          </CursorSpotlight>
        </Reveal>
      </div>
    </section>
  );
}

const RAIL: { id: string; label: string; key: UiKey | null }[] = [
  { id: 'top', label: 'Intro', key: 'nav.intro' },
  { id: 'about', label: 'About', key: 'nav.about' },
  { id: 'skills', label: 'Skills', key: 'nav.skills' },
  { id: 'certificates', label: 'Certificates', key: 'nav.certificates' },
  { id: 'projects', label: 'Work', key: 'nav.work' },
  { id: 'story', label: 'Journey', key: 'nav.journey' },
  { id: 'contact', label: 'Contact', key: 'nav.contact' },
];

/**
 * Persistent wayfinding as a curved option wheel on the right edge (own
 * implementation): labels arc around the active section, page scroll spins
 * the wheel, click jumps, mouse/pen drag picks a section on release.
 * No wheel-event hijacking: page scroll stays native.
 */
function SectionRail({ i18n, reduced }: { i18n: I18n; reduced: boolean }) {
  const [active, setActive] = useState('top');
  const activeIndex = Math.max(0, RAIL.findIndex((item) => item.id === active));
  const [pos, setPos] = useState(0);
  const posRef = useRef(0);
  const dragRef = useRef<{ y: number; startPos: number; moved: boolean; pointerId: number } | null>(null);
  const suppressClickRef = useRef(0);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      },
      { rootMargin: '-45% 0px -50% 0px' }
    );
    RAIL.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  // Ease the wheel position toward the active section (drag overrides it).
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      if (!dragRef.current) {
        const diff = activeIndex - posRef.current;
        if (Math.abs(diff) > 0.001) {
          posRef.current += diff * (1 - Math.exp(-dt * 7));
          setPos(posRef.current);
        }
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [activeIndex, reduced]);

  const goTo = (index: number) => {
    const item = RAIL[clampTo(Math.round(index), 0, RAIL.length - 1)];
    const el = document.getElementById(item.id);
    if (!el) return;
    // Fine pointers: route through the link so SmoothScroll's anchor handler
    // owns the glide instead of fighting a second smooth scroll.
    if (!reduced && window.matchMedia('(pointer: fine)').matches) {
      document.querySelector<HTMLAnchorElement>(`.section-wheel a[href="#${item.id}"]`)?.click();
    } else {
      el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const onPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch') return; // touch keeps native page scroll; taps still work
    dragRef.current = { y: event.clientY, startPos: posRef.current, moved: false, pointerId: event.pointerId };
  };

  // Drag tracking on window: labels move under the pointer while the wheel
  // spins, so element-level move/up handlers would lose the gesture.
  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      const dy = event.clientY - drag.y;
      if (Math.abs(dy) > 6) drag.moved = true;
      if (drag.moved) {
        posRef.current = clampTo(drag.startPos - dy / 44, 0, RAIL.length - 1);
        setPos(posRef.current);
      }
    };
    const onUp = (event: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      if (drag.moved) {
        suppressClickRef.current = Date.now();
        goTo(posRef.current);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // goTo only depends on `reduced`, which is the dep that matters here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  return (
    <nav
      aria-label={i18n.lang === 'id' ? 'Bagian halaman' : 'Page sections'}
      className="section-wheel"
      data-testid="section-wheel"
      onPointerDown={onPointerDown}
    >
      {RAIL.map((item, i) => {
        const d = i - (reduced ? activeIndex : pos);
        const ad = Math.abs(d);
        const label = item.key ? i18n.tx(item.key) : item.label;
        return (
          <a
            key={item.id}
            href={`#${item.id}`}
            draggable={false}
            aria-current={active === item.id ? 'location' : undefined}
            className="wheel-link"
            data-active={active === item.id ? 'true' : undefined}
            style={{
              transform: `translate(${-34 + Math.min(34, Math.pow(ad, 1.55) * 13)}px, calc(-50% + ${d * 44}px)) rotate(${d * 11}deg) scale(${1 - Math.min(0.24, ad * 0.07)})`,
              opacity: Math.max(0.22, 1 - ad * 0.27),
              filter: ad > 0.6 ? `blur(${Math.min(2.2, (ad - 0.6) * 1.1)}px)` : undefined,
              zIndex: 10 - Math.round(ad),
            }}
            onClick={(event) => {
              if (Date.now() - suppressClickRef.current < 250) event.preventDefault();
            }}
          >
            {label}
          </a>
        );
      })}
    </nav>
  );
}

function ScrollChrome() {
  const barRef = useRef<HTMLDivElement>(null);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const doc = document.documentElement;
      const p = doc.scrollTop / Math.max(1, doc.scrollHeight - doc.clientHeight);
      if (barRef.current) barRef.current.style.transform = `scaleX(${p})`;
      setShowTop(doc.scrollTop > 700);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <div
        ref={barRef}
        className="fixed top-0 left-0 right-0 z-[60] h-[2px] origin-left bg-gradient-to-r from-[#7d39eb] to-[#c6ff33]"
        style={{ transform: 'scaleX(0)' }}
        aria-hidden="true"
      />
      <button
        onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        aria-label="Back to top"
        className={`fixed bottom-6 right-6 z-50 w-11 h-11 rounded-full border border-line-strong bg-surface-container/80 backdrop-blur flex items-center justify-center text-on-surface-variant hover:text-primary-container hover:border-primary-container/60 transition-all duration-300 ${
          showTop ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <ArrowUpIcon className="w-4.5 h-4.5" />
      </button>
    </>
  );
}

export default function Portfolio() {
  const i18n = useI18n();
  const [theme, setTheme] = useState('dark');
  const [introReady, setIntroReady] = useState(false);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [githubProjects, setGithubProjects] = useState<GithubProject[]>(GITHUB_PROJECTS);
  const [worldSection, setWorldSection] = useState<ResolvedWorldSection>(() => resolveWorldSection());
  const [worldScenes, setWorldScenes] = useState<VisibleWorldScene[]>(() => visibleWorldScenes());
  const [downloadFolder, setDownloadFolder] = useState<{ focusKey: string } | null>(null);
  const downloadTriggerRef = useRef<HTMLElement | null>(null);
  const openDownloads = useCallback((focusKey: string, trigger: HTMLElement) => {
    downloadTriggerRef.current = trigger;
    setDownloadFolder({ focusKey });
  }, []);
  const closeDownloads = useCallback(() => {
    setDownloadFolder(null);
    requestAnimationFrame(() => downloadTriggerRef.current?.focus());
  }, []);
  const reduced = useReducedMotion();
  const completeIntro = useCallback(() => setIntroReady(true), []);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const saved = localStorage.getItem('theme');
      if (saved) setTheme(saved);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    let live = true;
    fetch('/api/profile')
      .then((response) => response.ok ? response.json() : DEFAULT_PROFILE)
      .then((data) => { if (live) setProfile(data as Profile); })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  // Admin overrides (order/hidden/edits) for the GitHub catalogue. The
  // static list renders first and stays as the fallback on any failure.
  useEffect(() => {
    let live = true;
    fetch('/api/github-projects')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (live && data && Array.isArray(data.projects)) {
          setGithubProjects(data.projects as GithubProject[]);
        }
        if (live && data?.world && Array.isArray(data.world.scenes) && data.world.section) {
          setWorldScenes(data.world.scenes as VisibleWorldScene[]);
          setWorldSection(data.world.section as ResolvedWorldSection);
        }
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  return (
    <div className="min-h-screen text-on-surface relative">
      {!introReady && <CinematicLoader reduced={reduced} profile={profile} onComplete={completeIntro} lang={i18n.lang} />}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
        <div
          className="ambient-orb ambient-orb-a absolute top-[-22%] right-[-12%] w-[58vw] h-[58vw] rounded-full"
          style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-primary-container) 9%, transparent) 0%, transparent 65%)' }}
        />
        <div
          className="ambient-orb ambient-orb-b absolute bottom-[-26%] left-[-14%] w-[52vw] h-[52vw] rounded-full"
          style={{ background: 'radial-gradient(circle, color-mix(in srgb, var(--color-secondary) 7%, transparent) 0%, transparent 65%)' }}
        />
      </div>

      <SmoothScroll />
      <ScrollMomentum />
      <ScrollChrome />
      <SectionRail i18n={i18n} reduced={reduced} />
      <Navbar theme={theme} onToggle={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))} i18n={i18n} />

      <main className="relative z-10">
        <ScrollHero reduced={reduced} profile={profile} lang={i18n.lang} />
        <Marquee items={MARQUEE_ITEMS} />
        <About profile={profile} i18n={i18n} projectCount={githubProjects.length} />
        <Skills i18n={i18n} />
        <GitHubContributions profile={profile} i18n={i18n} />
        <Certificates i18n={i18n} onOpenDownloads={openDownloads} />
        <Projects i18n={i18n} githubProjects={githubProjects} worldScenes={worldScenes} />
        <WorldScroll i18n={i18n} section={worldSection} scenes={worldScenes} />
        <Contact profile={profile} i18n={i18n} onOpenDownloads={openDownloads} />
      </main>

      <footer className="relative z-10 border-t border-line-strong">
        <div className="mx-auto max-w-6xl px-5 sm:px-8 py-10 flex flex-col sm:flex-row items-center justify-between gap-5">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 rounded-full bg-lime border-2 border-ink" aria-hidden="true" />
            <span className="font-display font-semibold text-cotton">
              {profile.shortName}<span className="text-primary-container">.</span>
            </span>
          </div>
          <p className="font-mono text-[11px] text-on-surface-variant/60 text-center">
            © 2026 {profile.name} — Built with Next.js & anime.js
          </p>
          <button
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2 font-mono text-[11px] text-on-surface-variant/60 hover:text-primary-container transition-colors"
          >
            <LocText idText="Kembali ke atas" enText="Back to top" lang={i18n.lang} />
            <ArrowUpIcon className="w-3.5 h-3.5" />
          </button>
        </div>
      </footer>
      {downloadFolder ? (
        <DownloadFolderPopup
          i18n={i18n}
          profile={profile}
          focusKey={downloadFolder.focusKey}
          onClose={closeDownloads}
        />
      ) : null}
    </div>
  );
}

function ProjectFallback({ name }: { name: string }) {
  return (
    <div className="project-fallback absolute inset-0 flex flex-col items-center justify-center gap-5 overflow-hidden">
      <span className="fallback-orbit" aria-hidden="true" />
      <span className="fallback-mark" aria-hidden="true">{name.slice(0, 1)}</span>
      <span className="relative z-[2] max-w-[80%] text-center font-display font-black text-3xl sm:text-5xl text-ink tracking-[-.04em] select-none">
        {name}
      </span>
      <span className="relative z-[2] font-mono text-[10px] font-black tracking-[0.25em] text-ink/60">
        CASE STUDY · HILMI
      </span>
    </div>
  );
}

function ArrowUpRightIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 7h10v10" />
      <path d="M7 17 17 7" />
    </svg>
  );
}

function ArrowUpIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12 7-7 7 7" />
      <path d="M12 19V5" />
    </svg>
  );
}

function CheckIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function SunIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    </svg>
  );
}

function MoonIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function MenuIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function XIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function LayersIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z" />
      <path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65" />
      <path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65" />
    </svg>
  );
}

function CodeIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m16 18 6-6-6-6" />
      <path d="m8 6-6 6 6 6" />
    </svg>
  );
}

function WrenchIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
    </svg>
  );
}

function GitHubIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.72-1.54-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18.92-.26 1.9-.38 2.88-.39.98 0 1.96.13 2.88.39 2.2-1.49 3.17-1.18 3.17-1.18.62 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.41-2.69 5.38-5.25 5.67.41.35.78 1.05.78 2.12 0 1.53-.01 2.76-.01 3.14 0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

function LinkedInIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.55V9h3.57v11.45Z" />
    </svg>
  );
}

function MailIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="16" rx="3" />
      <path d="m22 8-10 6L2 8" />
    </svg>
  );
}

function PhoneIcon({ className }: SVGProps<SVGSVGElement>) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.69 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.28-1.28a2 2 0 0 1 2.11-.45c.9.33 1.84.56 2.8.69A2 2 0 0 1 22 16.92Z" />
    </svg>
  );
}
