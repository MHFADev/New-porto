'use client';

/* Studio Lab Hilmi — one-screen 3D room portfolio (prototype /ruang).
   Content panels are fed by the existing admin APIs with static fallbacks,
   rendered in the DOM for crawlers, opened by clicking objects in the room. */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GITHUB_PROJECTS, WORLD_SCENES, type GithubProject, type WorldScene } from '@/lib/github-projects';
import { DEFAULT_PROFILE, type Profile } from '@/lib/profile';
import type { HotspotId, QualityTier, StudioEngine } from './studio-engine';
import styles from './StudioRoom.module.css';

type Lang = 'id' | 'en';
type Cert = { name: string; url: string; title: string; issuer: string; year: string; desc: string; titleEn?: string; descEn?: string; verifyUrl?: string };
type Tech = { slug: string; label: string; hex: string; url?: string };
type Contrib = { total: number | null; cells: { date: string; level: number; week: number; day: number }[] };

const LABELS: Record<HotspotId, { id: string; en: string; kicker: { id: string; en: string } }> = {
  about: { id: 'Tentang', en: 'About', kicker: { id: 'Buku di meja', en: 'The book on the desk' } },
  projects: { id: 'Proyek', en: 'Projects', kicker: { id: 'Monitor utama', en: 'Main monitor' } },
  skills: { id: 'Keahlian', en: 'Skills', kicker: { id: 'Rak server', en: 'Server rack' } },
  certificates: { id: 'Sertifikat', en: 'Certificates', kicker: { id: 'Papan dinding', en: 'Wall board' } },
  github: { id: 'GitHub', en: 'GitHub', kicker: { id: 'Terminal di meja', en: 'Desk terminal' } },
  contact: { id: 'Kontak', en: 'Contact', kicker: { id: 'Pintu studio', en: 'Studio door' } },
  world: { id: 'Perjalanan', en: 'Journey', kicker: { id: 'Jendela', en: 'Window' } },
};
const ORDER: HotspotId[] = ['about', 'projects', 'skills', 'certificates', 'github', 'contact', 'world'];



/* Hilmi mark: geometric H whose crossbar is a network path ending in a node.
   One blue accent (the node), ink stems, readable at 24px and 120px. */
function Logo({ size = 40, dark = false }: { size?: number; dark?: boolean }) {
  const ink = dark ? '#f5f1ea' : '#1c1a17';
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Logo M. Hilmi F.A.">
      <rect x="10" y="8" width="11" height="48" rx="2.5" fill={ink} />
      <rect x="43" y="8" width="11" height="48" rx="2.5" fill={ink} />
      <path d="M21 32h13l7-7" fill="none" stroke="#2f5fd0" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="43" cy="25" r="6.5" fill="#2f5fd0" />
      <circle cx="43" cy="25" r="2.6" fill={dark ? '#1c1a17' : '#f5f1ea'} />
    </svg>
  );
}

function SectionIcon({ id }: { id: HotspotId }) {
  const common = {
    viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.9,
    strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
  };
  switch (id) {
    case 'about': return (<svg {...common}><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13Z" /><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /><circle cx="12" cy="10" r="2.6" /></svg>);
    case 'projects': return (<svg {...common}><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M9 20h6M12 16v4" /><path d="m10 8 4 2-4 2V8Z" fill="currentColor" stroke="none" /></svg>);
    case 'skills': return (<svg {...common}><rect x="4" y="3" width="16" height="7" rx="2" /><rect x="4" y="14" width="16" height="7" rx="2" /><path d="M7.5 6.5h.01M7.5 17.5h.01M11 6.5h6M11 17.5h6" /></svg>);
    case 'certificates': return (<svg {...common}><circle cx="12" cy="9" r="5.5" /><path d="m8.8 13.5-1.6 7 4.8-2.6 4.8 2.6-1.6-7" /><path d="m9.8 9 1.6 1.6L14.6 7.4" /></svg>);
    case 'github': return (<svg {...common}><path d="m8 7-5 5 5 5M16 7l5 5-5 5" /></svg>);
    case 'contact': return (<svg {...common}><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></svg>);
    case 'world': return (<svg {...common}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z" /></svg>);
  }
}

const SKILLS: { title: { id: string; en: string }; desc: { id: string; en: string } }[] = [
  { title: { id: 'Infrastruktur & IT Support', en: 'Infrastructure & IT Support' }, desc: { id: 'Diagnosis, perawatan, dan menjaga sistem lab tetap hidup setiap hari.', en: 'Diagnosing, maintaining, and keeping lab systems alive every day.' } },
  { title: { id: 'Full-Stack Development', en: 'Full-Stack Development' }, desc: { id: 'Web Next.js + database dari nol sampai live, termasuk panel admin.', en: 'Next.js web apps with databases, from zero to live, admin panels included.' } },
  { title: { id: 'Aplikasi Android', en: 'Android Apps' }, desc: { id: 'App ringan untuk HP RAM kecil: Ramzy, Netly, dan kawan-kawan.', en: 'Lightweight apps for low-RAM phones: Ramzy, Netly, and friends.' } },
  { title: { id: 'Alat Developer AI', en: 'AI Developer Tools' }, desc: { id: 'Tooling CLI/MCP dan gerbang hemat token untuk workflow AI.', en: 'CLI/MCP tooling and token-saving gates for AI workflows.' } },
  { title: { id: 'Network Lab & Classroom', en: 'Network Lab & Classroom' }, desc: { id: 'Topologi, CLI perangkat, MikroTik/Cisco, dan manajemen lab komputer.', en: 'Topologies, device CLIs, MikroTik/Cisco, and computer-lab management.' } },
  { title: { id: 'Open Source / GitHub', en: 'Open Source / GitHub' }, desc: { id: 'Repo publik, rilis, dan dokumentasi yang bisa dipakai orang lain.', en: 'Public repos, releases, and docs other people can actually use.' } },
];

const T = {
  hint: { id: 'Geser untuk melihat · ketuk objek untuk membuka', en: 'Drag to look around · tap an object to open' },
  loading: { id: 'Menyiapkan ruangan…', en: 'Preparing the room…' },
  back: { id: '← Kembali ke ruangan', en: '← Back to the room' },
  close: { id: 'Tutup panel', en: 'Close panel' },
  quality: { id: 'Kualitas', en: 'Quality' },
  auto: { id: 'Otomatis', en: 'Auto' },
  high: { id: 'Tinggi', en: 'High' },
  medium: { id: 'Sedang', en: 'Medium' },
  low: { id: 'Ringan', en: 'Light' },
  fallbackTitle: { id: 'Studio Lab Hilmi', en: 'Hilmi Studio Lab' },
  fallbackBody: {
    id: 'Mode 3D tidak bisa jalan di perangkat ini, jadi ini versi kartunya. Semua isi sama, tinggal ketuk.',
    en: '3D mode cannot run on this device, so here is the card version. Same content, just tap.',
  },
  liveData: { id: 'Data langsung dari panel admin', en: 'Live data from the admin panel' },
  staticData: { id: 'Data cadangan (API tidak terjangkau)', en: 'Fallback data (API unreachable)' },
  contributions: { id: 'kontribusi setahun terakhir', en: 'contributions in the last year' },
  downloadCv: { id: 'Unduh CV', en: 'Download CV' },
  download: { id: 'Unduh', en: 'Download' },
  verify: { id: 'Verifikasi', en: 'Verify' },
  copyEmail: { id: 'Salin email', en: 'Copy email' },
  copied: { id: 'Tersalin!', en: 'Copied!' },
  noCerts: { id: 'Belum ada sertifikat yang diunggah di admin.', en: 'No certificates uploaded in the admin yet.' },
  projectsCount: { id: 'proyek publik', en: 'public projects' },
  certsCount: { id: 'sertifikat', en: 'certificates' },
  techCount: { id: 'teknologi', en: 'technologies' },
} as const;

export default function StudioRoom() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<StudioEngine | null>(null);
  const labelRefs = useRef(new Map<HotspotId, HTMLButtonElement>());
  const streakRef = useRef<HTMLDivElement>(null);
  const [lang, setLang] = useState<Lang>('id');
  const [active, setActive] = useState<HotspotId | null>(null);
  const [hover, setHover] = useState<HotspotId | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const [tier, setTier] = useState<QualityTier>('low');
  const [, setFps] = useState(0);
  const [qualitySel, setQualitySel] = useState<'auto' | QualityTier>('auto');
  const [copied, setCopied] = useState(false);
  const [entered, setEntered] = useState(false);
  const [panelId, setPanelId] = useState<HotspotId | null>(null);
  const [selectedProject, setSelectedProject] = useState(0);
  const enteredRef = useRef(false);

  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [projects, setProjects] = useState<GithubProject[]>(GITHUB_PROJECTS);
  const [world, setWorld] = useState<WorldScene[]>(WORLD_SCENES);
  const [certs, setCerts] = useState<Cert[]>([]);
  const [tech, setTech] = useState<Tech[]>([]);
  const [contrib, setContrib] = useState<Contrib | null>(null);
  const [liveFlags, setLiveFlags] = useState({ profile: false, projects: false, certs: false, tech: false });
  const activeRef = useRef<HotspotId | null>(null);
  useEffect(() => { activeRef.current = active; }, [active]);

  const openPanel = useCallback((id: HotspotId | null, push = true) => {
    activeRef.current = id;
    setActive(id);
    setPanelId(null); // panel waits for flight + object animation (engine onInfo)
    setEntered(true);
    enteredRef.current = true;
    setInteracted(true);
    engineRef.current?.focus(id);
    if (push) {
      const url = id ? `#${id}` : window.location.pathname;
      window.history.pushState({ panel: id }, '', url);
    }
  }, []);

  /* ---- data: existing admin APIs, static fallback ---- */
  useEffect(() => {
    let live = true;
    const get = async (url: string) => {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(url);
      return r.json();
    };
    get('/api/profile').then((p) => {
      if (!live || !p || typeof p !== 'object') return;
      setProfile({ ...DEFAULT_PROFILE, ...p });
      setLiveFlags((f) => ({ ...f, profile: true }));
      if (p.lanyardPhoto) engineRef.current?.setPhoto(p.lanyardPhoto);
    }).catch(() => undefined);
    get('/api/github-projects').then((d) => {
      if (!live) return;
      if (Array.isArray(d?.projects) && d.projects.length) setProjects(d.projects);
      if (Array.isArray(d?.world?.scenes) && d.world.scenes.length) setWorld(d.world.scenes);
      setLiveFlags((f) => ({ ...f, projects: true }));
    }).catch(() => undefined);
    get('/api/certificates').then((d) => {
      if (!live || !Array.isArray(d)) return;
      setCerts(d);
      setLiveFlags((f) => ({ ...f, certs: true }));
    }).catch(() => undefined);
    get('/api/techstack').then((d) => {
      if (!live || !Array.isArray(d)) return;
      setTech(d);
      setLiveFlags((f) => ({ ...f, tech: true }));
    }).catch(() => undefined);
    get('/api/github/contributions?username=MHFADev').then((d) => {
      if (live && d && Array.isArray(d.cells)) setContrib(d);
    }).catch(() => undefined);
    return () => { live = false; };
  }, []);

  /* ---- engine (lazy three.js, only on this route) ---- */
  useEffect(() => {
    let engine: StudioEngine | null = null;
    let cancelled = false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('./studio-engine').then(({ StudioEngine: Engine }) => {
      if (cancelled || !canvasRef.current) return;
      try {
        engine = new Engine(canvasRef.current, {
          onProgress: (pct) => setProgress(pct),
          onReady: () => {
            setReady(true);
            const hash = window.location.hash.replace('#', '') as HotspotId;
            if (ORDER.includes(hash)) {
              activeRef.current = hash;
              setActive(hash);
              setEntered(true);
              enteredRef.current = true;
              setInteracted(true);
              engineRef.current?.focus(hash);
            }
          },
          onInfo: (id) => { if (activeRef.current === id) setPanelId(id); },
          onScreenProject: (idx) => setSelectedProject(idx),
          onError: () => setFailed(true),
          onHover: (id) => setHover(id),
          onSelect: (id) => openPanel(id),
          onTier: (t, f) => { setTier(t); if (f) setFps(f); },
        }, reduced);
        engineRef.current = engine;
        (window as unknown as { __studio?: StudioEngine }).__studio = engine;
        setTier(engine.getTier());
        labelRefs.current.forEach((el, id) => engine?.setLabelEl(id, el));
        engine.setStreakEl(streakRef.current);
        if (profile.lanyardPhoto) engine.setPhoto(profile.lanyardPhoto);
      } catch (err) { console.error('[ruang] engine failed', err);
        setFailed(true);
      }
    }).catch(() => setFailed(true));
    const timeout = window.setTimeout(() => {
      if (!engineRef.current) setFailed(true);
    }, 12000);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      engine?.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- live data into the 3D screens / book / terminal ---- */
  useEffect(() => {
    engineRef.current?.setData({
      lang,
      profile: {
        name: profile.name,
        role: lang === 'id' ? profile.primaryRole : (profile.primaryRoleEn || profile.primaryRole),
        about: lang === 'id' ? profile.about : (profile.aboutEn || profile.about),
        email: profile.email,
        location: profile.location,
        photo: profile.lanyardPhoto || undefined,
      },
      projects: projects.map((p) => ({ title: p.title, category: p.category[lang], tech: p.tech })),
      certs: certs.map((c) => ({
        title: (lang === 'id' ? c.title : (c.titleEn || c.title)) || c.name,
        issuer: c.issuer, year: c.year,
      })),
      tech: tech.map((x) => x.label),
      contrib,
      world: world.map((w) => ({ title: w.title[lang], img: w.img })),
      selectedProject,
    });
  }, [lang, profile, projects, certs, tech, contrib, world, selectedProject, ready]);

  const enterRoom = useCallback((id: HotspotId | null) => {
    setEntered(true);
    enteredRef.current = true;
    setInteracted(true);
    if (id) openPanel(id);
    else engineRef.current?.enter(null);
  }, [openPanel]);

  /* ---- hash / back / keyboard ---- */
  useEffect(() => {
    const onPop = () => {
      const hash = window.location.hash.replace('#', '') as HotspotId;
      const id = ORDER.includes(hash) ? hash : null;
      activeRef.current = id;
      setActive(id);
      setPanelId(null);
      if (id) { setEntered(true); enteredRef.current = true; }
      engineRef.current?.focus(id);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && activeRef.current) openPanel(null);
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
    };
  }, [openPanel]);

  const t = (k: keyof typeof T) => T[k][lang];
  const anyLive = liveFlags.profile || liveFlags.projects || liveFlags.certs || liveFlags.tech;

  const panelBody = (id: HotspotId) => {
    switch (id) {
      case 'about':
        return (
          <>
            {profile.lanyardPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className={styles.avatar} src={profile.lanyardPhoto} alt={profile.name} />
            ) : null}
            <p><strong>{profile.name}</strong> — {lang === 'id' ? profile.primaryRole : (profile.primaryRoleEn || profile.primaryRole)}</p>
            <p>{lang === 'id' ? profile.about : (profile.aboutEn || profile.about)}</p>
            <p>{lang === 'id' ? profile.aboutSecondary : (profile.aboutSecondaryEn || profile.aboutSecondary)}</p>
            <div className={styles.statGrid}>
              <div><b>{projects.length}</b><span>{t('projectsCount')}</span></div>
              <div><b>{certs.length}</b><span>{t('certsCount')}</span></div>
              <div><b>{tech.length || '—'}</b><span>{t('techCount')}</span></div>
            </div>
            <p className={styles.note}>{profile.location} · {lang === 'id' ? profile.status : (profile.statusEn || profile.status)}</p>
          </>
        );
      case 'projects':
        return (
          <>
            {projects.map((p, i) => (
              <article
                key={p.slug}
                className={`${styles.projectCard} ${i === selectedProject ? styles.projectSelected : ''}`}
                onClick={() => setSelectedProject(i)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/projects/${p.slug}.webp`} alt={p.title} loading="lazy" />
                <div>
                  <h3>{p.title}</h3>
                  <p className={styles.cat}>{p.category[lang]}</p>
                  <p className={styles.desc}>{p.desc[lang]}</p>
                  <ul className={styles.chips}>{p.tech.map((x) => <li key={x}>{x}</li>)}</ul>
                  <div className={styles.links}>
                    <a className={styles.linkBtn} href={p.github} target="_blank" rel="noreferrer">GitHub</a>
                    {p.live ? <a className={`${styles.linkBtn} ${styles.alt}`} href={p.live} target="_blank" rel="noreferrer">Live</a> : null}
                  </div>
                </div>
              </article>
            ))}
          </>
        );
      case 'skills':
        return (
          <>
            {SKILLS.map((s) => (
              <div key={s.title.en} className={styles.skillRow}>
                <h3>{s.title[lang]}</h3>
                <p>{s.desc[lang]}</p>
              </div>
            ))}
            {tech.length ? (
              <div className={styles.techGrid}>
                {tech.map((x) => (
                  <span key={x.slug}>
                    {x.url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.url} alt="" loading="lazy" />
                    ) : null}
                    {x.label}
                  </span>
                ))}
              </div>
            ) : null}
          </>
        );
      case 'certificates':
        return (
          <>
            {certs.length === 0 ? <p>{t('noCerts')}</p> : certs.map((c) => (
              <div key={c.name} className={styles.certRow}>
                <h3>{(lang === 'id' ? c.title : (c.titleEn || c.title)) || c.name}</h3>
                <p>{[c.issuer, c.year].filter(Boolean).join(' · ')}{(lang === 'id' ? c.desc : (c.descEn || c.desc)) ? ` — ${lang === 'id' ? c.desc : (c.descEn || c.desc)}` : ''}</p>
                <div className={styles.links}>
                  <a className={styles.linkBtn} href={c.url} download>{t('download')}</a>
                  {c.verifyUrl ? <a className={`${styles.linkBtn} ${styles.ghost}`} href={c.verifyUrl} target="_blank" rel="noreferrer">{t('verify')}</a> : null}
                </div>
              </div>
            ))}
            <div className={styles.links} style={{ marginTop: 16 }}>
              <a className={`${styles.linkBtn} ${styles.alt}`} href="/api/cv" download>{t('downloadCv')}</a>
            </div>
          </>
        );
      case 'github':
        return (
          <>
            <p>
              <strong>@MHFADev</strong>
              {contrib?.total != null ? <> — {contrib.total.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} {t('contributions')}</> : null}
            </p>
            {contrib ? (
              <div className={styles.contrib} aria-hidden="true">
                {contrib.cells.map((c) => <i key={c.date} data-l={c.level} />)}
              </div>
            ) : null}
            <div className={styles.links}>
              <a className={styles.linkBtn} href="https://github.com/MHFADev" target="_blank" rel="noreferrer">github.com/MHFADev</a>
            </div>
            <p className={styles.note} style={{ marginTop: 14 }}>
              {projects.slice(0, 4).map((p) => p.title).join(' · ')} …
            </p>
          </>
        );
      case 'contact':
        return (
          <>
            <p>{lang === 'id' ? profile.availability : (profile.availabilityEn || profile.availability)}</p>
            <div className={styles.contactList}>
              <button type="button" onClick={() => {
                navigator.clipboard?.writeText(profile.email).then(() => {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1800);
                }).catch(() => undefined);
              }}>
                <span>{profile.email}</span>
                <small>{copied ? t('copied') : t('copyEmail')}</small>
              </button>
              <a href="https://www.instagram.com/mieeeg0reng_/" target="_blank" rel="noreferrer">
                <span>Instagram</span><small>@mieeeg0reng_</small>
              </a>
              <a href={profile.github} target="_blank" rel="noreferrer">
                <span>GitHub</span><small>MHFADev</small>
              </a>
              {profile.linkedin ? (
                <a href={profile.linkedin} target="_blank" rel="noreferrer">
                  <span>LinkedIn</span><small>mhilmifa</small>
                </a>
              ) : null}
            </div>
          </>
        );
      case 'world':
        return (
          <>
            {world.map((s) => (
              <article key={s.slug} className={styles.sceneCard}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.img} alt={s.title[lang]} loading="lazy" />
                <h3>{s.title[lang]}</h3>
                <p>{s.body[lang]}</p>
                <ul className={styles.chips} style={{ marginTop: 8 }}>
                  {s.tags.map((tag) => <li key={tag.en}>{tag[lang]}</li>)}
                </ul>
              </article>
            ))}
          </>
        );
    }
  };

  return (
    <main className={styles.root}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        aria-label={lang === 'id' ? 'Ruangan 3D Studio Lab Hilmi' : 'Hilmi Studio Lab 3D room'}
      />
      <div ref={streakRef} className={styles.streaks} aria-hidden="true" />

      {/* hotspot labels (projected by the engine) */}
      {ready && !failed && entered && !active && ORDER.map((id) => (
        <button
          key={id}
          type="button"
          className={styles.label}
          data-active={active === id || hover === id}
          ref={(el) => {
            if (el) {
              labelRefs.current.set(id, el);
              engineRef.current?.setLabelEl(id, el);
            } else {
              labelRefs.current.delete(id);
            }
          }}
          onClick={() => openPanel(active === id ? null : id)}
          aria-label={`${LABELS[id][lang]} — ${LABELS[id].kicker[lang]}`}
        >
          {LABELS[id][lang]}
        </button>
      ))}

      {entered && (<header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandMark}><Logo size={34} /></span>
          <div>
            <h1>{profile.shortName || 'M. Hilmi F.A.'}</h1>
            <p>{lang === 'id' ? 'Studio Lab · XII TJKT · IT/ICT' : 'Studio Lab · Grade 12 TJKT · IT/ICT'}</p>
          </div>
        </div>
        <div className={styles.tools}>
          <button type="button" className={`${styles.pillBtn} ${styles.langBtn}`} aria-pressed={lang === 'id'} onClick={() => setLang('id')}>ID</button>
          <button type="button" className={`${styles.pillBtn} ${styles.langBtn}`} aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
        </div>
      </header>)}

      {entered && !failed && (
        <nav className={styles.dock} aria-label={lang === 'id' ? 'Menu ruangan' : 'Room menu'}>
          {ORDER.map((id) => (
            <button
              key={id}
              type="button"
              className={styles.dockBtn}
              aria-current={active === id}
              aria-label={LABELS[id][lang]}
              title={LABELS[id][lang]}
              onClick={() => openPanel(active === id ? null : id)}
            >
              <span className={styles.squircle}>
                <SectionIcon id={id} />
              </span>
              <small>{LABELS[id][lang]}</small>
            </button>
          ))}
        </nav>
      )}

      <div className={`${styles.hint} ${!entered || interacted || active ? styles.hintHidden : ''}`} aria-hidden="true">
        {t('hint')}
      </div>

      {entered && (<label className={styles.quality}>
        {t('quality')}
        <select
          value={qualitySel}
          onChange={(e) => {
            const v = e.target.value as 'auto' | QualityTier;
            setQualitySel(v);
            engineRef.current?.setQuality(v);
          }}
        >
          <option value="auto">{t('auto')} ({t(tier)})</option>
          <option value="high">{t('high')}</option>
          <option value="medium">{t('medium')}</option>
          <option value="low">{t('low')}</option>
        </select>
      </label>)}

      {/* panels: always in DOM (crawlable), one visible at a time */}
      <div className={styles.panelWrap}>
        {ORDER.map((id) => (
          <section
            key={id}
            id={`panel-${id}`}
            aria-label={LABELS[id][lang]}
            aria-hidden={panelId !== id}
            className={`${styles.panel} ${panelId === id ? styles.panelOpen : ''}`}
            style={panelId === id ? undefined : { visibility: 'hidden' }}
          >
            <button type="button" className={styles.backBtn} onClick={() => openPanel(null)} tabIndex={panelId === id ? 0 : -1}>
              {t('back')}
            </button>
            <div className={styles.panelHead}>
              <div>
                <p className={styles.kicker}>{LABELS[id].kicker[lang]}</p>
                <h2>{LABELS[id][lang]}</h2>
              </div>
              <button
                type="button"
                className={styles.closeBtn}
                aria-label={t('close')}
                tabIndex={panelId === id ? 0 : -1}
                onClick={() => openPanel(null)}
              >
                ✕
              </button>
            </div>
            <div className={styles.panelBody}>
              {panelBody(id)}
              <p className={styles.note} style={{ marginTop: 18 }}>
                {anyLive ? t('liveData') : t('staticData')}
              </p>
            </div>
          </section>
        ))}
      </div>

      {/* fallback 2D */}
      {failed && (
        <div className={styles.fallback}>
          <h2>{t('fallbackTitle')}</h2>
          <p>{t('fallbackBody')}</p>
          <div className={styles.grid}>
            {ORDER.map((id) => (
              <button key={id} type="button" onClick={() => openPanel(id)}>
                <b>{LABELS[id][lang]}</b>
                <span>{LABELS[id].kicker[lang]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* intro: blurred room behind, text + Apple-style icons first */}
      <div
        className={`${styles.intro} ${entered || failed ? styles.introDone : ''}`}
        aria-hidden={entered || failed}
      >
        <div className={styles.introInner}>
          <div className={styles.introTop}>
            <div className={styles.lockup}>
              <Logo size={44} />
              <div>
                <strong>Studio Lab</strong>
                <span>{lang === 'id' ? 'Portofolio interaktif' : 'Interactive portfolio'}</span>
              </div>
            </div>
            <div className={styles.introLang}>
            <button type="button" aria-pressed={lang === 'id'} onClick={() => setLang('id')}>Indonesia</button>
              <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
            </div>
          </div>
          <h2 className={styles.introName}>{profile.name}</h2>
          <p className={styles.introRole}>
            {lang === 'id' ? profile.primaryRole : (profile.primaryRoleEn || profile.primaryRole)}
          </p>
          <p className={styles.introBody}>
            {lang === 'id'
              ? 'Satu ruangan, tanpa scroll ke bawah. Ketuk buku, monitor, atau rak server, isinya terbuka langsung di tempat.'
              : 'One room, no scrolling down. Tap the book, the monitor, or the server rack, and the content opens right where it lives.'}
          </p>
          <div className={styles.introIcons}>
            {ORDER.map((id) => (
              <button
                key={id}
                type="button"
                className={styles.introIconBtn}
                disabled={!ready}
                onClick={() => enterRoom(id)}
                aria-label={LABELS[id][lang]}
              >
                <span className={styles.squircle}>
                  <SectionIcon id={id} />
                </span>
                <small>{LABELS[id][lang]}</small>
              </button>
            ))}
          </div>
          <button
            type="button"
            className={styles.enterBtn}
            disabled={!ready}
            onClick={() => enterRoom(null)}
          >
            {ready
              ? (lang === 'id' ? 'Masuk ke ruangan' : 'Enter the room')
              : `${t('loading')} ${progress}%`}
          </button>
          {!ready && (
            <div className={styles.bar} style={{ marginTop: 16 }}>
              <i style={{ width: `${Math.max(6, progress)}%` }} />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
