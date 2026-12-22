/* Shared GitHub-project catalogue: the public portfolio renders these cards
   (Circular Gallery + detail grid) and the admin panel manages visibility,
   order, and text edits on top of them. Overrides live in meta.json under
   `githubProjects`; this static list stays the fallback when storage or the
   API is unavailable. Preview images: /public/projects/<slug>.webp. */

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
