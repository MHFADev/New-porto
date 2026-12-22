'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PROFILE, LANYARD_IMAGE_PREFIX } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import {
  GITHUB_PROJECTS,
  WORLD_IMAGE_PREFIX,
  WORLD_SCENES,
  WORLD_SECTION_DEFAULTS,
  normalizeGithubProjectsMeta,
  normalizeWorldMeta,
  resolveGithubProjects,
  resolveWorldScenes,
} from '@/lib/github-projects';
import type { GithubProjectEdit, GithubProjectsMeta, ResolvedWorldScene, WorldMeta, WorldSceneEdit, WorldSectionEdit } from '@/lib/github-projects';
import {
  CertificateEditor,
  EmptyState,
  GithubProjectEditor,
  IconPicker,
  LoadingScreen,
  LoginScreen,
  Notice,
  ProfileArea,
  ProfileEditor,
  ProfileField,
  ProjectEditor,
  SearchBar,
  SectionTitle,
  SelectedIcons,
  StatCard,
  dangerBtnCls,
  focusRing,
  formatBytes,
  ghostBtnCls,
  panelCls,
  primaryBtnCls,
  profileCompletion,
} from './editors';
import type { Certificate, Icon, Project } from './editors';

type State = 'loading' | 'auth' | 'ready';
type PickerTarget = { kind: 'global' } | { kind: 'project'; name: string };
type Tab = 'overview' | 'profil' | 'sertifikat' | 'tech' | 'foto' | 'github' | 'dunia';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'profil', label: 'Profil' },
  { id: 'sertifikat', label: 'Sertifikat' },
  { id: 'tech', label: 'Tech Stack' },
  { id: 'foto', label: 'Project Foto' },
  { id: 'github', label: 'Proyek GitHub' },
  { id: 'dunia', label: 'Jelajahi Dunia' },
];

type SnapshotData = {
  projects: Project[];
  certificates: Certificate[];
  techStack: string[];
  profile: Profile;
  githubMeta: GithubProjectsMeta;
  worldMeta: WorldMeta;
};

/** Canonical serialization for dirty-checking. The snapshot taken right
 *  after load (or a successful save) is compared against current state, so
 *  loading/normalizing server data never marks the form dirty by itself. */
function serialize(data: SnapshotData): string {
  return JSON.stringify({
    projects: data.projects.map((p) => ({ name: p.name, title: p.title, desc: p.desc, techStack: p.techStack })),
    certificates: data.certificates.map((c) => ({
      name: c.name, title: c.title ?? '', issuer: c.issuer ?? '', year: c.year ?? '',
      desc: c.desc ?? '', verifyUrl: c.verifyUrl ?? '',
    })),
    techStack: data.techStack,
    profile: data.profile,
    githubMeta: normalizeGithubProjectsMeta(data.githubMeta),
    worldMeta: normalizeWorldMeta(data.worldMeta),
  });
}

const MAX_IMAGE_FILES = 6;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_DOC_BYTES = 10 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTTP_URL_RE = /^https?:\/\/\S+$/;
const LINK_URL_RE = /^(https?:\/\/|mailto:|tel:)\S+$/;

export default function AdminPage() {
  const [state, setState] = useState<State>('loading');
  const [tab, setTab] = useState<Tab>('overview');
  const [projects, setProjects] = useState<Project[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [icons, setIcons] = useState<Icon[]>([]);
  const [techStack, setTechStack] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [githubMeta, setGithubMeta] = useState<GithubProjectsMeta>({});
  const [worldMeta, setWorldMeta] = useState<WorldMeta>({});
  const [storageConfigured, setStorageConfigured] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [deleting, setDeleting] = useState('');
  const [uploading, setUploading] = useState('');
  const [uploadInfo, setUploadInfo] = useState<string[]>([]);
  const [cvUploading, setCvUploading] = useState(false);
  const [lanyardUploading, setLanyardUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [iconQuery, setIconQuery] = useState('');
  const [iconResults, setIconResults] = useState<Icon[]>([]);
  const [iconLoading, setIconLoading] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');
  const [certQuery, setCertQuery] = useState('');
  const [githubQuery, setGithubQuery] = useState('');

  const snapshotRef = useRef<string | null>(null);
  const snapshotDataRef = useRef<SnapshotData | null>(null);

  const iconMap = useMemo(() => new Map(icons.map((icon) => [icon.slug, icon])), [icons]);
  const githubResolved = useMemo(() => resolveGithubProjects(githubMeta), [githubMeta]);
  const githubVisible = githubResolved.filter((p) => !p.hidden).length;
  const worldResolved = useMemo(() => resolveWorldScenes(worldMeta), [worldMeta]);
  const worldVisible = worldResolved.filter((scene) => !scene.hidden).length;

  const currentData: SnapshotData = { projects, certificates, techStack, profile, githubMeta, worldMeta };
  const dirty = snapshotRef.current !== null && serialize(currentData) !== snapshotRef.current;

  function takeSnapshot(data: SnapshotData) {
    snapshotRef.current = serialize(data);
    snapshotDataRef.current = JSON.parse(JSON.stringify(data)) as SnapshotData;
  }

  async function load() {
    const res = await fetch('/api/admin/data');
    if (res.status === 401) {
      setState('auth');
      return;
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setError(data.error ?? 'Gagal memuat project.');
      setState('auth');
      return;
    }
    const data = (await res.json()) as {
      projects: Project[]; certificates: Certificate[]; icons: Icon[];
      techStack: string[]; profile: Profile; storageConfigured: boolean;
      githubProjects?: GithubProjectsMeta;
      world?: WorldMeta;
    };
    const loaded: SnapshotData = {
      projects: (data.projects ?? []).map((p) => ({ ...p, title: p.title ?? '', desc: p.desc ?? '', techStack: p.techStack ?? [] })),
      certificates: (data.certificates ?? []).map((c) => ({
        ...c, title: c.title ?? '', issuer: c.issuer ?? '', year: c.year ?? '', desc: c.desc ?? '', verifyUrl: c.verifyUrl ?? '',
      })),
      techStack: data.techStack ?? [],
      profile: data.profile,
      // World overrides have their own state/tab; strip them out of the
      // GitHub meta so the two managers never overwrite each other.
      githubMeta: normalizeGithubProjectsMeta({ ...data.githubProjects, world: undefined }),
      worldMeta: normalizeWorldMeta(data.world ?? data.githubProjects?.world),
    };
    setProjects(loaded.projects);
    setCertificates(loaded.certificates);
    setIcons(data.icons);
    setIconResults(data.icons);
    setTechStack(loaded.techStack);
    setProfile(loaded.profile);
    setGithubMeta(loaded.githubMeta);
    setWorldMeta(loaded.worldMeta);
    setStorageConfigured(data.storageConfigured);
    takeSnapshot(loaded);
    setState('ready');
  }

  useEffect(() => {
    const hash = window.location.hash.replace('#', '') as Tab;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time tab restore from URL hash
    if (TABS.some((t) => t.id === hash)) setTab(hash);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount
  }, []);

  function switchTab(next: Tab) {
    setTab(next);
    window.history.replaceState(null, '', `#${next}`);
  }

  useEffect(() => {
    if (!pickerTarget) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/icons?q=${encodeURIComponent(iconQuery)}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = (await res.json()) as { icons: Icon[] };
        setIconResults(data.icons);
        setIcons((previous) => {
          const merged = new Map(previous.map((icon) => [icon.slug, icon]));
          data.icons.forEach((icon) => merged.set(icon.slug, icon));
          return [...merged.values()];
        });
        setIconLoading(false);
      } catch (requestError) {
        if ((requestError as Error).name !== 'AbortError') {
          console.error('Icon search failed:', requestError);
          setIconLoading(false);
        }
      }
    }, 180);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [iconQuery, pickerTarget]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function login(event: React.FormEvent) {
    event.preventDefault();
    setError('');
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      setError('Password salah.');
      return;
    }
    setPassword('');
    await load();
  }

  async function logout() {
    if (dirty && !window.confirm('Ada perubahan yang belum disimpan. Keluar dan buang perubahan itu?')) return;
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    snapshotRef.current = null;
    snapshotDataRef.current = null;
    setPassword('');
    setNotice('');
    setError('');
    setState('auth');
  }

  function validate(): { message: string; tab: Tab } | null {
    if (profile.email.trim() && !EMAIL_RE.test(profile.email.trim())) {
      return { message: `Email profil tidak valid: “${profile.email}”. Perbaiki di tab Profil sebelum menyimpan.`, tab: 'profil' };
    }
    const urlFields: [string, string][] = [
      ['Website', profile.website],
      ['GitHub', profile.github],
      ['LinkedIn', profile.linkedin],
    ];
    for (const [label, value] of urlFields) {
      if (value.trim() && !HTTP_URL_RE.test(value.trim())) {
        return { message: `URL ${label} harus diawali http:// atau https:// — sekarang: “${value}”.`, tab: 'profil' };
      }
    }
    for (const link of profile.extraLinks) {
      if (link.url.trim() && !LINK_URL_RE.test(link.url.trim())) {
        return { message: `URL tautan tambahan “${link.label || link.url}” tidak valid. Pakai https://, mailto:, atau tel:.`, tab: 'profil' };
      }
      if (link.url.trim() && !link.label.trim()) {
        return { message: 'Ada tautan tambahan yang URL-nya terisi tapi label tombolnya kosong. Isi labelnya di tab Profil.', tab: 'profil' };
      }
    }
    for (const cert of certificates) {
      if (cert.verifyUrl?.trim() && !HTTP_URL_RE.test(cert.verifyUrl.trim())) {
        return { message: `Link verifikasi sertifikat “${cert.title || cert.name}” harus diawali https://.`, tab: 'sertifikat' };
      }
    }
    return null;
  }

  async function save() {
    if (saving) return;
    const problem = validate();
    if (problem) {
      setError(problem.message);
      setNotice('');
      switchTab(problem.tab);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    // World + GitHub text fields keep the raw keystrokes in state (see
    // editWorld/editGithub); they are normalized/trimmed here, once, at
    // save time, and state is aligned to the normalized result below.
    const normalizedGithub = normalizeGithubProjectsMeta(githubMeta);
    const normalizedWorld = normalizeWorldMeta(worldMeta);
    const payload: SnapshotData = { projects, certificates, techStack, profile, githubMeta: normalizedGithub, worldMeta: normalizedWorld };
    try {
      const res = await fetch('/api/admin/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projects, certificates, techStack, profile,
          githubProjects: normalizedGithub,
          world: normalizedWorld,
          projectOrder: projects.map((p) => p.name),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Gagal menyimpan perubahan.');
        return;
      }
      setGithubMeta(normalizedGithub);
      setWorldMeta(normalizedWorld);
      takeSnapshot(payload);
      setLastSavedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      setNotice('Semua perubahan berhasil disimpan ke GitHub.');
    } catch {
      setError('Koneksi gagal saat menyimpan. Perubahanmu masih ada di halaman ini, coba simpan lagi.');
    } finally {
      setSaving(false);
    }
  }

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function discardChanges() {
    const snapshot = snapshotDataRef.current;
    if (!snapshot || !dirty) return;
    if (!window.confirm('Buang semua perubahan yang belum disimpan dan kembali ke data terakhir tersimpan? File yang sudah terunggah/terhapus dari storage tidak ikut kembali.')) return;
    const restored = JSON.parse(JSON.stringify(snapshot)) as SnapshotData;
    setProjects(restored.projects);
    setCertificates(restored.certificates);
    setTechStack(restored.techStack);
    setProfile(restored.profile);
    setGithubMeta(restored.githubMeta);
    setWorldMeta(restored.worldMeta);
    setError('');
    setNotice('Perubahan dibuang. Data kembali ke versi terakhir tersimpan.');
  }

  async function uploadFiles(input: FileList | File[]) {
    const files = Array.from(input).slice(0, MAX_IMAGE_FILES);
    if (!files.length) return;
    setError('');
    setNotice('');
    setUploadInfo(files.map((f) => `${f.name} · ${formatBytes(f.size)}`));

    const added: Project[] = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      if (!IMAGE_TYPES.includes(file.type)) {
        setError(`${file.name}: format gambar belum didukung.`);
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setError(`${file.name}: ukuran maksimal 8 MB.`);
        continue;
      }
      setUploading(`${index + 1}/${files.length}`);
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/images', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { project?: Project; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? `Gagal mengunggah ${file.name}.`);
        continue;
      }
      added.push(data.project);
    }

    setUploading('');
    if (added.length) {
      setProjects((previous) => [...added, ...previous]);
      setNotice(`${added.length} gambar berhasil diunggah. Lengkapi detail dan tech stack, lalu simpan.`);
    }
  }

  async function deleteProject(project: Project) {
    const label = project.title || project.name;
    if (!window.confirm(`Hapus project “${label}” beserta file gambarnya secara permanen?`)) return;
    setDeleting(project.name);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/images?name=${encodeURIComponent(project.name)}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Gagal menghapus project.');
        return;
      }
      setProjects((previous) => previous.filter((item) => item.name !== project.name));
      setNotice('Gambar terhapus. Tekan “Simpan semua perubahan” untuk menghapus metadata project juga.');
    } catch {
      setError('Koneksi gagal saat menghapus project.');
    } finally {
      setDeleting('');
    }
  }

  function moveProject(name: string, dir: 1 | -1) {
    setProjects((previous) => {
      const index = previous.findIndex((p) => p.name === name);
      const target = index + dir;
      if (index < 0 || target < 0 || target >= previous.length) return previous;
      const next = [...previous];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  async function uploadCv(file: File) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('File CV harus berformat PDF.');
      return;
    }
    if (!file.size || file.size > MAX_DOC_BYTES) {
      setError('Ukuran CV maksimal 10 MB.');
      return;
    }
    setCvUploading(true);
    setError('');
    setNotice('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/cv', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { fileName?: string; error?: string };
      if (!res.ok || !data.fileName) {
        setError(data.error ?? 'Gagal mengunggah CV.');
        return;
      }
      updateProfile({ cvFileName: data.fileName });
      setNotice(`CV “${file.name}” (${formatBytes(file.size)}) terunggah. Simpan semua perubahan untuk menampilkan tombol download di website.`);
    } catch {
      setError('Koneksi gagal saat mengunggah CV.');
    } finally {
      setCvUploading(false);
    }
  }

  async function deleteCv() {
    if (!window.confirm('Hapus file CV dari storage?')) return;
    setCvUploading(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/admin/cv', { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Gagal menghapus CV.');
        return;
      }
      updateProfile({ cvFileName: '' });
      setNotice('CV terhapus. Simpan semua perubahan untuk menghapus tombol download dari website.');
    } catch {
      setError('Koneksi gagal saat menghapus CV.');
    } finally {
      setCvUploading(false);
    }
  }

  async function uploadLanyardPhoto(file: File) {
    if (!IMAGE_TYPES.includes(file.type)) {
      setError(`${file.name}: format gambar belum didukung. Pakai JPG, PNG, WebP, AVIF, atau GIF.`);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(`${file.name}: ukuran maksimal 8 MB.`);
      return;
    }
    setLanyardUploading(true);
    setError('');
    setNotice('');
    setUploadInfo([`${file.name} · ${formatBytes(file.size)}`]);
    try {
      // Reserved prefix: shares the photo storage folder but is filtered
      // out of the photo-project lists (admin + public), like worldscene-.
      const renamed = new File([file], `${LANYARD_IMAGE_PREFIX}photo-${file.name}`, { type: file.type });
      const form = new FormData();
      form.append('file', renamed);
      const res = await fetch('/api/admin/images', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { project?: Project; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? `Gagal mengunggah ${file.name}.`);
        return;
      }
      updateProfile({ lanyardPhoto: data.project.url });
      setNotice(`Foto lanyard “${file.name}” (${formatBytes(file.size)}) terunggah. Simpan semua perubahan untuk menampilkannya di kartu ID section Tentang.`);
    } catch {
      setError('Koneksi gagal saat mengunggah foto lanyard.');
    } finally {
      setLanyardUploading(false);
    }
  }

  function removeLanyardPhoto() {
    updateProfile({ lanyardPhoto: '' });
    setNotice('Foto lanyard dilepas, kartu ID kembali ke placeholder H. Simpan semua perubahan untuk menerapkannya di website.');
  }

  async function uploadCertificateFile(file: File) {
    if (!storageConfigured) return;
    if (file.size > MAX_DOC_BYTES) { setError('Ukuran sertifikat maksimal 10 MB.'); return; }
    setUploading('certificate');
    setError('');
    setNotice('');
    setUploadInfo([`${file.name} · ${formatBytes(file.size)}`]);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/admin/certificates', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { fileName?: string; url?: string; error?: string };
      if (!res.ok || !data.fileName || !data.url) {
        setError(data.error ?? 'Gagal mengunggah sertifikat.');
        return;
      }
      setCertificates((previous) => [{ name: data.fileName!, url: data.url!, title: '', issuer: '', year: '', desc: '', verifyUrl: '' }, ...previous]);
      setNotice(`Sertifikat “${file.name}” (${formatBytes(file.size)}) terunggah. Lengkapi metadata lalu simpan perubahan.`);
    } catch {
      setError('Koneksi gagal saat mengunggah sertifikat.');
    } finally {
      setUploading('');
    }
  }

  async function deleteCertificateFile(certificate: Certificate) {
    if (!window.confirm(`Hapus sertifikat “${certificate.title || certificate.name}” secara permanen?`)) return;
    setDeleting(certificate.name);
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/admin/certificates?name=${encodeURIComponent(certificate.name)}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Gagal menghapus sertifikat.');
        return;
      }
      setCertificates((previous) => previous.filter((item) => item.name !== certificate.name));
      setNotice('Sertifikat terhapus. Simpan untuk menghapus metadata.');
    } catch {
      setError('Koneksi gagal saat menghapus sertifikat.');
    } finally {
      setDeleting('');
    }
  }

  function updateCertificate(name: string, update: Partial<Certificate>) {
    setCertificates((previous) => previous.map((certificate) => certificate.name === name ? { ...certificate, ...update } : certificate));
  }

  function updateProject(name: string, update: Partial<Project>) {
    setProjects((previous) => previous.map((project) => project.name === name ? { ...project, ...update } : project));
  }

  function updateProfile(update: Partial<Profile>) {
    setProfile((previous) => ({ ...previous, ...update }));
  }

  /* --- GitHub project manager --- */

  // Same raw-draft rule as the Jelajahi Dunia manager below: text edits are
  // stored exactly as typed, never normalized per keystroke (trimming ate
  // the space after each word). Normalization happens once at save time
  // and inside resolveGithubProjects for previews. Move/hide/reset spread
  // the previous meta untouched so they never trim another project's
  // in-progress draft. Only an exactly-empty field drops its override
  // (empty = back to the catalogue default).
  function moveGithub(slug: string, dir: 1 | -1) {
    const order = githubResolved.map((p) => p.slug);
    const index = order.indexOf(slug);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    const isDefaultOrder = order.every((item, i) => item === GITHUB_PROJECTS[i].slug);
    setGithubMeta((previous) => ({ ...previous, order: isDefaultOrder ? undefined : order }));
  }

  function toggleGithubHidden(slug: string) {
    setGithubMeta((previous) => {
      const hidden = new Set(previous.hidden ?? []);
      if (hidden.has(slug)) hidden.delete(slug);
      else hidden.add(slug);
      return { ...previous, hidden: hidden.size ? [...hidden] : undefined };
    });
  }

  function editGithub(slug: string, patch: GithubProjectEdit) {
    setGithubMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      const merged: GithubProjectEdit = { ...edits[slug], ...patch };
      const textFields = ['title', 'categoryId', 'categoryEn', 'descId', 'descEn'] as const;
      for (const key of textFields) {
        if (merged[key] === '') delete merged[key];
      }
      if (Object.keys(merged).length) edits[slug] = merged;
      else delete edits[slug];
      return { ...previous, edits: Object.keys(edits).length ? edits : undefined };
    });
  }

  function resetGithubEdit(slug: string) {
    setGithubMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      delete edits[slug];
      return { ...previous, edits: Object.keys(edits).length ? edits : undefined };
    });
  }


  /* --- Section 06 "Jelajahi Dunia" manager --- */

  // World edits are stored RAW in state, exactly as typed. Normalizing on
  // every keystroke (normalizeWorldMeta -> cleanText -> trim) ate the space
  // after each word and the Enter at the end of a line, because the fields
  // are controlled from this state: "halo " became "halo" before the next
  // word could be typed. Trimming/validation happens once at save time and
  // inside resolveWorldScenes/resolveWorldSection for previews, so raw
  // drafts here are safe. Only an exactly-empty field drops its override
  // (empty = back to the catalogue default); spaces/newlines alone are kept
  // while typing and normalized away on save.
  function moveWorld(slug: string, dir: 1 | -1) {
    const order = worldResolved.map((scene) => scene.slug);
    const index = order.indexOf(slug);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    const isDefaultOrder = order.every((item, i) => item === WORLD_SCENES[i].slug);
    setWorldMeta((previous) => ({ ...previous, order: isDefaultOrder ? undefined : order }));
  }

  function toggleWorldHidden(slug: string) {
    setWorldMeta((previous) => {
      const hidden = new Set(previous.hidden ?? []);
      if (hidden.has(slug)) hidden.delete(slug);
      else hidden.add(slug);
      return { ...previous, hidden: hidden.size ? [...hidden] : undefined };
    });
  }

  function editWorld(slug: string, patch: WorldSceneEdit) {
    setWorldMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      const merged: WorldSceneEdit = { ...edits[slug], ...patch };
      // Drop fields that are empty or identical to the catalogue default so
      // meta.json only stores real overrides.
      const base = WORLD_SCENES.find((scene) => scene.slug === slug);
      if (base) {
        const textFields = ['titleId', 'titleEn', 'bodyId', 'bodyEn', 'eyebrowId', 'eyebrowEn', 'shortId', 'shortEn'] as const;
        for (const key of textFields) {
          if (merged[key] === '') delete merged[key];
        }
        const sameTags = (a?: string[], b?: string[]) => Boolean(a && b && a.length === b.length && a.every((v, i) => v === b[i]));
        if (!merged.tagsId?.length || sameTags(merged.tagsId, base.tags.map((t) => t.id))) delete merged.tagsId;
        if (!merged.tagsEn?.length || sameTags(merged.tagsEn, base.tags.map((t) => t.en))) delete merged.tagsEn;
        if (!merged.image?.trim() || merged.image === base.img) delete merged.image;
        if (!merged.accent || merged.accent.toLowerCase() === base.accent.toLowerCase()) delete merged.accent;
      }
      if (Object.keys(merged).length) edits[slug] = merged;
      else delete edits[slug];
      return { ...previous, edits: Object.keys(edits).length ? edits : undefined };
    });
  }

  function resetWorldEdit(slug: string) {
    setWorldMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      delete edits[slug];
      return { ...previous, edits: Object.keys(edits).length ? edits : undefined };
    });
  }

  function editWorldSection(patch: WorldSectionEdit) {
    setWorldMeta((previous) => {
      const merged: WorldSectionEdit = { ...(previous.section ?? {}), ...patch };
      const textFields = ['kickerId', 'kickerEn', 'headingId', 'headingEn', 'introId', 'introEn', 'finaleId', 'finaleEn'] as const;
      for (const key of textFields) {
        if (merged[key] === '') delete merged[key];
      }
      return { ...previous, section: Object.keys(merged).length ? merged : undefined };
    });
  }

  async function uploadWorldImage(slug: string, file: File) {
    if (!IMAGE_TYPES.includes(file.type)) {
      setError(`${file.name}: format gambar belum didukung.`);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError(`${file.name}: ukuran maksimal 8 MB.`);
      return;
    }
    setError('');
    setNotice('');
    setUploadInfo([`${file.name} · ${formatBytes(file.size)}`]);
    setUploading(`world-${slug}`);
    try {
      // Reserved prefix: the file shares the photo storage folder but is
      // filtered out of the photo-project lists (admin + public).
      const renamed = new File([file], `${WORLD_IMAGE_PREFIX}${slug}-${file.name}`, { type: file.type });
      const form = new FormData();
      form.append('file', renamed);
      const res = await fetch('/api/admin/images', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { project?: Project; error?: string };
      if (!res.ok || !data.project) {
        setError(data.error ?? `Gagal mengunggah ${file.name}.`);
        return;
      }
      editWorld(slug, { image: data.project.url });
      setNotice(`Gambar scene terunggah (${formatBytes(file.size)}). Simpan semua perubahan untuk menampilkannya di website.`);
    } catch {
      setError('Koneksi gagal saat mengunggah gambar scene.');
    } finally {
      setUploading('');
    }
  }

  function openPicker(target: PickerTarget) {
    setPickerTarget(target);
    setIconQuery('');
    setIconResults(icons.slice(0, 80));
    setIconLoading(false);
  }

  function selectedForTarget(target: PickerTarget) {
    if (target.kind === 'global') return techStack;
    return projects.find((project) => project.name === target.name)?.techStack ?? [];
  }

  function togglePickerIcon(slug: string) {
    if (!pickerTarget) return;
    if (pickerTarget.kind === 'global') {
      setTechStack((previous) => previous.includes(slug) ? previous.filter((item) => item !== slug) : [...previous, slug]);
    } else {
      const project = projects.find((item) => item.name === pickerTarget.name);
      if (!project) return;
      updateProject(project.name, {
        techStack: project.techStack.includes(slug)
          ? project.techStack.filter((item) => item !== slug)
          : [...project.techStack, slug],
      });
    }
  }

  function removeGlobalIcon(slug: string) {
    setTechStack((previous) => previous.filter((item) => item !== slug));
  }

  if (state === 'loading') return <LoadingScreen />;
  if (state === 'auth') return <LoginScreen password={password} error={error} onPassword={setPassword} onSubmit={login} />;

  const tabCounts: Partial<Record<Tab, string>> = {
    sertifikat: String(certificates.length),
    tech: String(techStack.length),
    foto: String(projects.length),
    github: `${githubVisible}/${githubResolved.length}`,
    dunia: `${worldVisible}/${worldResolved.length}`,
  };

  const filteredProjects = projects.filter((p) => {
    const q = projectQuery.trim().toLowerCase();
    return !q || `${p.title} ${p.desc} ${p.name}`.toLowerCase().includes(q);
  });
  const filteredCerts = certificates.filter((c) => {
    const q = certQuery.trim().toLowerCase();
    return !q || `${c.title ?? ''} ${c.issuer ?? ''} ${c.year ?? ''} ${c.name}`.toLowerCase().includes(q);
  });
  const filteredGithub = githubResolved.filter((p) => {
    const q = githubQuery.trim().toLowerCase();
    return !q || `${p.title} ${p.category.id} ${p.category.en} ${p.slug}`.toLowerCase().includes(q);
  });

  const issues: { label: string; tab: Tab }[] = [];
  if (!storageConfigured) issues.push({ label: 'Storage GitHub belum terhubung — upload & simpan nonaktif.', tab: 'overview' });
  if (!profile.cvFileName) issues.push({ label: 'CV belum diunggah, tombol download CV belum tampil di website.', tab: 'profil' });
  const profileGaps = ([
    ['nama', profile.name], ['email', profile.email], ['telepon/WhatsApp', profile.phone],
    ['GitHub', profile.github], ['LinkedIn', profile.linkedin], ['website', profile.website],
    ['pesan availability', profile.availability],
  ] as [string, string][]).filter(([, value]) => !value.trim()).map(([label]) => label);
  if (profileGaps.length) issues.push({ label: `Profil belum lengkap: ${profileGaps.join(', ')} kosong.`, tab: 'profil' });
  const certNoVerify = certificates.filter((c) => !c.verifyUrl?.trim()).length;
  if (certNoVerify) issues.push({ label: `${certNoVerify} sertifikat belum punya link verifikasi.`, tab: 'sertifikat' });
  const certNoIssuer = certificates.filter((c) => !c.issuer?.trim() || !c.year?.trim()).length;
  if (certNoIssuer) issues.push({ label: `${certNoIssuer} sertifikat belum lengkap penerbit/tahunnya.`, tab: 'sertifikat' });
  const certNoDesc = certificates.filter((c) => !c.desc?.trim()).length;
  if (certNoDesc) issues.push({ label: `${certNoDesc} sertifikat belum punya deskripsi.`, tab: 'sertifikat' });
  const photoNoDesc = projects.filter((p) => !p.desc.trim()).length;
  if (photoNoDesc) issues.push({ label: `${photoNoDesc} project foto belum punya deskripsi.`, tab: 'foto' });
  const photoNoTitle = projects.filter((p) => !p.title.trim()).length;
  if (photoNoTitle) issues.push({ label: `${photoNoTitle} project foto belum punya judul tampil.`, tab: 'foto' });
  const photoNoTech = projects.filter((p) => !p.techStack.length).length;
  if (photoNoTech) issues.push({ label: `${photoNoTech} project foto belum punya tech stack.`, tab: 'foto' });
  if (!techStack.length) issues.push({ label: 'Core tech stack masih kosong.', tab: 'tech' });
  const githubHidden = githubResolved.length - githubVisible;
  if (githubHidden) issues.push({ label: `${githubHidden} proyek GitHub sedang disembunyikan dari website.`, tab: 'github' });
  const worldHidden = worldResolved.length - worldVisible;
  if (worldHidden) issues.push({ label: worldVisible === 0 ? 'Semua scene Jelajahi Dunia disembunyikan — section 06 tidak tampil di website.' : `${worldHidden} scene Jelajahi Dunia sedang disembunyikan dari website.`, tab: 'dunia' });

  return (
    <main className="min-h-screen bg-surface pb-24 text-on-surface">
      <div className="pointer-events-none fixed inset-0 opacity-40 [background-image:radial-gradient(circle_at_15%_10%,rgba(66,220,255,.12),transparent_28%),radial-gradient(circle_at_88%_4%,rgba(255,92,187,.13),transparent_24%)]" />
      <div className="relative mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-10">
        <header className="mb-5 flex flex-col gap-5 rounded-[1.75rem] border border-line-strong bg-surface-container/80 p-5 shadow-[0_22px_70px_rgba(0,0,0,.18)] backdrop-blur-xl sm:p-7 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2 border-ink bg-pink font-display text-xl font-black text-ink shadow-[4px_5px_0_var(--color-ink)]">H.</span>
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan">PORTFOLIO CONTROL ROOM</p>
              <h1 className="mt-1 font-display text-2xl font-black tracking-tight text-cotton sm:text-3xl">Content dashboard</h1>
              <p className="mt-1 text-xs text-on-surface-variant" aria-live="polite">
                {dirty
                  ? '● Ada perubahan belum disimpan — Ctrl+S untuk simpan'
                  : lastSavedAt
                    ? `✓ Tersimpan pukul ${lastSavedAt}`
                    : '✓ Semua perubahan tersimpan'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface px-3 py-2 font-mono text-[10px] text-on-surface-variant">
              <span className={`h-2 w-2 rounded-full ${storageConfigured ? 'bg-active shadow-[0_0_12px_var(--color-active)]' : 'bg-yellow'}`} />
              {storageConfigured ? 'GITHUB CONNECTED' : 'STORAGE SETUP REQUIRED'}
            </span>
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className={primaryBtnCls}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
            {dirty ? (
              <button type="button" onClick={discardChanges} className={ghostBtnCls}>
                Buang perubahan
              </button>
            ) : null}
            <Link href="/" className={`inline-flex min-h-11 items-center rounded-full border border-line-strong bg-cotton px-4 py-2.5 text-sm font-bold text-ink transition-transform hover:-translate-y-0.5 ${focusRing}`}>
              Lihat website ↗
            </Link>
            <button type="button" onClick={() => void logout()} className={dangerBtnCls}>
              Keluar
            </button>
          </div>
        </header>

        <div aria-live="polite">
          {error ? <Notice tone="error">{error}</Notice> : null}
          {notice ? <Notice tone="success">{notice}</Notice> : null}
          {!storageConfigured ? <Notice tone="warning">Isi IMAGE_REPO_URL dan IMAGE_REPO_PAT di environment agar upload dan penyimpanan aktif.</Notice> : null}
        </div>

        <nav aria-label="Bagian admin" className="sticky top-3 z-20 mb-6 overflow-x-auto rounded-2xl border border-line-strong bg-surface/90 p-1.5 shadow-[0_14px_40px_rgba(0,0,0,.18)] backdrop-blur-xl">
          <div role="tablist" aria-label="Tab admin" className="flex min-w-max gap-1.5">
            {TABS.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchTab(item.id)}
                  className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-black transition-colors ${active ? 'border-2 border-ink bg-yellow text-ink shadow-[3px_4px_0_var(--color-ink)]' : 'text-on-surface-variant hover:bg-surface-container hover:text-cotton'} ${focusRing}`}
                >
                  {item.label}
                  {tabCounts[item.id] ? (
                    <span className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${active ? 'bg-ink text-yellow' : 'bg-surface-container text-cyan'}`}>
                      {tabCounts[item.id]}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </nav>

        {tab === 'overview' ? (
          <section role="tabpanel" aria-label="Overview">
            <section className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard accent="bg-lime" value={`${githubVisible}/${githubResolved.length}`} label="Proyek GitHub tampil" icon="◆" />
              <StatCard accent="bg-pink" value={projects.length} label="Project foto tersimpan" icon="▣" />
              <StatCard accent="bg-cyan" value={certificates.length} label="Sertifikat tersimpan" icon="▤" />
              <StatCard accent="bg-cyan" value={techStack.length} label="Core tech stack" icon="⌘" />
              <StatCard accent="bg-lime" value={projects.reduce((total, project) => total + project.techStack.length, 0)} label="Tag di project foto" icon="✦" />
              <StatCard accent="bg-yellow" value={`${profileCompletion(profile)}%`} label="Kelengkapan profil" icon="◎" />
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className={panelCls}>
                <SectionTitle index="✓" title="Checklist kelengkapan" description="Dihitung langsung dari data yang sedang kamu edit. Klik item untuk lompat ke tab-nya." />
                {issues.length ? (
                  <ul className="space-y-2.5">
                    {issues.map((issue) => (
                      <li key={issue.label}>
                        <button type="button" onClick={() => switchTab(issue.tab)} className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-yellow/40 bg-yellow/10 px-4 py-3 text-left text-sm text-yellow hover:border-yellow ${focusRing}`}>
                          <span aria-hidden="true" className="font-black">!</span>
                          <span>{issue.label}</span>
                          <span aria-hidden="true" className="ml-auto shrink-0 font-black">→</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-xl border border-active/40 bg-active/10 px-4 py-4 text-sm font-bold text-active">Semua lengkap. Tidak ada yang kurang dari data saat ini.</p>
                )}
              </section>

              <section className={panelCls}>
                <SectionTitle index="↗" title="Tautan cepat" description="Website publik, repository, dan status penyimpanan." />
                <div className="flex flex-wrap gap-3">
                  <Link href="/" className={`inline-flex min-h-11 items-center rounded-full border-2 border-ink bg-cotton px-5 py-2.5 text-sm font-black text-ink shadow-[3px_4px_0_var(--color-ink)] ${focusRing}`}>Lihat website ↗</Link>
                  <a href="https://github.com/MHFADev/New-porto" target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center rounded-full border border-line-strong px-5 py-2.5 text-sm font-bold text-cotton hover:border-cyan hover:text-cyan ${focusRing}`}>Repo New-porto ↗</a>
                  {profile.github ? (
                    <a href={profile.github} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center rounded-full border border-line-strong px-5 py-2.5 text-sm font-bold text-cotton hover:border-cyan hover:text-cyan ${focusRing}`}>Profil GitHub ↗</a>
                  ) : null}
                </div>
                <dl className="mt-6 space-y-3 text-sm">
                  <div className="flex items-center justify-between gap-4 border-b border-line-strong pb-3">
                    <dt className="text-on-surface-variant">Storage GitHub</dt>
                    <dd className={`font-mono text-xs font-black ${storageConfigured ? 'text-active' : 'text-yellow'}`}>{storageConfigured ? 'TERHUBUNG' : 'BELUM DISETUP'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 border-b border-line-strong pb-3">
                    <dt className="text-on-surface-variant">CV</dt>
                    <dd className="font-mono text-xs font-black text-cotton">{profile.cvFileName ? 'TERSEDIA' : 'BELUM DIUNGGAH'}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <dt className="text-on-surface-variant">Status simpan</dt>
                    <dd className="font-mono text-xs font-black text-cotton">{dirty ? 'BELUM DISIMPAN' : lastSavedAt ? `TERSIMPAN ${lastSavedAt}` : 'TERSIMPAN'}</dd>
                  </div>
                </dl>
                <p className="mt-6 text-xs leading-relaxed text-on-surface-variant/70">
                  Urutan, sembunyi/tampil, dan teks 13 proyek GitHub diatur di tab <button type="button" onClick={() => switchTab('github')} className={`font-bold text-cyan underline underline-offset-2 ${focusRing}`}>Proyek GitHub</button> — tidak perlu edit kode lagi.
                </p>
              </section>
            </div>
          </section>
        ) : null}

        {tab === 'profil' ? (
          <section role="tabpanel" aria-label="Profil" className={panelCls}>
            <SectionTitle index="01" title="Data diri" description="Konten utama portfolio. Semua field disimpan ke meta.json di repository GitHub." />
            <ProfileEditor
              profile={profile}
              onChange={updateProfile}
              onCvUpload={uploadCv}
              onCvDelete={deleteCv}
              cvUploading={cvUploading}
              storageConfigured={storageConfigured}
            />
            <div className="mt-8 rounded-3xl border border-line bg-surface-container/60 p-5 sm:p-6">
              <h3 className="text-lg font-black text-cotton">Foto kartu ID (Lanyard)</h3>
              <p className="mt-1 text-sm leading-relaxed text-on-surface-variant">
                Foto ini tampil di kartu ID interaktif section Tentang yang bisa diseret dan dibalik pengunjung.
                Potret tegak paling pas. Kosongkan untuk kembali ke placeholder H.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                {profile.lanyardPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element -- admin preview of uploaded photo
                  <img src={profile.lanyardPhoto} alt="Pratinjau foto lanyard" className="h-28 w-24 rounded-2xl border-[3px] border-ink object-cover" />
                ) : (
                  <div aria-hidden="true" className="grid h-28 w-24 place-items-center rounded-2xl border-[3px] border-dashed border-line-strong text-3xl font-black text-on-surface-variant">H.</div>
                )}
                <div className="flex flex-wrap gap-3">
                  <label className={`inline-flex min-h-11 cursor-pointer items-center rounded-full bg-cyan px-5 py-2.5 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 ${focusRing} ${!storageConfigured || lanyardUploading ? 'pointer-events-none opacity-50' : ''}`}>
                    {lanyardUploading ? 'Mengunggah…' : profile.lanyardPhoto ? 'Ganti foto lanyard' : 'Upload foto lanyard'}
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" disabled={!storageConfigured || lanyardUploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void uploadLanyardPhoto(file); event.currentTarget.value = ''; }} className="sr-only" />
                  </label>
                  {profile.lanyardPhoto ? (
                    <button type="button" onClick={removeLanyardPhoto} disabled={lanyardUploading} className={`${dangerBtnCls} min-h-11`}>Hapus foto</button>
                  ) : null}
                </div>
              </div>
              <p className="mt-3 text-xs text-on-surface-variant/80">JPG, PNG, WebP, AVIF, atau GIF, maksimal 8 MB. Jangan lupa Simpan sesudah upload/ganti/hapus.</p>
            </div>
          </section>
        ) : null}

        {tab === 'sertifikat' ? (
          <section role="tabpanel" aria-label="Sertifikat" className={panelCls}>
            <SectionTitle index="02" title="Sertifikat" description="Upload bukti kompetensi, lalu lengkapi penerbit, tahun, dan link verifikasi." />
            <label className={`mb-5 flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-2xl border-2 border-dashed border-cyan/50 bg-cyan/5 p-4 transition-colors hover:border-cyan ${!storageConfigured || uploading ? 'pointer-events-none opacity-50' : ''}`}>
              <span><strong className="block text-cotton">{uploading === 'certificate' ? 'Mengunggah sertifikat…' : 'Tambah file sertifikat'}</strong><small className="text-xs text-on-surface-variant">PDF atau gambar, maksimal 10 MB.</small></span>
              <span className="inline-flex min-h-11 items-center rounded-full bg-cyan px-4 py-2 text-sm font-black text-ink">Upload</span>
              <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/avif,.pdf" disabled={!storageConfigured || Boolean(uploading)} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void uploadCertificateFile(file); event.currentTarget.value = ''; }} className="sr-only" />
            </label>
            <SearchBar label="Cari sertifikat" value={certQuery} onChange={setCertQuery} placeholder="Cari judul, penerbit, tahun…" count={filteredCerts.length} total={certificates.length} />
            {filteredCerts.length ? (
              <div className="space-y-4">{filteredCerts.map((certificate) => <CertificateEditor key={certificate.name} certificate={certificate} onChange={(update) => updateCertificate(certificate.name, update)} onDelete={() => void deleteCertificateFile(certificate)} deleting={deleting === certificate.name} />)}</div>
            ) : (
              <EmptyState>
                {certificates.length ? `Tidak ada sertifikat yang cocok dengan “${certQuery}”.` : 'Belum ada sertifikat. Upload file pertama untuk mulai membangun daftar kredensial.'}
              </EmptyState>
            )}
          </section>
        ) : null}

        {tab === 'tech' ? (
          <section role="tabpanel" aria-label="Tech stack" className={panelCls}>
            <SectionTitle index="03" title="Core tech stack" description="Ikon utama yang tampil di bagian capabilities portfolio." />
            <SelectedIcons
              slugs={techStack}
              iconMap={iconMap}
              empty="Belum ada core tech stack."
              onRemove={removeGlobalIcon}
            />
            <button onClick={() => openPicker({ kind: 'global' })} className={`mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-cyan px-5 py-2.5 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 ${focusRing}`}>
              <span className="text-lg">＋</span> Pilih ikon
            </button>
          </section>
        ) : null}

        {tab === 'foto' ? (
          <section role="tabpanel" aria-label="Project foto">
            <section className={`${panelCls} mb-6`}>
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <SectionTitle index="04" title="Tambah project foto" description="Unggah hingga 6 gambar sekaligus, maksimal 8 MB per gambar." />
                <label
                  onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => { event.preventDefault(); setDragActive(false); }}
                  onDrop={(event) => { event.preventDefault(); setDragActive(false); void uploadFiles(event.dataTransfer.files); }}
                  className={`group flex min-h-32 items-center gap-4 rounded-2xl border-2 border-dashed px-6 py-4 transition-all lg:min-w-[29rem] ${storageConfigured ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'} ${dragActive ? 'border-cyan bg-cyan/10' : 'border-line-strong bg-surface hover:border-pink'}`}
                >
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" multiple disabled={Boolean(uploading) || !storageConfigured} onChange={(event) => { if (event.target.files) void uploadFiles(event.target.files); event.currentTarget.value = ''; }} className="sr-only" />
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border-2 border-ink bg-yellow text-2xl font-black text-ink shadow-[4px_5px_0_var(--color-ink)]">{uploading ? '↻' : '↑'}</span>
                  <span className="min-w-0">
                    <span className="block font-display font-bold text-cotton">{!storageConfigured ? 'Hubungkan GitHub storage dahulu' : uploading ? `Mengunggah ${uploading}…` : 'Drop gambar atau klik di sini'}</span>
                    <span className="mt-1 block text-xs text-on-surface-variant">JPG, PNG, WebP, AVIF, GIF</span>
                    {uploadInfo.length ? (
                      <span className="mt-2 block truncate font-mono text-[11px] text-cyan">{uploadInfo.join(' · ')}</span>
                    ) : null}
                  </span>
                </label>
              </div>
            </section>

            <div className="mb-5">
              <SectionTitle index="05" title="Kelola project foto" description="Atur judul, deskripsi, tech stack, dan urutan tampil di website. Urutan tersimpan saat kamu menekan Simpan." />
              <SearchBar label="Cari project foto" value={projectQuery} onChange={setProjectQuery} placeholder="Cari judul, deskripsi, nama file…" count={filteredProjects.length} total={projects.length} />
              {projectQuery.trim() ? <p className="-mt-2 mb-4 text-xs text-on-surface-variant/70">Tombol urutan nonaktif selama pencarian aktif, supaya urutan tidak kacau.</p> : null}
            </div>
            {filteredProjects.length ? (
              <div className="space-y-5">
                {filteredProjects.map((project) => (
                  <ProjectEditor
                    key={project.name}
                    index={projects.findIndex((p) => p.name === project.name)}
                    total={projects.length}
                    project={project}
                    iconMap={iconMap}
                    onChange={(update) => updateProject(project.name, update)}
                    onPickIcons={() => openPicker({ kind: 'project', name: project.name })}
                    onDelete={() => void deleteProject(project)}
                    onMove={(dir) => moveProject(project.name, dir)}
                    moveDisabled={Boolean(projectQuery.trim())}
                    deleting={deleting === project.name}
                  />
                ))}
              </div>
            ) : (
              <EmptyState>
                {projects.length ? `Tidak ada project foto yang cocok dengan “${projectQuery}”.` : 'Belum ada project. Unggah gambar pertama dari panel di atas.'}
              </EmptyState>
            )}
          </section>
        ) : null}

        {tab === 'github' ? (
          <section role="tabpanel" aria-label="Proyek GitHub">
            <div className="mb-5">
              <SectionTitle index="06" title="Proyek GitHub" description="13 proyek dari katalog kode. Sembunyikan, urutkan, atau edit teksnya di sini — galeri melingkar dan panel detailnya di website mengikuti setelah disimpan. Field edit yang dikosongkan kembali ke teks bawaan." />
              <SearchBar label="Cari proyek GitHub" value={githubQuery} onChange={setGithubQuery} placeholder="Cari judul, kategori, slug…" count={filteredGithub.length} total={githubResolved.length} />
              <p className="-mt-2 mb-4 text-xs text-on-surface-variant/70">
                {githubVisible} dari {githubResolved.length} proyek tampil di website.
                {githubQuery.trim() ? ' Tombol urutan nonaktif selama pencarian aktif.' : ''}
              </p>
            </div>
            {filteredGithub.length ? (
              <div className="space-y-4">
                {filteredGithub.map((project) => (
                  <GithubProjectEditor
                    key={project.slug}
                    project={project}
                    edit={githubMeta.edits?.[project.slug] ?? {}}
                    index={githubResolved.findIndex((p) => p.slug === project.slug)}
                    total={githubResolved.length}
                    moveDisabled={Boolean(githubQuery.trim())}
                    onMove={(dir) => moveGithub(project.slug, dir)}
                    onToggleHidden={() => toggleGithubHidden(project.slug)}
                    onEdit={(patch) => editGithub(project.slug, patch)}
                    onReset={() => resetGithubEdit(project.slug)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState>
                Tidak ada proyek GitHub yang cocok dengan “{githubQuery}”.
              </EmptyState>
            )}
          </section>
        ) : null}

        {tab === 'dunia' ? (
          <section role="tabpanel" aria-label="Jelajahi Dunia">
            <div className="mb-5">
              <SectionTitle index="06" title="Jelajahi Dunia" description="Section 06 di website: judul, intro, dan scene perjalanan horizontalnya. Sembunyikan, urutkan, edit teks ID/EN, chip, warna aksen, atau ganti gambar tiap scene. Field yang dikosongkan kembali ke bawaan. Kalau semua scene disembunyikan, section-nya hilang dari website." />
              <p className="text-xs text-on-surface-variant/70">{worldVisible} dari {worldResolved.length} scene tampil di website.</p>
            </div>

            <section className={`${panelCls} mb-6`}>
              <h3 className="mb-1 font-display text-base font-black text-cotton">Teks section</h3>
              <p className="mb-4 text-xs text-on-surface-variant">Kosongkan field untuk kembali ke teks bawaan (placeholder). Judul dan penutup bisa multi-baris dengan Enter.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <ProfileField label="Kicker (ID)" value={worldMeta.section?.kickerId ?? ''} onChange={(kickerId) => editWorldSection({ kickerId })} placeholder={WORLD_SECTION_DEFAULTS.kicker.id} />
                <ProfileField label="Kicker (EN)" value={worldMeta.section?.kickerEn ?? ''} onChange={(kickerEn) => editWorldSection({ kickerEn })} placeholder={WORLD_SECTION_DEFAULTS.kicker.en} />
                <ProfileArea label="Judul besar (ID)" value={worldMeta.section?.headingId ?? ''} onChange={(headingId) => editWorldSection({ headingId })} rows={2} />
                <ProfileArea label="Big heading (EN)" value={worldMeta.section?.headingEn ?? ''} onChange={(headingEn) => editWorldSection({ headingEn })} rows={2} />
                <ProfileArea label="Intro (ID)" value={worldMeta.section?.introId ?? ''} onChange={(introId) => editWorldSection({ introId })} rows={3} />
                <ProfileArea label="Intro (EN)" value={worldMeta.section?.introEn ?? ''} onChange={(introEn) => editWorldSection({ introEn })} rows={3} />
                <ProfileArea label="Penutup / finale (ID)" value={worldMeta.section?.finaleId ?? ''} onChange={(finaleId) => editWorldSection({ finaleId })} rows={2} />
                <ProfileArea label="Finale (EN)" value={worldMeta.section?.finaleEn ?? ''} onChange={(finaleEn) => editWorldSection({ finaleEn })} rows={2} />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-on-surface-variant/70">Bawaan judul ID: {WORLD_SECTION_DEFAULTS.heading.id} · EN: {WORLD_SECTION_DEFAULTS.heading.en}</p>
              <p className="mt-1 text-xs leading-relaxed text-on-surface-variant/70">Bawaan intro ID: {WORLD_SECTION_DEFAULTS.intro.id}</p>
              {worldMeta.section && Object.keys(worldMeta.section).length ? (
                <button type="button" onClick={() => setWorldMeta((previous) => ({ ...previous, section: undefined }))} className={`mt-4 min-h-11 rounded-full border border-yellow/50 px-4 py-2.5 text-xs font-black text-yellow hover:bg-yellow/10 ${focusRing}`}>
                  Reset teks section ke bawaan
                </button>
              ) : null}
            </section>

            <div className="space-y-4">
              {worldResolved.map((scene, index) => (
                <WorldSceneEditor
                  key={scene.slug}
                  scene={scene}
                  edit={worldMeta.edits?.[scene.slug] ?? {}}
                  index={index}
                  total={worldResolved.length}
                  uploading={uploading === `world-${scene.slug}`}
                  storageConfigured={storageConfigured}
                  onMove={(dir) => moveWorld(scene.slug, dir)}
                  onToggleHidden={() => toggleWorldHidden(scene.slug)}
                  onEdit={(patch) => editWorld(scene.slug, patch)}
                  onReset={() => resetWorldEdit(scene.slug)}
                  onUploadImage={(file) => void uploadWorldImage(scene.slug, file)}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      <div className={`fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface/90 p-3 backdrop-blur-xl transition-transform ${dirty ? 'translate-y-0' : 'translate-y-full'}`} aria-hidden={!dirty}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-1 sm:px-5">
          <p className="hidden text-sm text-on-surface-variant sm:block"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-yellow" />Ada perubahan yang belum disimpan.</p>
          <button type="button" onClick={discardChanges} tabIndex={dirty ? 0 : -1} className={ghostBtnCls}>
            Buang
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} tabIndex={dirty ? 0 : -1} className={`${primaryBtnCls} ml-auto flex-1 px-7 py-3 sm:flex-none`}>
            {saving ? 'Menyimpan…' : 'Simpan semua perubahan'}
          </button>
        </div>
      </div>

      {pickerTarget ? (
        <IconPicker
          title={pickerTarget.kind === 'global' ? 'Pilih core tech stack' : `Tech stack · ${projects.find((project) => project.name === pickerTarget.name)?.title || 'Project'}`}
          query={iconQuery}
          icons={iconResults}
          selected={selectedForTarget(pickerTarget)}
          loading={iconLoading}
          onQuery={(value) => { setIconQuery(value); setIconLoading(true); }}
          onToggle={togglePickerIcon}
          onClose={() => setPickerTarget(null)}
        />
      ) : null}
    </main>
  );
}

/** One section 06 scene: thumbnail, visibility/order, and the full edit
 *  form (texts ID/EN, chips, accent, replacement image). Controlled via
 *  props like the editors in editors.tsx; kept here so this feature stays
 *  within its upload file budget. */
function WorldSceneEditor({ scene, edit, index, total, uploading, storageConfigured, onMove, onToggleHidden, onEdit, onReset, onUploadImage }: {
  scene: ResolvedWorldScene;
  edit: WorldSceneEdit;
  index: number;
  total: number;
  uploading: boolean;
  storageConfigured: boolean;
  onMove: (dir: 1 | -1) => void;
  onToggleHidden: () => void;
  onEdit: (patch: WorldSceneEdit) => void;
  onReset: () => void;
  onUploadImage: (file: File) => void;
}) {
  const [open, setOpen] = useState(false);
  // Chip inputs keep their raw text locally so typing commas/spaces is not
  // fought by the parsed array; empty text = back to the default chips.
  const [tagsIdText, setTagsIdText] = useState(() => edit.tagsId?.join(', ') ?? '');
  const [tagsEnText, setTagsEnText] = useState(() => edit.tagsEn?.join(', ') ?? '');
  const base = WORLD_SCENES.find((item) => item.slug === scene.slug);
  const moveBtn = `grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton transition-colors hover:border-cyan disabled:opacity-35 ${focusRing}`;
  const parseTags = (text: string) => text.split(',').map((item) => item.trim()).filter(Boolean).slice(0, 8);
  return (
    <article className={`overflow-hidden rounded-[1.5rem] border border-line-strong bg-surface-container/75 ${scene.hidden ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- catalogue / uploaded scene image */}
        <img src={scene.img} alt={`Gambar scene ${scene.title.id}`} className="h-16 w-24 shrink-0 rounded-xl border-2 object-cover" style={{ borderColor: scene.accent }} loading="lazy" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] font-bold tracking-[.18em]" style={{ color: scene.accent }}>
            {String(index + 1).padStart(2, '0')} · {scene.short.id}
            {scene.hidden ? <span className="ml-2 rounded bg-pink px-1.5 py-0.5 text-ink">TERSEMBUNYI</span> : null}
            {scene.edited ? <span className="ml-2 rounded bg-yellow px-1.5 py-0.5 text-ink">DIEDIT</span> : null}
          </p>
          <h3 className="mt-1 truncate font-display text-lg font-black text-cotton">{scene.title.id}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-on-surface-variant">{scene.body.id}</p>
          <p className="mt-2 flex flex-wrap gap-1.5">
            {scene.tags.map((tag, i) => (
              <span key={`${tag.id}-${i}`} className="rounded-full border border-line-strong px-2.5 py-1 text-[11px] font-bold text-on-surface-variant">{tag.id}</span>
            ))}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Naikkan urutan scene ${scene.short.id}`} className={moveBtn}>↑</button>
          <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label={`Turunkan urutan scene ${scene.short.id}`} className={moveBtn}>↓</button>
          <button type="button" onClick={onToggleHidden} aria-pressed={scene.hidden} className={`min-h-11 rounded-full border px-4 py-2.5 text-xs font-black ${scene.hidden ? 'border-lime/60 text-lime hover:bg-lime/10' : 'border-pink/50 text-pink hover:bg-pink/10'} ${focusRing}`}>
            {scene.hidden ? 'Tampilkan' : 'Sembunyikan'}
          </button>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`min-h-11 rounded-full border border-line-strong bg-surface px-4 py-2.5 text-xs font-black text-cotton hover:border-cyan ${focusRing}`}>
            {open ? 'Tutup edit' : 'Edit scene'}
          </button>
        </div>
      </div>
      {open && base ? (
        <div className="border-t border-line-strong bg-surface/55 p-4 sm:p-5">
          <p className="mb-4 text-xs text-on-surface-variant">Kosongkan field untuk kembali ke bawaan katalog (placeholder abu-abu).</p>
          <div className="mb-5 flex flex-wrap items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- scene image preview */}
            <img src={scene.img} alt={`Preview gambar scene ${scene.title.id}`} className="h-24 w-36 rounded-xl border-2 border-ink object-cover" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-cotton">{edit.image ? 'Gambar hasil upload' : 'Gambar bawaan'}</p>
              <p className="mt-1 max-w-md truncate font-mono text-[11px] text-on-surface-variant/70">{scene.img}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <label className={`inline-flex min-h-11 cursor-pointer items-center rounded-full bg-cyan px-4 py-2.5 text-xs font-black text-ink ${!storageConfigured || uploading ? 'pointer-events-none opacity-50' : ''}`}>
                  {uploading ? 'Mengunggah…' : 'Ganti gambar'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/gif" disabled={!storageConfigured || uploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onUploadImage(file); event.currentTarget.value = ''; }} className="sr-only" />
                </label>
                {edit.image ? (
                  <button type="button" onClick={() => onEdit({ image: '' })} className={`min-h-11 rounded-full border border-yellow/50 px-4 py-2.5 text-xs font-black text-yellow hover:bg-yellow/10 ${focusRing}`}>
                    Kembali ke gambar bawaan
                  </button>
                ) : null}
              </div>
              <p className="mt-2 text-xs text-on-surface-variant/70">JPG, PNG, WebP, AVIF, GIF, maksimal 8 MB. File lama tidak dihapus dari storage.</p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <ProfileField label="Judul scene (ID)" value={edit.titleId ?? ''} onChange={(titleId) => onEdit({ titleId })} placeholder={base.title.id} />
            <ProfileField label="Scene title (EN)" value={edit.titleEn ?? ''} onChange={(titleEn) => onEdit({ titleEn })} placeholder={base.title.en} />
            <ProfileArea label="Deskripsi (ID)" value={edit.bodyId ?? ''} onChange={(bodyId) => onEdit({ bodyId })} rows={3} />
            <ProfileArea label="Description (EN)" value={edit.bodyEn ?? ''} onChange={(bodyEn) => onEdit({ bodyEn })} rows={3} />
            <ProfileField label="Eyebrow (ID)" value={edit.eyebrowId ?? ''} onChange={(eyebrowId) => onEdit({ eyebrowId })} placeholder={base.eyebrow.id} />
            <ProfileField label="Eyebrow (EN)" value={edit.eyebrowEn ?? ''} onChange={(eyebrowEn) => onEdit({ eyebrowEn })} placeholder={base.eyebrow.en} />
            <ProfileField label="Label langkah (ID)" value={edit.shortId ?? ''} onChange={(shortId) => onEdit({ shortId })} placeholder={base.short.id} />
            <ProfileField label="Step label (EN)" value={edit.shortEn ?? ''} onChange={(shortEn) => onEdit({ shortEn })} placeholder={base.short.en} />
            <ProfileField label="Chip (ID) — pisahkan dengan koma" value={tagsIdText} onChange={(text) => { setTagsIdText(text); onEdit({ tagsId: parseTags(text) }); }} placeholder={base.tags.map((t) => t.id).join(', ')} />
            <ProfileField label="Chips (EN) — comma separated" value={tagsEnText} onChange={(text) => { setTagsEnText(text); onEdit({ tagsEn: parseTags(text) }); }} placeholder={base.tags.map((t) => t.en).join(', ')} />
            <label className="block">
              <span className="mb-2 block text-xs font-bold text-on-surface-variant">Warna aksen scene</span>
              <span className="flex min-h-11 items-center gap-3 rounded-xl border border-line-strong bg-surface-container px-4 py-2">
                <input type="color" value={scene.accent} onChange={(event) => onEdit({ accent: event.target.value })} aria-label={`Warna aksen scene ${scene.short.id}`} className="h-8 w-12 shrink-0 cursor-pointer rounded border border-line-strong bg-transparent" />
                <span className="font-mono text-xs text-cotton">{scene.accent}</span>
                {edit.accent ? (
                  <button type="button" onClick={() => onEdit({ accent: '' })} className={`ml-auto min-h-11 rounded-full border border-yellow/50 px-3 py-2 text-xs font-black text-yellow hover:bg-yellow/10 ${focusRing}`}>Reset warna</button>
                ) : null}
              </span>
            </label>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-on-surface-variant/70">Bawaan ID: {base.body.id}</p>
          <p className="mt-1 text-xs leading-relaxed text-on-surface-variant/70">Bawaan EN: {base.body.en}</p>
          {scene.edited ? (
            <button type="button" onClick={() => { setTagsIdText(''); setTagsEnText(''); onReset(); }} className={`mt-4 min-h-11 rounded-full border border-yellow/50 px-4 py-2.5 text-xs font-black text-yellow hover:bg-yellow/10 ${focusRing}`}>
              Reset scene ke bawaan
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
