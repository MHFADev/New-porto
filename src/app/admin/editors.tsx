'use client';

/* Presentational pieces of the admin panel: editors, picker, and small UI
 * primitives. All state and data flow live in page.tsx; everything here is
 * controlled via props so the behaviour stays in one place. */

import { useState } from 'react';
import type { Profile } from '@/lib/profile';
import { GITHUB_PROJECTS } from '@/lib/github-projects';
import type { GithubProjectEdit, ResolvedGithubProject } from '@/lib/github-projects';

export type Project = { name: string; url: string; title: string; desc: string; techStack: string[] };
export type Certificate = { name: string; url: string; title?: string; issuer?: string; year?: string; desc?: string; verifyUrl?: string };
export type Icon = { slug: string; label: string; url: string; hex: string; category: 'IT Support' | 'Technology' };

export const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan';
export const panelCls = 'rounded-[1.75rem] border border-line-strong bg-surface-container/70 p-5 sm:p-7';
export const inputCls =
  'min-h-11 w-full rounded-xl border border-line-strong bg-surface-container px-4 py-3 text-sm text-cotton placeholder:text-on-surface-variant/35 focus:border-cyan focus:outline-none';
export const areaCls =
  'w-full resize-none rounded-xl border border-line-strong bg-surface-container px-4 py-3 text-sm leading-relaxed text-cotton placeholder:text-on-surface-variant/35 focus:border-cyan focus:outline-none';
export const primaryBtnCls = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-pink px-5 py-2.5 text-sm font-black text-ink shadow-[4px_5px_0_var(--color-ink)] transition-transform hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none ${focusRing}`;
export const ghostBtnCls = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-line-strong bg-surface px-4 py-2.5 text-sm font-bold text-cotton transition-colors hover:border-cyan hover:text-cyan disabled:opacity-50 ${focusRing}`;
export const dangerBtnCls = `inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-pink/50 px-4 py-2.5 text-sm font-bold text-pink transition-colors hover:bg-pink/10 disabled:opacity-50 ${focusRing}`;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function profileCompletion(profile: Profile) {
  const values = Object.values(profile).flatMap((value) => {
    if (typeof value === 'string') return [value];
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) =>
      typeof item === 'string'
        ? [item]
        : item && typeof item === 'object'
          ? Object.values(item).filter((entry): entry is string => typeof entry === 'string')
          : [],
    );
  });
  return Math.round((values.filter((value) => Boolean(value.trim())).length / values.length) * 100);
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-line-strong px-5 py-10 text-center text-sm leading-relaxed text-on-surface-variant">
      {children}
    </p>
  );
}

function LogoMark({ className = 'h-14 w-14 text-xl' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-2xl border-2 border-ink bg-pink font-display font-black text-ink shadow-[4px_5px_0_var(--color-ink)] ${className}`}>
      H.
    </span>
  );
}

/** Up/down reorder pair shared by the photo and GitHub project editors. */
function MoveButtons({ label, index, total, disabled, onMove }: {
  label: string; index: number; total: number; disabled: boolean; onMove: (dir: 1 | -1) => void;
}) {
  const btn = `grid h-11 w-11 place-items-center rounded-full border border-line-strong text-cotton transition-colors hover:border-cyan disabled:opacity-35 ${focusRing}`;
  return (
    <>
      <button type="button" onClick={() => onMove(-1)} disabled={disabled || index === 0} aria-label={`Naikkan urutan ${label}`} className={btn}>↑</button>
      <button type="button" onClick={() => onMove(1)} disabled={disabled || index === total - 1} aria-label={`Turunkan urutan ${label}`} className={btn}>↓</button>
    </>
  );
}

export function SearchBar({ label, value, onChange, placeholder, count, total }: { label: string; value: string; onChange: (value: string) => void; placeholder: string; count: number; total: number }) {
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
          className={`${inputCls} pl-11`}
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

export function GithubProjectEditor({ project, edit, index, total, moveDisabled, onMove, onToggleHidden, onEdit, onReset }: {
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
            <a href={project.github} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center text-cyan hover:underline ${focusRing}`}>GitHub ↗</a>
            {project.live ? <a href={project.live} target="_blank" rel="noreferrer" className={`inline-flex min-h-11 items-center text-lime hover:underline ${focusRing}`}>Live ↗</a> : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <MoveButtons label={project.title} index={index} total={total} disabled={moveDisabled} onMove={onMove} />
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

export function CertificateEditor({ certificate, onChange, onDelete, deleting }: { certificate: Certificate; onChange: (update: Partial<Certificate>) => void; onDelete: () => void; deleting: boolean }) {
  const isPdf = certificate.name.toLowerCase().endsWith('.pdf');
  return (
    <article className="grid gap-5 rounded-2xl border border-line-strong bg-surface/55 p-4 sm:grid-cols-[10rem_1fr] sm:p-5">
      <div className="overflow-hidden rounded-xl border border-line-strong bg-surface-container">
        {isPdf ? <div className="grid h-32 place-items-center font-mono text-xs font-black text-pink">PDF / CREDENTIAL</div> : <img src={certificate.url} alt={`Preview sertifikat ${certificate.title || certificate.name}`} className="h-32 w-full object-cover" />}
        <a href={certificate.url} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center border-t border-line-strong px-3 py-2 text-center text-xs font-bold text-cyan hover:underline">Buka file</a>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ProfileField label="Judul sertifikat" value={certificate.title ?? ''} onChange={(title) => onChange({ title })} placeholder="Contoh: Google IT Support" />
        <ProfileField label="Penerbit" value={certificate.issuer ?? ''} onChange={(issuer) => onChange({ issuer })} placeholder="Google / Cisco / Dicoding" />
        <ProfileField label="Tahun" value={certificate.year ?? ''} onChange={(year) => onChange({ year })} placeholder="2026" />
        <ProfileField label="Link verifikasi (opsional)" value={certificate.verifyUrl ?? ''} onChange={(verifyUrl) => onChange({ verifyUrl })} type="url" placeholder="https://…" />
        <div className="sm:col-span-2"><ProfileArea label="Deskripsi singkat" value={certificate.desc ?? ''} onChange={(desc) => onChange({ desc })} rows={2} /></div>
        <div className="flex items-center justify-between gap-3 border-t border-line-strong pt-3 sm:col-span-2"><span className="truncate font-mono text-[10px] text-on-surface-variant/60">{certificate.name}</span><button type="button" onClick={onDelete} disabled={deleting} className={`${dangerBtnCls} shrink-0 text-xs`}>{deleting ? 'Menghapus…' : 'Hapus file'}</button></div>
      </div>
    </article>
  );
}

export function ProfileEditor({ profile, onChange, onCvUpload, onCvDelete, cvUploading, storageConfigured }: { profile: Profile; onChange: (update: Partial<Profile>) => void; onCvUpload: (file: File) => void; onCvDelete: () => void; cvUploading: boolean; storageConfigured: boolean }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-2">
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
              <button type="button" onClick={() => onChange({ extraLinks: profile.extraLinks.filter((_, i) => i !== index) })} className={`${dangerBtnCls} self-end`}>Hapus</button>
            </div>
          ))}
          <button type="button" disabled={profile.extraLinks.length >= 12} onClick={() => onChange({ extraLinks: [...profile.extraLinks, { label: '', url: '' }] })} className={ghostBtnCls}>＋ Tambah tombol tautan</button>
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
            <label className={`inline-flex min-h-11 cursor-pointer items-center rounded-full bg-yellow px-5 py-2.5 text-sm font-black text-ink ${!storageConfigured || cvUploading ? 'pointer-events-none opacity-50' : ''}`}>
              {cvUploading ? 'Memproses…' : profile.cvFileName ? 'Ganti CV' : 'Upload CV'}
              <input type="file" accept="application/pdf,.pdf" disabled={!storageConfigured || cvUploading} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) onCvUpload(file); event.currentTarget.value = ''; }} className="sr-only" />
            </label>
            {profile.cvFileName ? <button type="button" onClick={onCvDelete} disabled={cvUploading} className={dangerBtnCls}>Hapus CV</button> : null}
          </div>
        </div>
      </fieldset>
    </div>
  );
}

export function ProfileField({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; type?: 'text' | 'email' | 'url' }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-bold text-on-surface-variant">{label}</span>
      <input type={type} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={inputCls} />
    </label>
  );
}

export function ProfileArea({ label, value, onChange, rows }: { label: string; value: string; onChange: (value: string) => void; rows: number }) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-bold text-on-surface-variant">{label}</span>
      <textarea value={value} onChange={(event) => onChange(event.target.value)} rows={rows} className={areaCls} />
    </label>
  );
}

export function ProjectEditor({ index, total, project, iconMap, onChange, onPickIcons, onDelete, onMove, moveDisabled, deleting }: { index: number; total: number; project: Project; iconMap: Map<string, Icon>; onChange: (update: Partial<Project>) => void; onPickIcons: () => void; onDelete: () => void; onMove: (dir: 1 | -1) => void; moveDisabled: boolean; deleting: boolean }) {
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
              <button onClick={onPickIcons} className={`inline-flex min-h-11 shrink-0 items-center rounded-full border border-line-strong bg-surface px-4 py-2 text-xs font-bold text-cotton hover:border-pink ${focusRing}`}>＋ Tambah</button>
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
              <MoveButtons label={project.title || project.name} index={index} total={total} disabled={moveDisabled} onMove={onMove} />
              <p className="ml-1 text-xs text-on-surface-variant">Urutan {index + 1} dari {total} · file gambar dihapus permanen dari GitHub storage.</p>
            </div>
            <button type="button" onClick={onDelete} disabled={deleting} className={`${dangerBtnCls} disabled:cursor-wait`}>
              {deleting ? 'Menghapus…' : 'Hapus project dan gambar'}
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export function SelectedIcons({ slugs, iconMap, empty, onRemove }: { slugs: string[]; iconMap: Map<string, Icon>; empty: string; onRemove: (slug: string) => void }) {
  if (!slugs.length) return <p className="rounded-xl border border-dashed border-line-strong px-4 py-3 text-sm text-on-surface-variant/60">{empty}</p>;
  return (
    <div className="flex flex-wrap gap-2">
      {slugs.map((slug) => {
        const icon = iconMap.get(slug);
        return (
          <span key={slug} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface py-0.5 pl-3.5 pr-0.5 text-xs font-bold text-cotton">
            {icon ? <img src={icon.url} alt="" className="h-4 w-4 object-contain" /> : null /* eslint-disable-line @next/next/no-img-element */}
            {icon?.label ?? slug}
            <button type="button" onClick={() => onRemove(slug)} aria-label={`Hapus ${icon?.label ?? slug}`} className={`grid h-11 w-9 place-items-center rounded-full text-base leading-none text-on-surface-variant transition-colors hover:text-pink ${focusRing}`}>×</button>
          </span>
        );
      })}
    </div>
  );
}

export function IconPicker({ title, query, icons, selected, loading, onQuery, onToggle, onClose }: { title: string; query: string; icons: Icon[]; selected: string[]; loading: boolean; onQuery: (value: string) => void; onToggle: (slug: string) => void; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/75 p-0 backdrop-blur-sm sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[1.75rem] border border-line-strong bg-surface shadow-2xl sm:rounded-[1.75rem]">
        <div className="flex items-start justify-between gap-5 border-b border-line-strong p-5 sm:p-7">
          <div>
            <p className="font-mono text-[10px] font-bold tracking-[.2em] text-cyan">3.400+ OFFICIAL BRAND ICONS</p>
            <h2 className="mt-1 font-display text-xl font-black text-cotton sm:text-2xl">{title}</h2>
            <p className="mt-1 text-sm text-on-surface-variant">Cari teknologi, vendor, perangkat, jaringan, monitoring, atau support tools.</p>
          </div>
          <button onClick={onClose} aria-label="Tutup pemilih ikon" className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-strong bg-surface-container text-xl text-cotton hover:border-pink ${focusRing}`}>×</button>
        </div>
        <div className="border-b border-line-strong p-4 sm:px-7">
          <label className="relative block">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant">⌕</span>
            <input autoFocus value={query} onChange={(event) => onQuery(event.target.value)} placeholder="Cari: React, Cisco, Wireshark, Windows, Docker…" className={`${inputCls} pl-11`} />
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
                  <button key={icon.slug} type="button" aria-pressed={active} onClick={() => onToggle(icon.slug)} title={icon.label} className={`relative flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border p-2 text-center transition-transform hover:-translate-y-0.5 ${active ? 'border-cyan bg-cyan/10 ring-1 ring-cyan' : 'border-line-strong bg-surface-container hover:border-outline'} ${focusRing}`}>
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
          <button onClick={onClose} className={`min-h-11 rounded-full bg-cotton px-6 py-2.5 text-sm font-black text-ink ${focusRing}`}>Selesai</button>
        </div>
      </div>
    </div>
  );
}

export function SectionTitle({ index, title, description }: { index: string; title: string; description: string }) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="grid h-8 min-w-8 place-items-center rounded-lg border-2 border-ink bg-pink font-mono text-[10px] font-black text-ink shadow-[2px_3px_0_var(--color-ink)]">{index}</span>
      <div className="min-w-0">
        <h2 className="font-display text-xl font-black leading-tight text-cotton">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-on-surface-variant">{description}</p>
      </div>
    </div>
  );
}

export function StatCard({ accent, value, label, icon }: { accent: string; value: number | string; label: string; icon: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line-strong bg-surface-container/70 p-3.5 sm:gap-4 sm:p-4">
      <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border-2 border-ink text-lg font-black text-ink ${accent}`}>{icon}</span>
      <div className="min-w-0"><p className="font-display text-xl font-black leading-tight text-cotton sm:text-2xl">{value}</p><p className="text-[11px] leading-snug text-on-surface-variant sm:text-xs">{label}</p></div>
    </div>
  );
}

export function Notice({ tone, children }: { tone: 'error' | 'success' | 'warning'; children: React.ReactNode }) {
  const style = tone === 'error'
    ? 'border-pink/50 bg-pink/10 text-pink'
    : tone === 'warning'
      ? 'border-yellow/45 bg-yellow/10 text-yellow'
      : 'border-active/40 bg-active/10 text-active';
  return <p className={`mb-5 rounded-xl border px-4 py-3 text-sm ${style}`}>{children}</p>;
}

export function LoadingScreen() {
  return <div className="grid min-h-screen place-items-center bg-surface"><div className="text-center"><span className="mb-4 flex justify-center animate-pulse"><LogoMark /></span><p className="font-mono text-xs tracking-[.2em] text-on-surface-variant">LOADING CONTROL ROOM</p></div></div>;
}

export function LoginScreen({ password, error, onPassword, onSubmit }: { password: string; error: string; onPassword: (value: string) => void; onSubmit: (event: React.FormEvent) => void }) {
  return (
    <main className="grid min-h-screen place-items-center bg-surface px-5 text-on-surface">
      <form onSubmit={onSubmit} className="w-full max-w-md rounded-[1.75rem] border border-line-strong bg-surface-container p-7 shadow-[0_25px_80px_rgba(0,0,0,.25)] sm:p-9">
        <span className="mb-6 block"><LogoMark /></span>
        <p className="font-mono text-[10px] font-bold tracking-[.22em] text-cyan">PRIVATE ACCESS</p>
        <h1 className="mt-2 font-display text-3xl font-black text-cotton">Admin panel</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Masuk untuk mengelola project dan tech stack portfolio.</p>
        <label className="sr-only" htmlFor="admin-password">Password admin</label>
        <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => onPassword(event.target.value)} placeholder="Password admin" autoFocus className={`${inputCls} mt-7 bg-surface`} />
        {error ? <p className="mt-3 text-sm text-pink">{error}</p> : null}
        <button type="submit" className={`${primaryBtnCls} mt-5 w-full px-6 py-3`}>Masuk ke dashboard</button>
      </form>
    </main>
  );
}
