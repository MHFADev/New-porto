import { readMeta } from '@/lib/images';
import { GITHUB_PROJECTS, visibleGithubProjects } from '@/lib/github-projects';

/** Public, read-only: the GitHub-project catalogue with admin overrides
 *  (order / hidden / text edits from meta.json) applied. When storage is not
 *  configured, readMeta returns defaults and this serves the static list,
 *  so the public site never depends on the admin storage being up. */
export async function GET() {
  const meta = await readMeta();
  const projects = visibleGithubProjects(meta.githubProjects);
  return Response.json(
    { projects, visible: projects.length, total: GITHUB_PROJECTS.length },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
