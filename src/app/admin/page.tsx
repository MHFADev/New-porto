'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PROFILE } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import {
  GITHUB_PROJECTS,
  normalizeGithubProjectsMeta,
  resolveGithubProjects,
} from '@/lib/github-projects';
import type {
  GithubProjectEdit,
  GithubProjectsMeta,
  ResolvedGithubProject,
} from '@/lib/github-projects';

type Project = { name: string; url: string; title: string; desc: string; techStack: string[] };
type Certificate = { name: string; url: string; title?: string; issuer?: string; year?: string; desc?: string; verifyUrl?: string };
type Icon = { slug: string; label: string; url: string; hex: string; category: 'IT Support' | 'Technology' };
type State = 'loading' | 'auth' | 'ready';
type PickerTarget = { kind: 'global' } | { kind: 'project'; name: string };
type Tab = 'overview' | 'profil' | 'sertifikat' | 'tech' | 'foto' | 'github';

const TABS: { id: Tab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'profil', label: 'Profil' },
  { id: 'sertifikat', label: 'Sertifikat' },
  { id: 'tech', label: 'Tech Stack' },
  { id: 'foto', label: 'Project Foto' },
  { id: 'github', label: 'Proyek GitHub' },
];

type SnapshotData = {
  projects: Project[];
  certificates: Certificate[];
  techStack: string[];
  profile: Profile;
  githubMeta: GithubProjectsMeta;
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
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan';

export default function AdminPage() {
  const [state, setState] = useState<State>('loading');
  const [tab, setTab] = useState<Tab>('overview');
  const [projects, setProjects] = useState<Project[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [icons, setIcons] = useState<Icon[]>([]);
  const [techStack, setTechStack] = useState<string[]>([]);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [githubMeta, setGithubMeta] = useState<GithubProjectsMeta>({});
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

  const currentData: SnapshotData = { projects, certificates, techStack, profile, githubMeta };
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
    };
    const loaded: SnapshotData = {
      projects: (data.projects ?? []).map((p) => ({ ...p, title: p.title ?? '', desc: p.desc ?? '', techStack: p.techStack ?? [] })),
      certificates: (data.certificates ?? []).map((c) => ({
        ...c, title: c.title ?? '', issuer: c.issuer ?? '', year: c.year ?? '', desc: c.desc ?? '', verifyUrl: c.verifyUrl ?? '',
      })),
      techStack: data.techStack ?? [],
      profile: data.profile,
      githubMeta: normalizeGithubProjectsMeta(data.githubProjects),
    };
    setProjects(loaded.projects);
    setCertificates(loaded.certificates);
    setIcons(data.icons);
    setIconResults(data.icons);
    setTechStack(loaded.techStack);
    setProfile(loaded.profile);
    setGithubMeta(loaded.githubMeta);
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
    if (profile.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())) {
      return { message: `Email profil tidak valid: “${profile.email}”. Perbaiki di tab Profil sebelum menyimpan.`, tab: 'profil' };
    }
    const urlFields: [string, string][] = [
      ['Website', profile.website],
      ['GitHub', profile.github],
      ['LinkedIn', profile.linkedin],
    ];
    for (const [label, value] of urlFields) {
      if (value.trim() && !/^https?:\/\/\S+$/.test(value.trim())) {
        return { message: `URL ${label} harus diawali http:// atau https:// — sekarang: “${value}”.`, tab: 'profil' };
      }
    }
    for (const link of profile.extraLinks) {
      if (link.url.trim() && !/^(https?:\/\/|mailto:|tel:)\S+$/.test(link.url.trim())) {
        return { message: `URL tautan tambahan “${link.label || link.url}” tidak valid. Pakai https://, mailto:, atau tel:.`, tab: 'profil' };
      }
      if (link.url.trim() && !link.label.trim()) {
        return { message: 'Ada tautan tambahan yang URL-nya terisi tapi label tombolnya kosong. Isi labelnya di tab Profil.', tab: 'profil' };
      }
    }
    for (const cert of certificates) {
      if (cert.verifyUrl?.trim() && !/^https?:\/\/\S+$/.test(cert.verifyUrl.trim())) {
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
    const payload: SnapshotData = { projects, certificates, techStack, profile, githubMeta };
    try {
      const res = await fetch('/api/admin/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projects, certificates, techStack, profile,
          githubProjects: normalizeGithubProjectsMeta(githubMeta),
          projectOrder: projects.map((p) => p.name),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Gagal menyimpan perubahan.');
        return;
      }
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
    setError('');
    setNotice('Perubahan dibuang. Data kembali ke versi terakhir tersimpan.');
  }

  async function uploadFiles(input: FileList | File[]) {
    const files = Array.from(input).slice(0, 6);
    if (!files.length) return;
    setError('');
    setNotice('');
    setUploadInfo(files.map((f) => `${f.name} · ${formatBytes(f.size)}`));

    const added: Project[] = [];
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(file.type)) {
        setError(`${file.name}: format gambar belum didukung.`);
        continue;
      }
      if (file.size > 8 * 1024 * 1024) {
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
    if (!file.size || file.size > 10 * 1024 * 1024) {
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

  async function uploadCertificateFile(file: File) {
    if (!storageConfigured) return;
    if (file.size > 10 * 1024 * 1024) { setError('Ukuran sertifikat maksimal 10 MB.'); return; }
    setUploading('certificate'); setError(''); setNotice('');
    setUploadInfo([`${file.name} · ${formatBytes(file.size)}`]);
    try {
      const form = new FormData(); form.append('file', file);
      const res = await fetch('/api/admin/certificates', { method: 'POST', body: form });
      const data = (await res.json().catch(() => ({}))) as { fileName?: string; url?: string; error?: string };
      if (!res.ok || !data.fileName || !data.url) { setError(data.error ?? 'Gagal mengunggah sertifikat.'); return; }
      setCertificates((previous) => [{ name: data.fileName!, url: data.url!, title: '', issuer: '', year: '', desc: '', verifyUrl: '' }, ...previous]);
      setNotice(`Sertifikat “${file.name}” (${formatBytes(file.size)}) terunggah. Lengkapi metadata lalu simpan perubahan.`);
    } catch { setError('Koneksi gagal saat mengunggah sertifikat.'); }
    finally { setUploading(''); }
  }

  async function deleteCertificateFile(certificate: Certificate) {
    if (!window.confirm(`Hapus sertifikat “${certificate.title || certificate.name}” secara permanen?`)) return;
    setDeleting(certificate.name); setError(''); setNotice('');
    try {
      const res = await fetch(`/api/admin/certificates?name=${encodeURIComponent(certificate.name)}`, { method: 'DELETE' });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) { setError(data.error ?? 'Gagal menghapus sertifikat.'); return; }
      setCertificates((previous) => previous.filter((item) => item.name !== certificate.name));
      setNotice('Sertifikat terhapus. Simpan untuk menghapus metadata.');
    } catch { setError('Koneksi gagal saat menghapus sertifikat.'); }
    finally { setDeleting(''); }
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

  function moveGithub(slug: string, dir: 1 | -1) {
    const order = githubResolved.map((p) => p.slug);
    const index = order.indexOf(slug);
    const target = index + dir;
    if (index < 0 || target < 0 || target >= order.length) return;
    [order[index], order[target]] = [order[target], order[index]];
    setGithubMeta((previous) => normalizeGithubProjectsMeta({ ...previous, order }));
  }

  function toggleGithubHidden(slug: string) {
    setGithubMeta((previous) => {
      const hidden = new Set(previous.hidden ?? []);
      if (hidden.has(slug)) hidden.delete(slug);
      else hidden.add(slug);
      return normalizeGithubProjectsMeta({ ...previous, hidden: [...hidden] });
    });
  }

  function editGithub(slug: string, patch: GithubProjectEdit) {
    setGithubMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      const merged: GithubProjectEdit = { ...edits[slug], ...patch };
      // Drop fields that are empty or identical to the catalogue default so
      // meta.json only stores real overrides.
      const base = GITHUB_PROJECTS.find((p) => p.slug === slug);
      if (base) {
        if (!merged.title?.trim() || merged.title.trim() === base.title) delete merged.title;
        if (!merged.categoryId?.trim() || merged.categoryId.trim() === base.category.id) delete merged.categoryId;
        if (!merged.categoryEn?.trim() || merged.categoryEn.trim() === base.category.en) delete merged.categoryEn;
        if (!merged.descId?.trim() || merged.descId.trim() === base.desc.id) delete merged.descId;
        if (!merged.descEn?.trim() || merged.descEn.trim() === base.desc.en) delete merged.descEn;
      }
      if (Object.keys(merged).length) edits[slug] = merged;
      else delete edits[slug];
      return normalizeGithubProjectsMeta({ ...previous, edits });
    });
  }

  function resetGithubEdit(slug: string) {
    setGithubMeta((previous) => {
      const edits = { ...(previous.edits ?? {}) };
      delete edits[slug];
      return normalizeGithubProjectsMeta({ ...previous, edits });
    });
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
            <button type="button" onClick={() => void save()} disabled={!dirty || saving} className={`min-h-11 rounded-full bg-pink px-5 py-2.5 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none ${focusRing}`}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
            {dirty ? (
              <button type="button" onClick={discardChanges} className={`min-h-11 rounded-full border border-line-strong bg-surface px-4 py-2.5 text-sm font-bold text-on-surface-variant hover:border-pink hover:text-pink ${focusRing}`}>
                Buang perubahan
              </button>
            ) : null}
            <Link href="/" className={`inline-flex min-h-11 items-center rounded-full border border-line-strong bg-cotton px-4 py-2.5 text-sm font-bold text-ink transition-transform hover:-translate-y-0.5 ${focusRing}`}>
              Lihat website ↗
            </Link>
            <button type="button" onClick={() => void logout()} className={`min-h-11 rounded-full border border-pink/50 px-4 py-2.5 text-sm font-bold text-pink hover:bg-pink/10 ${focusRing}`}>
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
            <section className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <StatCard accent="bg-lime" value={`${githubVisible}/${githubResolved.length}`} label="Proyek GitHub tampil" icon="◆" />
              <StatCard accent="bg-pink" value={projects.length} label="Project foto tersimpan" icon="▣" />
              <StatCard accent="bg-cyan" value={certificates.length} label="Sertifikat tersimpan" icon="▤" />
              <StatCard accent="bg-cyan" value={techStack.length} label="Core tech stack" icon="⌘" />
              <StatCard accent="bg-lime" value={projects.reduce((total, project) => total + project.techStack.length, 0)} label="Tag di project foto" icon="✦" />
              <StatCard accent="bg-yellow" value={`${profileCompletion(profile)}%`} label="Kelengkapan profil" icon="◎" />
            </section>

            <div className="grid gap-6 lg:grid-cols-2">
              <section className="rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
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

              <section className="rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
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
          <section role="tabpanel" aria-label="Profil" className="rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
            <SectionTitle index="01" title="Data diri" description="Konten utama portfolio. Semua field disimpan ke meta.json di repository GitHub." />
            <ProfileEditor
              profile={profile}
              onChange={updateProfile}
              onCvUpload={uploadCv}
              onCvDelete={deleteCv}
              cvUploading={cvUploading}
              storageConfigured={storageConfigured}
            />
          </section>
        ) : null}

        {tab === 'sertifikat' ? (
          <section role="tabpanel" aria-label="Sertifikat" className="rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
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
              <p className="rounded-2xl border border-dashed border-line-strong px-5 py-8 text-center text-sm text-on-surface-variant">
                {certificates.length ? `Tidak ada sertifikat yang cocok dengan “${certQuery}”.` : 'Belum ada sertifikat. Upload file pertama untuk mulai membangun daftar kredensial.'}
              </p>
            )}
          </section>
        ) : null}

        {tab === 'tech' ? (
          <section role="tabpanel" aria-label="Tech stack" className="rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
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
            <section className="mb-6 rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7">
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
              <div className="rounded-[1.75rem] border-2 border-dashed border-line-strong px-8 py-16 text-center text-on-surface-variant">
                {projects.length ? `Tidak ada project foto yang cocok dengan “${projectQuery}”.` : 'Belum ada project. Unggah gambar pertama dari panel di atas.'}
              </div>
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
              <div className="rounded-[1.75rem] border-2 border-dashed border-line-strong px-8 py-16 text-center text-on-surface-variant">
                Tidak ada proyek GitHub yang cocok dengan “{githubQuery}”.
              </div>
            )}
          </section>
        ) : null}
      </div>

      <div className={`fixed inset-x-0 bottom-0 z-30 border-t border-line-strong bg-surface/90 p-3 backdrop-blur-xl transition-transform ${dirty ? 'translate-y-0' : 'translate-y-full'}`} aria-hidden={!dirty}>
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-1 sm:px-5">
          <p className="hidden text-sm text-on-surface-variant sm:block"><span className="mr-2 inline-block h-2 w-2 rounded-full bg-yellow" />Ada perubahan yang belum disimpan.</p>
          <button type="button" onClick={discardChanges} tabIndex={dirty ? 0 : -1} className={`min-h-11 rounded-full border border-line-strong px-4 py-2.5 text-sm font-bold text-on-surface-variant hover:border-pink hover:text-pink ${focusRing}`}>
            Buang
          </button>
          <button type="button" onClick={() => void save()} disabled={saving} tabIndex={dirty ? 0 : -1} className={`ml-auto min-h-11 flex-1 rounded-full bg-pink px-7 py-3 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] disabled:opacity-60 sm:flex-none ${focusRing}`}>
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

function SearchBar({ label, value, onChange, placeholder, count, total }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; count: number; total: number }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="relative min-w-0 flex-1 sm:max-w-md">
        <span className="sr-only">{label}</span>
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant" aria-hidden="true">⌕</span>
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className="min-h-11 w-full rounded-xl border border-line-strong bg-surface-container py-3 pl-11 pr-4 text-sm text-cotton placeholder:text-on-surface-variant/45 focus:border-cyan focus:outline-none"
        />
      </label>
      <span className="rounded-full border border-line-strong px-3 py-1.5 font-mono text-[10px] text-on-surface-variant">
        {count} / {total} ITEM
      </span>
      {value ? (
        <button type="button" onClick={() => onChange('')} className={`min-h-11 rounded-full border border-line-strong px-4 py-2 text-xs font-bold text-cotton hover:border-pink hover:text-pink ${focusRing}`}>
          Bersihkan pencarian
        </button>
      ) : null}
    </div>
  );
}

function GithubProjectEditor({ project, edit, index, total, moveDisabled, onMove, onToggleHidden, onEdit, onReset }: {
  project: ResolvedGithubProject;
  edit: GithubProjectEdit;
  index: number;
  total: number;
  moveDisabled: boolean;
  onMove: (dir: 1 | -1) => void;
  onToggleHidden: () => void;
  onEdit: (patch: GithubProjectEdit) => void;
  onReset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const base = GITHUB_PROJECTS.find((p) => p.slug === project.slug);
  return (
    <article className={`overflow-hidden rounded-[1.5rem] border border-line-strong bg-surface-container/75 ${project.hidden ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
        {/* eslint-disable-next-line @next/next/no-img-element -- local catalogue preview */}
        <img src={`/projects/${project.slug}.webp`} alt={`Preview ${project.title}`} className="h-16 w-24 shrink-0 rounded-xl border-2 border-ink object-cover" loading="lazy" />
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[10px] font-bold tracking-[.18em] text-cyan">
            {String(index + 1).padStart(2, '0')} · {project.category.id}
            {project.hidden ? <span className="ml-2 rounded bg-pink px-1.5 py-0.5 text-ink">TERSEMBUNYI</span> : null}
            {project.edited ? <span className="ml-2 rounded bg-yellow px-1.5 py-0.5 text-ink">DIEDIT</span> : null}
          </p>
          <h3 className="mt-1 truncate font-display text-lg font-black text-cotton">{project.title}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-on-surface-variant">{project.desc.id}</p>
          <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
            <a href={project.github} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center text-cyan hover:underline sm:min-h-0 ${focusRing}`}>GitHub ↗</a>
            {project.live ? <a href={project.live} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center text-lime hover:underline sm:min-h-0 ${focusRing}`}>Live ↗</a> : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button type="button" onClick={() => onMove(-1)} disabled={moveDisabled || index === 0} aria-label={`Naikkan urutan ${project.title}`} className={`grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton hover:border-cyan disabled:opacity-35 ${focusRing}`}>↑</button>
          <button type="button" onClick={() => onMove(1)} disabled={moveDisabled || index === total - 1} aria-label={`Turunkan urutan ${project.title}`} className={`grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton hover:border-cyan disabled:opacity-35 ${focusRing}`}>↓</button>
          <button type="button" onClick={onToggleHidden} aria-pressed={project.hidden} className={`min-h-11 rounded-full border px-4 py-2.5 text-xs font-black ${project.hidden ? 'border-lime/60 text-lime hover:bg-lime/10' : 'border-pink/50 text-pink hover:bg-pink/10'} ${focusRing}`}>
            {project.hidden ? 'Tampilkan' : 'Sembunyikan'}
          </button>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className={`min-h-11 rounded-full border border-line-strong bg-surface px-4 py-2.5 text-xs font-black text-cotton hover:border-cyan ${focusRing}`}>
            {open ? 'Tutup edit' : 'Edit teks'}
          </button>
        </div>
      </div>
      {open && base ? (
        <div className="border-t border-line-strong bg-surface/55 p-4 sm:p-5">
          <p className="mb-4 text-xs text-on-surface-variant">Kosongkan field untuk kembali ke teks bawaan katalog (placeholder abu-abu).</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <ProfileField label="Judul tampil" value={edit.title ?? ''} onChange={(title) => onEdit({ title })} placeholder={base.title} />
            <div className="grid grid-cols-2 gap-3">
              <ProfileField label="Kategori (ID)" value={edit.categoryId ?? ''} onChange={(categoryId) => onEdit({ categoryId })} placeholder={base.category.id} />
              <ProfileField label="Category (EN)" value={edit.categoryEn ?? ''} onChange={(categoryEn) => onEdit({ categoryEn })} placeholder={base.category.en} />
            </div>
            <ProfileArea label="Deskripsi (ID)" value={edit.descId ?? ''} onChange={(descId) => onEdit({ descId })} rows={3} />
            <ProfileArea label="Description (EN)" value={edit.descEn ?? ''} onChange={(descEn) => onEdit({ descEn })} rows={3} />
          </div>
          <p className="mt-3 text-xs leading-relaxed text-on-surface-variant/70">Bawaan ID: {base.desc.id}</p>
          <p className="mt-1 text-xs leading-relaxed text-on-surface-variant/70">Bawaan EN: {base.desc.en}</p>
          {project.edited ? (
            <button type="button" onClick={onReset} className={`mt-4 min-h-11 rounded-full border border-yellow/50 px-4 py-2.5 text-xs font-black text-yellow hover:bg-yellow/10 ${focusRing}`}>
              Reset teks ke bawaan
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function CertificateEditor({ certificate, onChange, onDelete, deleting }: { certificate: Certificate; onChange: (update: Partial<Certificate>) => void; onDelete: () => void; deleting: boolean }) {
  const isPdf = certificate.name.toLowerCase().endsWith('.pdf');
  return (
    <article className="grid gap-5 rounded-2xl border border-line-strong bg-surface/55 p-4 sm:grid-cols-[10rem_1fr] sm:p-5">
      <div className="overflow-hidden rounded-xl border border-line-strong bg-surface-container">
        {isPdf ? <div className="grid h-32 place-items-center font-mono text-xs font-black text-pink">PDF / CREDENTIAL</div> : <img src={certificate.url} alt="Preview sertifikat" className="h-32 w-full object-cover" />}
        <a href={certificate.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center border-t border-line-strong px-3 py-2 text-center text-xs font-bold text-cyan hover:underline">Buka file</a>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ProfileField label="Judul sertifikat" value={certificate.title ?? ''} onChange={(title) => onChange({ title })} placeholder="Contoh: Google IT Support" />
        <ProfileField label="Penerbit" value={certificate.issuer ?? ''} onChange={(issuer) => onChange({ issuer })} placeholder="Google / Cisco / Dicoding" />
        <ProfileField label="Tahun" value={certificate.year ?? ''} onChange={(year) => onChange({ year })} placeholder="2026" />
        <ProfileField label="Link verifikasi (opsional)" value={certificate.verifyUrl ?? ''} onChange={(verifyUrl) => onChange({ verifyUrl })} type="url" placeholder="https://…" />
        <div className="sm:col-span-2"><ProfileArea label="Deskripsi singkat" value={certificate.desc ?? ''} onChange={(desc) => onChange({ desc })} rows={2} /></div>
        <div className="flex items-center justify-between gap-3 border-t border-line-strong pt-3 sm:col-span-2"><span className="truncate font-mono text-[10px] text-on-surface-variant/60">{certificate.name}</span><button type="button" onClick={onDelete} disabled={deleting} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-pink/50 px-4 py-2 text-xs font-bold text-pink hover:bg-pink/10 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">{deleting ? 'Menghapus…' : 'Hapus file'}</button></div>
      </div>
    </article>
  );
}

function ProfileEditor({ profile, onChange, onCvUpload, onCvDelete, cvUploading, storageConfigured }: { profile: Profile; onChange: (update: Partial<Profile>) => void; onCvUpload: (file: File) => void; onCvDelete: () => void; cvUploading: boolean; storageConfigured: boolean }) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <fieldset className="rounded-2xl border border-line-strong bg-surface/55 p-4 sm:p-5">
        <legend className="px-2 font-mono text-[10px] font-black tracking-[.18em] text-cyan">IDENTITAS &amp; POSISI</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <ProfileField label="Nama lengkap" value={profile.name} onChange={(name) => onChange({ name })} />
          <ProfileField label="Nama pendek" value={profile.shortName} onChange={(shortName) => onChange({ shortName })} />
          <ProfileField label="Posisi utama" value={profile.primaryRole} onChange={(primaryRole) => onChange({ primaryRole })} />
          <ProfileField label="Status" value={profile.status} onChange={(status) => onChange({ status })} placeholder="Open to work" />
          <ProfileField label="Lokasi lengkap" value={profile.location} onChange={(location) => onChange({ location })} />
          <ProfileField label="Lokasi pendek" value={profile.locationShort} onChange={(locationShort) => onChange({ locationShort })} placeholder="Kendari, ID" />
          <div className="sm:col-span-2">
            <ProfileField label="Fokus pekerjaan" value={profile.focus} onChange={(focus) => onChange({ focus })} placeholder="Infrastructure · Cloud · Web" />
          </div>
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-line-strong bg-surface/55 p-4 sm:p-5">
        <legend className="px-2 font-mono text-[10px] font-black tracking-[.18em] text-pink">HERO &amp; PROFIL</legend>
        <div className="space-y-4">
          <ProfileField label="Role berputar — pisahkan dengan koma" value={profile.roles.join(', ')} onChange={(roles) => onChange({ roles: roles.split(',').map((role) => role.trim()).filter(Boolean).slice(0, 8) })} />
          <ProfileArea label="Intro hero" value={profile.heroIntro} onChange={(heroIntro) => onChange({ heroIntro })} rows={3} />
          <ProfileArea label="Tentang saya — paragraf pertama" value={profile.about} onChange={(about) => onChange({ about })} rows={3} />
          <ProfileArea label="Tentang saya — paragraf kedua" value={profile.aboutSecondary} onChange={(aboutSecondary) => onChange({ aboutSecondary })} rows={3} />
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-line-strong bg-surface/55 p-4 sm:p-5 xl:col-span-2">
        <legend className="px-2 font-mono text-[10px] font-black tracking-[.18em] text-lime">KONTAK &amp; LINK</legend>
        <p className="mb-4 text-xs text-on-surface-variant">Tombol Email, Telepon, GitHub, dan LinkedIn mengikuti nilai di bawah. Tambahkan tombol lain di bagian tautan tambahan.</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <ProfileField label="Email" value={profile.email} onChange={(email) => onChange({ email })} type="email" />
          <ProfileField label="Nomor telepon / WhatsApp" value={profile.phone} onChange={(phone) => onChange({ phone })} placeholder="+62…" />
          <ProfileField label="Website" value={profile.website} onChange={(website) => onChange({ website })} type="url" />
          <ProfileField label="GitHub" value={profile.github} onChange={(github) => onChange({ github })} type="url" />
          <ProfileField label="LinkedIn" value={profile.linkedin} onChange={(linkedin) => onChange({ linkedin })} type="url" />
          <div className="sm:col-span-2 lg:col-span-1">
            <ProfileArea label="Pesan availability" value={profile.availability} onChange={(availability) => onChange({ availability })} rows={3} />
          </div>
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-line-strong bg-surface/55 p-4 sm:p-5 xl:col-span-2">
        <legend className="px-2 font-mono text-[10px] font-black tracking-[.18em] text-cyan">TOMBOL TAUTAN TAMBAHAN</legend>
        <div className="space-y-3">
          {profile.extraLinks.map((link, index) => (
            <div key={index} className="grid gap-3 rounded-xl border border-line-strong bg-surface-container/70 p-3 sm:grid-cols-[1fr_2fr_auto]">
              <ProfileField label="Label tombol" value={link.label} onChange={(label) => onChange({ extraLinks: profile.extraLinks.map((item, i) => i === index ? { ...item, label } : item) })} placeholder="GitLab, X, WhatsApp…" />
              <ProfileField label="URL atau alamat" value={link.url} onChange={(url) => onChange({ extraLinks: profile.extraLinks.map((item, i) => i === index ? { ...item, url } : item) })} placeholder="https://… atau mailto:…" />
              <button type="button" onClick={() => onChange({ extraLinks: profile.extraLinks.filter((_, i) => i !== index) })} className="min-h-11 self-end rounded-full border border-pink/40 px-4 py-3 text-sm font-bold text-pink hover:bg-pink/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">Hapus</button>
            </div>
          ))}
          <button type="button" disabled={profile.extraLinks.length >= 12} onClick={() => onChange({ extraLinks: [...profile.extraLinks, { label: '', url: '' }] })} className="min-h-11 rounded-full border border-line-strong px-5 py-2.5 text-sm font-bold text-cotton hover:border-cyan disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">＋ Tambah tombol tautan</button>
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-line-strong bg-surface/55 p-4 sm:p-5 xl:col-span-2">
        <legend className="px-2 font-mono text-[10px] font-black tracking-[.18em] text-yellow">CV / RESUME</legend>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold text-cotton">{profile.cvFileName ? 'CV tersedia untuk diunduh' : 'Belum ada CV yang diunggah'}</p>
            <p className="mt-1 text-xs text-on-surface-variant">PDF, maksimal 10 MB. File tersimpan di GitHub storage.</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={`cursor-pointer rounded-full bg-yellow px-5 py-2.5 text-sm font-black text-ink ${!storageConfigured || cvUploading ? 'pointer-events-none opacity-50' : ''}`}>
              {cvUploading ? 'Memproses…' : profile.cvFileName ? 'Ganti CV' : 'Upload CV'}
              <input type="file" accept="application/pdf,.pdf" disabled={!storageConfigured || cvUploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onCvUpload(file); event.currentTarget.value = ''; }} className="sr-only" />
            </label>
            {profile.cvFileName ? <button type="button" onClick={onCvDelete} disabled={cvUploading} className="rounded-full border border-pink/50 px-5 py-2.5 text-sm font-bold text-pink hover:bg-pink/10 disabled:opacity-50">Hapus CV</button> : null}
          </div>
        </div>
      </fieldset>
    </div>
  );
}

function ProfileField({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: 'text' | 'email' | 'url' }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-bold text-on-surface-variant">{label}</span>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="w-full rounded-xl border border-line-strong bg-surface-container px-4 py-3 text-sm text-cotton placeholder:text-on-surface-variant/35 focus:border-cyan focus:outline-none" />
    </label>
  );
}

function ProfileArea({ label, value, onChange, rows }: { label: string; value: string; onChange: (value: string) => void; rows: number }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-bold text-on-surface-variant">{label}</span>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} rows={rows} className="w-full resize-none rounded-xl border border-line-strong bg-surface-container px-4 py-3 text-sm leading-relaxed text-cotton focus:border-cyan focus:outline-none" />
    </label>
  );
}

function profileCompletion(profile: Profile) {
  const values = Object.values(profile).flatMap((value) => {
    if (typeof value === 'string') return [value];
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => typeof item === 'string' ? [item] : item && typeof item === 'object' ? Object.values(item).filter((entry): entry is string => typeof entry === 'string') : []);
  });
  return Math.round((values.filter((value) => Boolean(value.trim())).length / values.length) * 100);
}

function ProjectEditor({ index, total, project, iconMap, onChange, onPickIcons, onDelete, onMove, moveDisabled, deleting }: { index: number; total: number; project: Project; iconMap: Map<string, Icon>; onChange: (update: Partial<Project>) => void; onPickIcons: () => void; onDelete: () => void; onMove: (dir: 1 | -1) => void; moveDisabled: boolean; deleting: boolean }) {
  return (
    <article className="overflow-hidden rounded-[1.75rem] border border-line-strong bg-surface-container/75 shadow-[0_18px_55px_rgba(0,0,0,.14)]">
      <div className="grid lg:grid-cols-[19rem_1fr]">
        <div className="relative min-h-56 overflow-hidden border-b border-line-strong bg-surface lg:min-h-full lg:border-b-0 lg:border-r">
          {/* eslint-disable-next-line @next/next/no-img-element -- authenticated runtime image proxy */}
          <img src={project.url} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <span className="absolute left-4 top-4 rounded-lg border-2 border-ink bg-yellow px-3 py-2 font-mono text-xs font-black text-ink shadow-[3px_4px_0_var(--color-ink)]">{String(index + 1).padStart(2, '0')}</span>
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/90 to-transparent px-5 pb-4 pt-14">
            <p className="truncate font-mono text-[10px] text-white/70">{project.name}</p>
          </div>
        </div>
        <div className="space-y-5 p-5 sm:p-7">
          <label className="block">
            <span className="mb-2 block font-mono text-[10px] font-bold tracking-[.16em] text-on-surface-variant">NAMA / JUDUL YANG TAMPIL DI WEBSITE</span>
            <input value={project.title} onChange={(event) => onChange({ title: event.target.value })} placeholder={project.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')} className="w-full rounded-xl border border-line-strong bg-surface px-4 py-3 font-display text-lg font-bold text-cotton placeholder:text-on-surface-variant/40 focus:border-cyan focus:outline-none" />
            <p className="mt-2 text-xs leading-relaxed text-on-surface-variant/65">Nama file storage tetap aman sebagai identifier. Isi field ini untuk mengganti nama project yang tampil di bagian Selected work dan data project publik.</p>
          </label>
          <label className="block">
            <span className="mb-2 block font-mono text-[10px] font-bold tracking-[.16em] text-on-surface-variant">DESKRIPSI</span>
            <textarea value={project.desc} onChange={(event) => onChange({ desc: event.target.value })} placeholder="Ceritakan masalah, solusi, dan hasil project…" rows={3} className="w-full resize-none rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm leading-relaxed text-on-surface-variant focus:border-cyan focus:outline-none" />
          </label>
          <div>
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10px] font-bold tracking-[.16em] text-on-surface-variant">TECH STACK &amp; IT SUPPORT</p>
                <p className="mt-1 text-xs text-on-surface-variant/65">Ikon ini akan muncul langsung di card project.</p>
              </div>
              <button onClick={onPickIcons} className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-line-strong bg-surface px-4 py-2 text-xs font-bold text-cotton hover:border-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">＋ Tambah</button>
            </div>
            <SelectedIcons
              slugs={project.techStack}
              iconMap={iconMap}
              empty="Belum memilih tech stack."
              onRemove={(slug) => onChange({ techStack: project.techStack.filter((item) => item !== slug) })}
            />
          </div>
          <div className="flex flex-col gap-3 border-t border-line-strong pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onMove(-1)} disabled={moveDisabled || index === 0} aria-label={`Naikkan urutan ${project.title || project.name}`} className="grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton hover:border-cyan disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">↑</button>
              <button type="button" onClick={() => onMove(1)} disabled={moveDisabled || index === total - 1} aria-label={`Turunkan urutan ${project.title || project.name}`} className="grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton hover:border-cyan disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">↓</button>
              <p className="ml-1 text-xs text-on-surface-variant">Urutan {index + 1} dari {total} · file gambar dihapus permanen dari GitHub storage.</p>
            </div>
            <button type="button" onClick={onDelete} disabled={deleting} className="min-h-11 rounded-full border border-pink/50 px-5 py-2.5 text-sm font-bold text-pink transition-colors hover:bg-pink/10 disabled:cursor-wait disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">
              {deleting ? 'Menghapus…' : 'Hapus project dan gambar'}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function SelectedIcons({ slugs, iconMap, empty, onRemove }: { slugs: string[]; iconMap: Map<string, Icon>; empty: string; onRemove: (slug: string) => void }) {
  if (!slugs.length) return <p className="rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-on-surface-variant/60">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {slugs.map((slug) => {
        const icon = iconMap.get(slug);
        return (
          <span key={slug} className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-surface px-3 py-2 text-xs font-bold text-cotton">
            {icon ? <img src={icon.url} alt="" className="h-4 w-4 object-contain" /> : null /* eslint-disable-line @next/next/no-img-element */}
            {icon?.label ?? slug}
            <button type="button" onClick={() => onRemove(slug)} aria-label={`Hapus ${icon?.label ?? slug}`} className="ml-0.5 grid h-7 w-7 place-items-center rounded-full text-base leading-none text-on-surface-variant hover:text-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">×</button>
          </span>
        );
      })}
    </div>
  );
}

function IconPicker({ title, query, icons, selected, loading, onQuery, onToggle, onClose }: { title: string; query: string; icons: Icon[]; selected: string[]; loading: boolean; onQuery: (value: string) => void; onToggle: (slug: string) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[1.75rem] border border-line-strong bg-surface shadow-2xl sm:rounded-[1.75rem]">
        <div className="flex items-start justify-between gap-5 border-b border-line-strong p-5 sm:p-7">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-[.2em] text-cyan">3.400+ OFFICIAL BRAND ICONS</p>
            <h2 className="mt-1 font-display text-xl font-black text-cotton sm:text-2xl">{title}</h2>
            <p className="mt-1 text-sm text-on-surface-variant">Cari teknologi, vendor, perangkat, jaringan, monitoring, atau support tools.</p>
          </div>
          <button onClick={onClose} aria-label="Tutup pemilih ikon" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-container text-xl text-cotton hover:border-pink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">×</button>
        </div>
        <div className="border-b border-line-strong p-4 sm:px-7">
          <label className="relative block">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant">⌕</span>
            <input autoFocus value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Cari: React, Cisco, Wireshark, Windows, Docker…" className="w-full rounded-xl border border-line-strong bg-surface-container py-3 pl-11 pr-4 text-sm text-cotton placeholder:text-on-surface-variant/45 focus:border-cyan focus:outline-none" />
          </label>
          <div className="mt-3 flex items-center justify-between text-xs text-on-surface-variant">
            <span>{query ? `Hasil untuk “${query}”` : 'Rekomendasi teknologi & IT support'}</span>
            <span>{selected.length} dipilih</span>
          </div>
        </div>
        <div className="min-h-64 flex-1 overflow-y-auto p-4 sm:p-7">
          {loading ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">{Array.from({ length: 18 }, (_, index) => <div key={index} className="aspect-square animate-pulse rounded-xl bg-surface-container" />)}</div>
          ) : icons.length ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-6">
              {icons.map((icon) => {
                const active = selected.includes(icon.slug);
                return (
                  <button key={icon.slug} onClick={() => onToggle(icon.slug)} title={icon.label} className={`relative flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border p-2 text-center transition-transform hover:-translate-y-0.5 ${active ? 'border-cyan bg-cyan/10 ring-1 ring-cyan' : 'border-line-strong bg-surface-container hover:border-outline'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- official runtime icon CDN */}
                    <img src={icon.url} alt="" className="h-8 w-8 object-contain sm:h-9 sm:w-9" loading="lazy" />
                    <span className="line-clamp-1 w-full text-[10px] font-bold text-cotton">{icon.label}</span>
                    {icon.category === 'IT Support' ? <span className="absolute left-1.5 top-1.5 rounded bg-lime px-1 py-0.5 font-mono text-[7px] font-black text-ink">IT</span> : null}
                    {active ? <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-cyan text-xs font-black text-ink">✓</span> : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid min-h-52 place-items-center text-center text-sm text-on-surface-variant">Ikon tidak ditemukan. Coba nama produk atau vendor lain.</div>
          )}
        </div>
        <div className="flex items-center justify-between border-t border-line-strong bg-surface-container/70 p-4 sm:px-7">
          <p className="text-xs text-on-surface-variant">Pilihan tersimpan setelah menekan tombol simpan utama.</p>
          <button onClick={onClose} className="min-h-11 rounded-full bg-cotton px-6 py-2.5 text-sm font-black text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">Selesai</button>
        </div>
      </div>
    </div>
  );
}

function SectionTitle({ index, title, description }: { index: string; title: string; description: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="grid h-8 min-w-8 place-items-center rounded-lg border-2 border-ink bg-pink font-mono text-[10px] font-black text-ink shadow-[2px_3px_0_var(--color-ink)]">{index}</span>
      <div>
        <h2 className="font-display text-xl font-black text-cotton">{title}</h2>
        <p className="mt-1 text-sm text-on-surface-variant">{description}</p>
      </div>
    </div>
  );
}

function StatCard({ accent, value, label, icon }: { accent: string; value: number | string; label: string; icon: string }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-line-strong bg-surface-container/70 p-4">
      <span className={`grid h-11 w-11 place-items-center rounded-xl border-2 border-ink text-lg font-black text-ink ${accent}`}>{icon}</span>
      <div><p className="font-display text-2xl font-black text-cotton">{value}</p><p className="text-xs text-on-surface-variant">{label}</p></div>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'error' | 'success' | 'warning'; children: React.ReactNode }) {
  const style = tone === 'error'
    ? 'border-pink/50 bg-pink/10 text-pink'
    : tone === 'warning'
      ? 'border-yellow/45 bg-yellow/10 text-yellow'
      : 'border-active/40 bg-active/10 text-active';
  return <p className={`mb-5 rounded-xl border px-4 py-3 text-sm ${style}`}>{children}</p>;
}

function LoadingScreen() {
  return <div className="grid min-h-screen place-items-center bg-surface"><div className="text-center"><span className="mx-auto mb-4 grid h-14 w-14 animate-pulse place-items-center rounded-2xl border-2 border-ink bg-pink font-display text-xl font-black text-ink shadow-[4px_5px_0_var(--color-ink)]">H.</span><p className="font-mono text-xs tracking-[.2em] text-on-surface-variant">LOADING CONTROL ROOM</p></div></div>;
}

function LoginScreen({ password, error, onPassword, onSubmit }: { password: string; error: string; onPassword: (value: string) => void; onSubmit: (event: React.FormEvent) => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-surface px-5 text-on-surface">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-[1.75rem] border border-line-strong bg-surface-container p-7 shadow-[0_25px_80px_rgba(0,0,0,.25)] sm:p-9">
        <span className="mb-6 grid h-14 w-14 place-items-center rounded-2xl border-2 border-ink bg-pink font-display text-xl font-black text-ink shadow-[4px_5px_0_var(--color-ink)]">H.</span>
        <p className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan">PRIVATE ACCESS</p>
        <h1 className="mt-2 font-display text-3xl font-black text-cotton">Admin panel</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Masuk untuk mengelola project dan tech stack portfolio.</p>
        <label className="sr-only" htmlFor="admin-password">Password admin</label>
        <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => onPassword(event.target.value)} placeholder="Password admin" autoFocus className="mt-7 w-full rounded-xl border border-line-strong bg-surface px-4 py-3 text-sm text-cotton placeholder:text-on-surface-variant/45 focus:border-cyan focus:outline-none" />
        {error ? <p className="mt-3 text-sm text-pink">{error}</p> : null}
        <button type="submit" className="mt-5 min-h-11 w-full rounded-full bg-pink px-6 py-3 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan">Masuk ke dashboard</button>
      </form>
    </main>
  );
}
