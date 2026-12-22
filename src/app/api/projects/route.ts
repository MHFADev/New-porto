import { githubFetch, imageRepoConfig, projectPath, readMeta, sortBySavedOrder } from '@/lib/images';
import { publicTechIcon, techIcon } from '@/lib/tech';

const IMAGE_EXT = /\.(jpe?g|png|webp|avif|gif)$/i;

export async function GET() {
  const cfg = imageRepoConfig();
  if (!cfg) {
    return Response.json({ error: 'IMAGE_REPO_URL / IMAGE_REPO_PAT not set' }, { status: 500 });
  }

  try {
    const res = await githubFetch(cfg, projectPath(), 'json');
    // An empty GitHub directory does not exist yet. The first admin upload will
    // create the configured path, so return an empty list instead of an error.
    if (res.status === 404) {
      return Response.json([]);
    }
    if (!res.ok) {
      const detail = (await res.json().catch(() => null)) as { message?: string } | null;
      return Response.json(
        { error: detail?.message ?? 'project list error' },
        { status: res.status },
      );
    }
    const items = (await res.json()) as { name: string; type: string }[];
    const meta = await readMeta();
    const projects = sortBySavedOrder(items, meta.projectOrder)
      .filter((f) => f.type === 'file' && IMAGE_EXT.test(f.name))
      .map((f) => ({
        name: f.name,
        url: `/api/images/${encodeURIComponent(projectPath())}/${encodeURIComponent(f.name)}`,
        title: meta.projects[f.name]?.title ?? '',
        desc: meta.projects[f.name]?.desc ?? '',
        titleEn: meta.projects[f.name]?.titleEn ?? '',
        descEn: meta.projects[f.name]?.descEn ?? '',
        techStack: (meta.projects[f.name]?.techStack ?? [])
          .map((slug) => techIcon(slug))
          .filter((icon): icon is NonNullable<typeof icon> => Boolean(icon))
          .map(publicTechIcon),
      }));
    return Response.json(projects);
  } catch {
    return Response.json({ error: 'project list error' }, { status: 502 });
  }
}
