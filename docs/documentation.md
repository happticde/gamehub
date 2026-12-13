# Maintain and publish documentation

GameHub's handbook uses Docusaurus. Its website is an independent npm project under `docs/site/`;
the maintained Markdown pages remain in `docs/`. The explicit `docs/site/content.json` manifest
defines the public pages and navigation. The handbook covers installation, use, backup, self-hosting,
troubleshooting, and optional client integrations. Architecture decisions, audits, developer setup,
CI/release procedures, agent context, and this maintenance guide stay in the repository.
Adding a file to Git does not automatically publish it. Public guides must not link to internal
documents for information needed to complete a user task.

## Check or preview locally

From the repository root, use the documentation Make targets. They run npm directly inside the
devcontainer, or automatically use `docker exec` when called from the host. The devcontainer must
already be running; the targets do not start application services or publish anything.

```bash
make docs-install
make docs-check
make docs-preview
```

Forward port **3001** from the devcontainer and open `http://localhost:3001/gamehub/`. The production
preview rebuilds before serving so the search index and pages are current. Stop it with `Ctrl+C`.
To preview the version selector with a local candidate, use:

```bash
make docs-preview DOCS_VERSION=0.2.0
```

This creates no Git tag or product release. Omit `DOCS_VERSION` on the next build to return to
Next-only documentation. Use `DOCS_PORT=3002` for another port. `make docs-dev` starts the development
preview; restart it after editing original Markdown sources so the staged copies are refreshed.
`make help` lists all targets, including separate `docs-test` and `docs-build` commands.
For a differently named container or mount, override `DOCS_CONTAINER` or `DOCS_WORKSPACE`.
The production preview uses the devcontainer's Python static server with an isolated temporary
document root. This also serves dotted version directories correctly; the Docusaurus preview
server in the pinned release returns 404 for their index pages. The temporary mount is removed
when the preview stops. No additional package dependency is required.

The equivalent npm commands are also available. Run framework and dependency commands inside the
development container:

```bash
docker exec -w /workspaces/gamehub/docs/site gamehub_devcontainer-app-1 npm ci
docker exec -w /workspaces/gamehub/docs/site gamehub_devcontainer-app-1 npm run check
docker exec -w /workspaces/gamehub/docs/site gamehub_devcontainer-app-1 npm start
```

Forward port 3000 from the devcontainer for the development preview. If that port is already in
use, pass `--port 3001` to the Docusaurus start command. A production preview uses `npm run serve`.
With the npm script, pass additional options as `npm start -- --port 3001`.
Local search is indexed during the production build and must be tested in that preview.
The default project base path is `/gamehub/`.

`npm run check` runs the documentation tooling contracts and a complete static build. Missing
pages, broken internal Markdown/site links, incomplete local search indexes, and search results
escaping their version fail the build. Unreleased and dev pages remain searchable locally while
retaining no-index metadata for external search engines. External
websites are not exhaustively checked on each build. CommonMark `.md` is used for existing
runbooks; `.mdx` is reserved for site components if explicitly introduced later.

## Change content

Edit the original Markdown page, not generated output. Add new pages to a section in
`docs/site/content.json`. Keep links to other handbook pages relative and use English content.
Links to source files outside `docs/` normally point to GitHub at the corresponding source ref.
Editions with `setupDownloads: true` in their content manifest serve three files directly
from the handbook. Use relative Markdown links to `docker-compose.images.yml`,
`compose.mcp.yaml` and `deploy/Caddyfile.mcp`. The first downloads as `compose.yaml`.
Numbered editions always use templates from the product tag, even when a later commit
corrects the instructions. Next uses the current source or the selected preview commit.
Do not use local `file://` links, real secrets, private account details, or deployment logs.

Generated current pages, version directories, sidebars, search indexes, and build outputs are
ignored by Git. Docusaurus dependencies have their own lockfile and Dependabot coverage. Product
frontend dependencies remain independent.

The lockfile uses reviewed security overrides for `tinypool`, `serialize-javascript`,
`postcss-selector-parser`, and the CommonJS-compatible `uuid` used by `sockjs`. Recheck these
overrides when upgrading Docusaurus and remove them once its supported dependency ranges include
the fixes. Mermaid's layout peer stays on the stable Mermaid-11-compatible 0.1 line required
by this Docusaurus release. Unfixed findings remain visible under the repository's Trivy policy;
no documentation-specific vulnerability exclusions are added.

## Automated verification, manual publication

| Event | Documentation behavior | Product behavior |
| --- | --- | --- |
| Handbook content/config/dependency or docs-only root Makefile PR or main push | Build, contracts, secret scan, targeted dependency scan | No application/container builds for docs-only changes |
| Agent-context-only change | Existing secret scan and aggregate gate | No application/container builds |
| Mixed documentation and code change | Documentation checks plus selected code checks | Affected product components only |
| Manual product release | Full checks, including a numbered documentation candidate | Existing verified product publication |
| Manual **Publish documentation (manual)** run | Build all documented published versions and Next, then deploy if changed | No product builds, version bump, or release |

The documentation publication workflow has only `workflow_dispatch`. There is no automatic
publication on merge, tags, releases, schedules, or successful CI. Product releases do not call
it. A lightweight aggregate CI still runs for documentation PRs so required checks cannot remain
pending. Changes to shared CI/security policy intentionally retain full verification; changes to
the dedicated Pages workflow run workflow tooling and documentation checks only.

## Activate GitHub Pages when ready

Repository visibility and Pages settings are operator decisions. Nothing in the implementation
changes repository visibility, billing, Pages settings, or a live deployment.

1. Confirm the intended public content in `content.json`. A private source repository does not
   make a normal Pages site private.
2. Confirm Pages is available for the repository's current plan/visibility. Public repositories
   support Pages on GitHub Free; private organization repositories need a supporting paid plan.
3. In **Settings → Pages → Build and deployment**, choose **GitHub Actions** as the source.
4. Allow the `github-pages` environment to deploy from `main`. Configure reviewers if desired.
5. Merge the documentation implementation into `main`.
6. Open **Actions → Publish documentation (manual) → Run workflow**, choose **main** and
   **mode: publish**, leave **preview_ref: main**, and run.
7. Confirm both build and deployment succeed, then open the reported Pages URL. Check the home
   page, search, a nested page, mobile navigation, and the version selector.

The default URL is `https://happticde.github.io/gamehub/`. Repository forks derive owner and
project from `GITHUB_REPOSITORY`. For a custom domain or project path, consistently configure
`DOCS_URL` and `DOCS_BASE_URL` in the build environment and follow GitHub's domain setup guide.
The workflow intentionally does not create a Pages site automatically.

## Preview a branch before publishing it

Merge and publication are human-operated. The agent prepares and pushes a PR; it does not merge
or start publication. Once this workflow setup has been merged, the operator can use the same
manual workflow for a separate preview at `https://happticde.github.io/gamehub/dev/`:

1. Run **mode: publish** once to establish the stable-site archive. This publishes the reviewed
   handbook and prepares the initial `/dev/` preview. Older deployments do not have that archive.
2. Push a documentation branch and open its PR.
3. Open **Actions → Publish documentation (manual) → Run workflow**. Keep the workflow branch
   **main**, choose **mode: preview**, and set **preview_ref** to the same-repository branch name.
4. After the run succeeds, inspect `/gamehub/dev/`. The persistent banner shows the exact commit.
5. Review and merge the PR yourself when ready. Run **mode: publish** to update the stable handbook.

Preview mode restores the stable site from the last successful publication archive and changes
only `/dev/`. It does not publish newly merged stable content as a side effect. The trusted renderer
and locked dependencies come from `main`. The preview reads only the allowlisted Markdown,
manifest and optional setup templates from the selected branch commit. It does not install
that branch's dependencies or run its scripts.
Only repository branches are accepted; fork PR code is not executed.

The dev site has its own asset paths, local search index, preview banner, and no-index metadata.
It is publicly accessible, so do not put private content into a preview. It is a single shared
preview slot: a later preview replaces an earlier preview. Product releases and deployments are
unaffected. There is no automatic PR deployment.

The stable archive and its successful-run pointer are retained for 90 days. If either expires,
preview mode fails before deployment and asks for a new **publish** run. It never silently
reconstructs a different stable site. A failed build, scan, baseline restore, or deployment cannot
replace the successful baseline. A publish run refreshes the stable archive and the default
main-branch dev preview together.

Sources: [GitHub Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages),
[custom deployment workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Versions and reproducibility

The home page chooses the highest documented stable semantic version, or Next if none exists.
Numbered documentation has permanent paths such as `/gamehub/0.2.0/`; Next lives at
`/gamehub/next/`. Older numbered versions show Docusaurus's older-version banner.

The manual publisher fetches all GitHub Release metadata and full tag history. Only published,
non-draft, non-prerelease `vMAJOR.MINOR.PATCH` releases are eligible. For each eligible release,
it resolves the tag to a commit and reads that commit's own content manifest and Markdown pages.
The latest renderer builds these frozen sources into Docusaurus's version directories. It never
fills a missing old page with current content. An explicit correction policy can pin a different
reviewed documentation commit as described below. Releases predating the manifest are explicitly
skipped; missing tags, unsupported manifests, and malformed snapshots fail rather than silently
substituting another version.

`DOCS_RELEASES_FILE` can point to an API-shaped JSON release array for a local historical build.
`DOCS_CANDIDATE_VERSION` adds a candidate snapshot from the checked-out source for release CI.
The candidate validates the future numbered URL before publication; it is not itself a published
release and does not deploy Pages.

Generated `.generated/metadata.json` records source commits and page counts. The application
version authority remains the Git release tag, never `docs/site/package.json`.

## Skip unchanged deployments and recover

Every manual publication verifies and builds before attempting deployment. A fingerprint covers
public content, navigation, renderer/dependencies, Pages workflow, and documented release versions.
It is compared with the state artifact from the previous successful manual publication run.
Matching inputs skip the actual Pages deployment. A new product version changes that fingerprint
even when its prose is unchanged, because the version selector and release mapping changed.

If the previous state artifact has expired or no successful run exists, publication proceeds.
The **force** input deliberately republishes unchanged inputs, for example after Pages settings
or domain recovery. A failed build/scan cannot deploy; a failed deployment does not become the
baseline for future comparisons. Concurrent publication runs are serialized.

Fix broken content through a normal PR and rerun manually. By default, numbered content is frozen
to the product tag. For an explicitly requested correction or withdrawal, use
`docs/site/publication.json`:

- `withdrawnVersions` removes the named handbook editions from pages, search, and the version menu.
  It does not delete product releases, Git tags, images, or downloads.
- `sourceOverrides` maps a published version to a full immutable 40-character documentation source
  commit. The commit must remain an ancestor of the publisher's checkout. The correction uses that
  commit's own manifest and pages, never a moving branch or a fallback to current content.

Commit corrected pages first, then pin that commit in a second commit. Merge the PR with a merge
commit so the pinned source stays in the main history; do not squash or rebase away the referenced
commit. Existing product release tags must not move. After any later correction, update the pin
explicitly and verify the full published-release build before publishing manually.

The corrected 0.2.0 handbook replaces the 0.1.0 edition. A future change to Next does not silently
modify that corrected snapshot. There is deliberately no redirect for withdrawn 0.1.0 pages:
an old link must not silently present a different product version.

## Product release guard

`prepare-release.sh` checks the complete changed paths since the latest reachable stable product
tag before calculating a new version. If only documentation, agent context, or the dedicated
Pages workflow changed, preparation fails without builds or publication. This applies to explicit
patch/minor/major choices as well as auto. A first release evaluates tracked product inputs.
Changes to shared build/security tooling remain releasable product inputs.
