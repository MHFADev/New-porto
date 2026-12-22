/* Shared static catalogues + admin overrides. Two catalogues live here so
   the public site and the admin panel resolve them identically:
   1. GitHub projects (Circular Gallery) — overrides in meta.json under
      `githubProjects`.
   2. Section 06 "Jelajahi Dunia" scenes — overrides ride in the same meta
      object under `githubProjects.world` (one storage object, older admin
      clients preserve it; see /api/admin/data).
   These static lists stay the fallback when storage or the API is
   unavailable. Preview images: /public/projects/<slug>.webp. */

export type GithubProject = {
  slug: string;
  title: string;
  category: { id: string; en: string };
  desc: { id: string; en: string };
  note?: { id: string; en: string };
  tech: string[];
  github: string;
  live?: string;
};

/* Every project built with Muse AI that has a public GitHub repo.
   Preview images live in /public/projects/<slug>.webp (real screenshots). */
export const GITHUB_PROJECTS: GithubProject[] = [
  {
    slug: 'ramzy', title: 'Ramzy',
    category: { id: 'Aplikasi Android', en: 'Android App' },
    desc: { id: 'Manajer RAM & mode fokus untuk HP Android RAM kecil. Tanpa iklan/tracker, semua proses di perangkat.', en: 'RAM manager & focus mode for low-RAM Android phones. No ads or trackers, everything on-device.' },
    tech: ['Java', 'Android', 'Shizuku'],
    github: 'https://github.com/MHFADev/ramzy', live: 'https://ramzyapp.vercel.app',
  },
  {
    slug: 'netly', title: 'Netly',
    category: { id: 'Simulator Jaringan', en: 'Network Simulator' },
    desc: { id: 'Simulator jaringan gaya Packet Tracer di Android untuk siswa tanpa laptop: topologi sentuh + CLI perangkat.', en: 'Packet Tracer-style network simulator on Android for students without a laptop: touch topology + device CLI.' },
    note: { id: 'Repo publik = harness tes emulator/build; source utama tidak di repo ini.', en: 'Public repo = emulator/build test harness; the main source is not in this repo.' },
    tech: ['Kotlin', 'Android', 'GitHub Actions'],
    github: 'https://github.com/MHFADev/netly-emu-test',
  },
  {
    slug: 'lensa-rea', title: 'LensaREA',
    category: { id: 'Alat Developer', en: 'Developer Tool' },
    desc: { id: 'Gerbang pre-token anti-BLA untuk REA: scan, clean, dan verify artefak lokal sebelum token AI terbuang.', en: 'Pre-token anti-BLA gate for REA: scan, clean, and verify artifacts locally before AI tokens are spent.' },
    tech: ['Node.js', 'JavaScript', 'CLI', 'MCP'],
    github: 'https://github.com/MHFADev/lensa-rea', live: 'https://www.npmjs.com/package/lensa-rea',
  },
  {
    slug: 'opencode-termux', title: 'OpenCode v1.19.5 Termux',
    category: { id: 'Termux / Android', en: 'Termux / Android' },
    desc: { id: 'OpenCode v1.19.5 native Bionic aarch64 di Termux original, tanpa root/PRoot, install satu perintah.', en: 'OpenCode v1.19.5 running natively (Bionic aarch64) in stock Termux, no root/PRoot, one-command install.' },
    tech: ['Termux', 'Bionic', 'Shell'],
    github: 'https://github.com/MHFADev/opencode-v1.19.5-termux',
  },
  {
    slug: 'vyrja-classroom', title: 'Vyrja Classroom',
    category: { id: 'Lab Komputer', en: 'Computer Lab' },
    desc: { id: 'Manajemen lab komputer: monitor dan kontrol PC siswa dari meja guru, fork Veyon yang disesuaikan.', en: 'Computer-lab management: monitor and control student PCs from the teacher desk, a tailored Veyon fork.' },
    tech: ['C++', 'Qt'],
    github: 'https://github.com/MHFADev/vyrja-class',
  },
  {
    slug: 'politeknik-ssr', title: 'Politeknik SSR PKL System',
    category: { id: 'Sistem Web', en: 'Web System' },
    desc: { id: 'Sistem PKL Politeknik SSR: absensi, logbook, pengajuan izin, dan approval dalam satu web.', en: 'Internship (PKL) system for Politeknik SSR: attendance, logbooks, leave requests, and approvals in one web app.' },
    tech: ['Next.js', 'Supabase', 'PostgreSQL'],
    github: 'https://github.com/MHFADev/PoliteknikSSR', live: 'https://pkl.politeknikssr.web.id',
  },
  {
    slug: 'umkm-kemayoran', title: 'UMKM Kemayoran E-Catalog',
    category: { id: 'Katalog Digital', en: 'Digital Catalog' },
    desc: { id: 'Katalog digital UMKM Kemayoran, Bogor: produk & penjual lokal, panel admin, komentar termoderasi.', en: 'Digital catalog for UMKM in Kemayoran, Bogor: local products & sellers, admin panel, moderated comments.' },
    tech: ['Next.js', 'Supabase', 'Vercel'],
    github: 'https://github.com/MHFADev/E-catalog', live: 'https://umkmkemayoran.com',
  },
  {
    slug: 'aetheria-pixels', title: 'Aetheria Pixels',
    category: { id: 'Game Browser', en: 'Browser Game' },
    desc: { id: 'Game pixel endless wilds di browser: biome, boss, skill, dan crafting, tanpa install.', en: 'Endless-wilds pixel game in the browser: biomes, bosses, skills, and crafting, no install needed.' },
    tech: ['JavaScript', 'Canvas', 'Web Audio'],
    github: 'https://github.com/MHFADev/porto', live: 'https://gitcdn.link/cdn/MHFADev/porto/main/index.html',
  },
  {
    slug: 'new-porto', title: 'New-porto',
    category: { id: 'Portofolio', en: 'Portfolio' },
    desc: { id: 'Portofolio ini sendiri: hero scroll-scrubbed, auto-translate ID/EN, dan panel admin.', en: 'This portfolio itself: scroll-scrubbed hero, ID/EN auto-translation, and an admin panel.' },
    tech: ['Next.js', 'TypeScript', 'Tailwind'],
    github: 'https://github.com/MHFADev/New-porto', live: 'https://www.mhilmi.my.id',
  },
  {
    slug: 'ramzy-landing', title: 'Ramzy Landing',
    category: { id: 'Landing Page', en: 'Landing Page' },
    desc: { id: 'Landing resmi Ramzy: fitur, cara kerja, screenshot, dan unduhan APK.', en: "Ramzy's official landing page: features, how it works, screenshots, and the APK download." },
    tech: ['React', 'TypeScript', 'Vite'],
    github: 'https://github.com/MHFADev/ramzy-landing', live: 'https://ramzyapp.vercel.app',
  },
  {
    slug: 'handtracking-ar', title: 'HandTracking AR',
    category: { id: 'Computer Vision', en: 'Computer Vision' },
    desc: { id: 'Kamera AR hand-tracking real-time dengan 11 filter cyberpunk dan kontrol gestur via MediaPipe.', en: 'Real-time hand-tracking AR camera with 11 cyberpunk filters and gesture controls, powered by MediaPipe.' },
    tech: ['Python', 'MediaPipe', 'OpenCV'],
    github: 'https://github.com/MHFADev/HandTracking',
  },
  {
    slug: 'smartsort-cli', title: 'SmartSort CLI',
    category: { id: 'Alat CLI', en: 'CLI Tool' },
    desc: { id: 'CLI offline untuk organize, analyze, dan clean file: smart sorting + deteksi duplikat SHA256.', en: 'Offline CLI to organize, analyze, and clean files: smart sorting + SHA256 duplicate detection.' },
    tech: ['TypeScript', 'Node.js', 'CLI'],
    github: 'https://github.com/MHFADev/smartsort-cli',
  },
  {
    slug: 'github-profile', title: 'GitHub Profile README',
    category: { id: 'Profil GitHub', en: 'GitHub Profile' },
    desc: { id: 'README profil GitHub animasi/interaktif: SVG custom dan badge data live.', en: 'Animated, interactive GitHub profile README: custom SVG and live-data badges.' },
    tech: ['SVG', 'GitHub Actions', 'Markdown'],
    github: 'https://github.com/MHFADev/MHFADev', live: 'https://github.com/MHFADev',
  },
];

/** Text overrides for one project, edited from the admin panel. Empty or
 *  missing fields fall back to the static catalogue values above. */
export type GithubProjectEdit = {
  title?: string;
  categoryId?: string;
  categoryEn?: string;
  descId?: string;
  descEn?: string;
};

/** Admin-managed overrides stored in meta.json. All fields optional so old
 *  meta.json files (without this key) keep working unchanged. */
export type GithubProjectsMeta = {
  /** Slugs in display order; unknown/missing slugs are repaired on read. */
  order?: string[];
  /** Slugs hidden from the public site. */
  hidden?: string[];
  edits?: Record<string, GithubProjectEdit>;
  /** Section 06 overrides; see the world catalogue at the bottom. */
  world?: WorldMeta;
};

export type ResolvedGithubProject = GithubProject & {
  hidden: boolean;
  edited: boolean;
};

const KNOWN_SLUGS = new Set(GITHUB_PROJECTS.map((p) => p.slug));

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().slice(0, max);
  return trimmed ? trimmed : undefined;
}

function cleanSlugList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && KNOWN_SLUGS.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

/** Validate/repair untrusted override data (meta.json or admin POST body).
 *  Unknown slugs and non-string fields are dropped; an order that omits
 *  projects gets the missing ones appended in catalogue order, so a project
 *  added to the catalogue later can never silently disappear. */
export function normalizeGithubProjectsMeta(value: unknown): GithubProjectsMeta {
  if (!value || typeof value !== 'object') return {};
  const input = value as Partial<GithubProjectsMeta>;
  const order = cleanSlugList(input.order);
  for (const project of GITHUB_PROJECTS) {
    if (!order.includes(project.slug)) order.push(project.slug);
  }
  const hidden = cleanSlugList(input.hidden);
  const edits: Record<string, GithubProjectEdit> = {};
  if (input.edits && typeof input.edits === 'object') {
    for (const [slug, raw] of Object.entries(input.edits)) {
      if (!KNOWN_SLUGS.has(slug) || !raw || typeof raw !== 'object') continue;
      const edit: GithubProjectEdit = {
        title: cleanText(raw.title, 80),
        categoryId: cleanText(raw.categoryId, 60),
        categoryEn: cleanText(raw.categoryEn, 60),
        descId: cleanText(raw.descId, 400),
        descEn: cleanText(raw.descEn, 400),
      };
      if (Object.values(edit).some(Boolean)) edits[slug] = edit;
    }
  }
  const meta: GithubProjectsMeta = {};
  // Only persist an order when it differs from the catalogue default.
  if (order.some((slug, i) => slug !== GITHUB_PROJECTS[i].slug)) meta.order = order;
  if (hidden.length) meta.hidden = hidden;
  if (Object.keys(edits).length) meta.edits = edits;
  const world = normalizeWorldMeta(input.world);
  if (Object.keys(world).length) meta.world = world;
  return meta;
}

/** Full ordered list with edits applied and hidden flags set (admin view). */
export function resolveGithubProjects(meta?: GithubProjectsMeta | null): ResolvedGithubProject[] {
  const clean = normalizeGithubProjectsMeta(meta ?? {});
  const order = clean.order ?? GITHUB_PROJECTS.map((p) => p.slug);
  const hidden = new Set(clean.hidden ?? []);
  const bySlug = new Map(GITHUB_PROJECTS.map((p) => [p.slug, p]));
  return order.map((slug) => {
    const base = bySlug.get(slug)!;
    const edit = clean.edits?.[slug];
    return {
      ...base,
      title: edit?.title ?? base.title,
      category: {
        id: edit?.categoryId ?? base.category.id,
        en: edit?.categoryEn ?? base.category.en,
      },
      desc: {
        id: edit?.descId ?? base.desc.id,
        en: edit?.descEn ?? base.desc.en,
      },
      hidden: hidden.has(slug),
      edited: Boolean(edit),
    };
  });
}

/** What the public site shows: ordered, edited, hidden removed. */
export function visibleGithubProjects(meta?: GithubProjectsMeta | null): GithubProject[] {
  return resolveGithubProjects(meta)
    .filter((p) => !p.hidden)
    .map((p) => ({
      slug: p.slug, title: p.title, category: p.category, desc: p.desc,
      note: p.note, tech: p.tech, github: p.github, live: p.live,
    }));
}

/* ------------------------------------------------------------------ */
/* Section 06 "Jelajahi Dunia / Scroll the World" catalogue + overrides */
/* ------------------------------------------------------------------ */

/** Scene images uploaded from the admin panel go through the existing
 *  project-image upload endpoint with this file-name prefix, so the photo
 *  project lists (admin + public) can filter them out. */
export const WORLD_IMAGE_PREFIX = 'worldscene-';

export type WorldText = { id: string; en: string };

export type WorldScene = {
  slug: string;
  img: string;
  eyebrow: WorldText;
  short: WorldText;
  title: WorldText;
  body: WorldText;
  tags: WorldText[];
  accent: string;
};

const tag = (id: string, en: string): WorldText => ({ id, en });

export const WORLD_SCENES: WorldScene[] = [
  {
    slug: 'meja-kerja',
    img: '/foto/WhatsApp%20Image%202026-07-22%20at%2009.57.08.webp',
    eyebrow: { en: '01 · The bench', id: '01 · Meja kerja' },
    short: { en: 'The bench', id: 'Meja kerja' },
    title: { en: 'From the workbench up.', id: 'Dari meja kerja ke atas.' },
    body: { en: 'Every system I touch gets the same treatment: diagnosed, stabilized, documented.', id: 'Setiap sistem yang saya sentuh mendapat perlakuan yang sama: didiagnosis, distabilkan, didokumentasikan.' },
    tags: [tag('Dukungan', 'Support'), tag('Pemecahan Masalah', 'Troubleshooting'), tag('Perawatan', 'Maintenance')],
    accent: '#c6ff33',
  },
  {
    slug: 'kode',
    img: '/foto/IMG_20260709_130641.webp',
    eyebrow: { en: '02 · The code', id: '02 · Kode' },
    short: { en: 'The code', id: 'Kode' },
    title: { en: 'Where maintenance meets software.', id: 'Saat perawatan bertemu perangkat lunak.' },
    body: { en: 'Support tools, dashboards, and full apps, shipped with Next.js & TypeScript.', id: 'Alat pendukung, dasbor, dan aplikasi penuh, dibangun dengan Next.js & TypeScript.' },
    tags: [tag('Next.js', 'Next.js'), tag('TypeScript', 'TypeScript'), tag('Full-Stack', 'Full-Stack')],
    accent: '#7d39eb',
  },
  {
    slug: 'lapangan',
    img: '/foto/WhatsApp%20Image%202026-07-09%20at%2012.06.57.webp',
    eyebrow: { en: '03 · On the floor', id: '03 · Di lapangan' },
    short: { en: 'On the floor', id: 'Di lapangan' },
    title: { en: 'Hands-on support.', id: 'Dukungan langsung di lokasi.' },
    body: { en: 'Close to the end user, on-site when it counts, calm under pressure.', id: 'Dekat dengan pengguna akhir, hadir di lokasi saat dibutuhkan, tenang di bawah tekanan.' },
    tags: [tag('Dukungan IT', 'IT Support'), tag('Jaringan', 'Network'), tag('Di Lokasi', 'On-site')],
    accent: '#ffffff',
  },
  {
    slug: 'infrastruktur',
    img: '/foto/WhatsApp%20Image%202026-07-11%20at%2012.08.26.webp',
    eyebrow: { en: '04 · The infrastructure', id: '04 · Infrastruktur' },
    short: { en: 'Infrastructure', id: 'Infrastruktur' },
    title: { en: 'Keeping systems alive.', id: 'Menjaga sistem tetap hidup.' },
    body: { en: 'Servers, switches, and the connections between them, stable and monitored.', id: 'Server, switch, dan koneksi di antaranya, stabil dan terpantau.' },
    tags: [tag('Infrastruktur', 'Infrastructure'), tag('Server', 'Server'), tag('Jaringan', 'Network')],
    accent: '#a678ff',
  },
];

export const WORLD_SECTION_DEFAULTS = {
  kicker: { id: 'CATATAN LAPANGAN / 2026', en: 'FIELD NOTES / 2026' } as WorldText,
  heading: { id: 'Kerja nyata. Dunia nyata.', en: 'Real work. Real world.' } as WorldText,
  intro: {
    id: 'Gerakkan pandangan menyamping sementara halaman bergerak ke bawah. Tur dunia kecil melalui sistem, kode, dan kerja langsung di balik setiap hasil.',
    en: 'Drag your eyes sideways while the page moves down. A small world tour through the systems, code, and hands-on work behind every result.',
  } as WorldText,
  finale: { id: 'Proyek besar Anda berikutnya.', en: 'Your next big thing.' } as WorldText,
};

/** Per-scene overrides from the admin panel. Empty/missing fields fall back
 *  to the catalogue; empty tag lists fall back too. */
export type WorldSceneEdit = {
  titleId?: string; titleEn?: string;
  bodyId?: string; bodyEn?: string;
  eyebrowId?: string; eyebrowEn?: string;
  shortId?: string; shortEn?: string;
  tagsId?: string[]; tagsEn?: string[];
  /** Uploaded replacement image URL (/api/images/…). */
  image?: string;
  /** Accent colour, #rrggbb. */
  accent?: string;
};

export type WorldSectionEdit = {
  kickerId?: string; kickerEn?: string;
  headingId?: string; headingEn?: string;
  introId?: string; introEn?: string;
  finaleId?: string; finaleEn?: string;
};

export type WorldMeta = {
  order?: string[];
  hidden?: string[];
  edits?: Record<string, WorldSceneEdit>;
  section?: WorldSectionEdit;
};

export type ResolvedWorldScene = WorldScene & { hidden: boolean; edited: boolean; eyebrowEdited: boolean };
export type ResolvedWorldSection = {
  kicker: WorldText; heading: WorldText; intro: WorldText; finale: WorldText;
  /** True when the heading text itself was overridden (plain rendering). */
  headingEdited: boolean;
  finaleEdited: boolean;
};

const WORLD_SLUGS = new Set(WORLD_SCENES.map((s) => s.slug));

function cleanWorldSlugList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item === 'string' && WORLD_SLUGS.has(item) && !seen.has(item)) {
      seen.add(item);
      out.push(item);
    }
  }
  return out;
}

function cleanTagList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const tags = value
    .map((item) => cleanText(item, 40))
    .filter((item): item is string => Boolean(item))
    .slice(0, 8);
  return tags.length ? tags : undefined;
}

function cleanWorldImage(value: unknown): string | undefined {
  const text = cleanText(value, 500);
  if (!text) return undefined;
  // Only our own image proxy / bundled photos — never arbitrary schemes.
  return /^\/api\/images\/[^\s]+$/.test(text) || /^\/foto\/[^\s]+$/.test(text) ? text : undefined;
}

function cleanAccent(value: unknown): string | undefined {
  const text = cleanText(value, 7);
  return text && /^#[0-9a-f]{6}$/i.test(text) ? text.toLowerCase() : undefined;
}

/** Validate/repair untrusted world override data, same contract as
 *  normalizeGithubProjectsMeta: unknown scenes/fields dropped, partial
 *  order repaired so no scene can silently disappear. */
export function normalizeWorldMeta(value: unknown): WorldMeta {
  if (!value || typeof value !== 'object') return {};
  const input = value as Partial<WorldMeta>;
  const order = cleanWorldSlugList(input.order);
  for (const scene of WORLD_SCENES) {
    if (!order.includes(scene.slug)) order.push(scene.slug);
  }
  const hidden = cleanWorldSlugList(input.hidden);
  const edits: Record<string, WorldSceneEdit> = {};
  if (input.edits && typeof input.edits === 'object') {
    for (const [slug, raw] of Object.entries(input.edits)) {
      if (!WORLD_SLUGS.has(slug) || !raw || typeof raw !== 'object') continue;
      const edit: WorldSceneEdit = {
        titleId: cleanText(raw.titleId, 120),
        titleEn: cleanText(raw.titleEn, 120),
        bodyId: cleanText(raw.bodyId, 500),
        bodyEn: cleanText(raw.bodyEn, 500),
        eyebrowId: cleanText(raw.eyebrowId, 60),
        eyebrowEn: cleanText(raw.eyebrowEn, 60),
        shortId: cleanText(raw.shortId, 40),
        shortEn: cleanText(raw.shortEn, 40),
        tagsId: cleanTagList(raw.tagsId),
        tagsEn: cleanTagList(raw.tagsEn),
        image: cleanWorldImage(raw.image),
        accent: cleanAccent(raw.accent),
      };
      if (Object.values(edit).some(Boolean)) edits[slug] = edit;
    }
  }
  let section: WorldSectionEdit | undefined;
  if (input.section && typeof input.section === 'object') {
    const raw = input.section;
    const cleaned: WorldSectionEdit = {
      kickerId: cleanText(raw.kickerId, 80),
      kickerEn: cleanText(raw.kickerEn, 80),
      headingId: cleanText(raw.headingId, 160),
      headingEn: cleanText(raw.headingEn, 160),
      introId: cleanText(raw.introId, 600),
      introEn: cleanText(raw.introEn, 600),
      finaleId: cleanText(raw.finaleId, 160),
      finaleEn: cleanText(raw.finaleEn, 160),
    };
    if (Object.values(cleaned).some(Boolean)) section = cleaned;
  }
  const meta: WorldMeta = {};
  if (order.some((slug, i) => slug !== WORLD_SCENES[i].slug)) meta.order = order;
  if (hidden.length) meta.hidden = hidden;
  if (Object.keys(edits).length) meta.edits = edits;
  if (section) meta.section = section;
  return meta;
}

function resolveTags(base: WorldText[], edit?: WorldSceneEdit): WorldText[] {
  if (!edit?.tagsId && !edit?.tagsEn) return base;
  const count = Math.max(edit.tagsId?.length ?? 0, edit.tagsEn?.length ?? 0);
  return Array.from({ length: count }, (_, i) => ({
    id: edit.tagsId?.[i] ?? edit.tagsEn?.[i] ?? '',
    en: edit.tagsEn?.[i] ?? edit.tagsId?.[i] ?? '',
  }));
}

/** Full ordered scene list with edits applied and hidden flags (admin view). */
export function resolveWorldScenes(meta?: WorldMeta | null): ResolvedWorldScene[] {
  const clean = normalizeWorldMeta(meta ?? {});
  const order = clean.order ?? WORLD_SCENES.map((s) => s.slug);
  const hidden = new Set(clean.hidden ?? []);
  const bySlug = new Map(WORLD_SCENES.map((s) => [s.slug, s]));
  return order.map((slug) => {
    const base = bySlug.get(slug)!;
    const edit = clean.edits?.[slug];
    return {
      slug,
      img: edit?.image ?? base.img,
      eyebrow: { id: edit?.eyebrowId ?? base.eyebrow.id, en: edit?.eyebrowEn ?? base.eyebrow.en },
      short: { id: edit?.shortId ?? base.short.id, en: edit?.shortEn ?? base.short.en },
      title: { id: edit?.titleId ?? base.title.id, en: edit?.titleEn ?? base.title.en },
      body: { id: edit?.bodyId ?? base.body.id, en: edit?.bodyEn ?? base.body.en },
      tags: resolveTags(base.tags, edit),
      accent: edit?.accent ?? base.accent,
      hidden: hidden.has(slug),
      edited: Boolean(edit),
      eyebrowEdited: Boolean(edit?.eyebrowId || edit?.eyebrowEn),
    };
  });
}

/** What the public site shows: ordered, edited, hidden removed. */
export type VisibleWorldScene = WorldScene & { eyebrowEdited: boolean };

export function visibleWorldScenes(meta?: WorldMeta | null): VisibleWorldScene[] {
  return resolveWorldScenes(meta)
    .filter((s) => !s.hidden)
    .map(({ slug, img, eyebrow, short, title, body, tags, accent, eyebrowEdited }) => ({ slug, img, eyebrow, short, title, body, tags, accent, eyebrowEdited }));
}

export function resolveWorldSection(meta?: WorldMeta | null): ResolvedWorldSection {
  const section = normalizeWorldMeta(meta ?? {}).section;
  const pick = (key: keyof typeof WORLD_SECTION_DEFAULTS, id?: string, en?: string): WorldText => ({
    id: id ?? WORLD_SECTION_DEFAULTS[key].id,
    en: en ?? WORLD_SECTION_DEFAULTS[key].en,
  });
  return {
    kicker: pick('kicker', section?.kickerId, section?.kickerEn),
    heading: pick('heading', section?.headingId, section?.headingEn),
    intro: pick('intro', section?.introId, section?.introEn),
    finale: pick('finale', section?.finaleId, section?.finaleEn),
    headingEdited: Boolean(section?.headingId || section?.headingEn),
    finaleEdited: Boolean(section?.finaleId || section?.finaleEn),
  };
}
