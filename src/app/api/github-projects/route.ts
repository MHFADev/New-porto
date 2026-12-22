import { readMeta } from '@/lib/images';
import { GITHUB_PROJECTS, resolveWorldSection, visibleGithubProjects, visibleWorldScenes } from '@/lib/github-projects';

/** Public, read-only: admin-managed catalogue overrides from meta.json —
 *  the GitHub projects (order / hidden / text edits) plus section 06
 *  "Jelajahi Dunia" (section text + scenes). One endpoint so the homepage
 *  makes a single overrides fetch. When storage is not configured,
 *  readMeta returns defaults and this serves the static lists, so the
 *  public site never depends on the admin storage being up. */
export async function GET() {
  const meta = await readMeta();
  const projects = visibleGithubProjects(meta.githubProjects);
  const world = {
    section: resolveWorldSection(meta.githubProjects.world),
    scenes: visibleWorldScenes(meta.githubProjects.world),
  };
  return Response.json(
    { projects, visible: projects.length, total: GITHUB_PROJECTS.length, world },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
