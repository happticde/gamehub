# GameHub development container

Use [docker exec](https://docs.docker.com/reference/cli/docker/container/exec/)
for builds, tests, lint, migrations, dependency management and framework commands.
Use the shared `$docker-exec-build` skill when available. The [development guide](../guides/development.md#environment)
covers startup and the [container definition](../../.devcontainer/docker-compose.yml)
mounts the parent directory at `/workspaces`. Confirm that `/workspaces/gamehub`
is this checkout before running commands, especially when working on parallel projects.

```sh
docker ps --filter name=gamehub_devcontainer-app-1 --format '{{.Names}} | {{.Status}}'
docker inspect --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}' gamehub_devcontainer-app-1
docker exec -w /workspaces/gamehub gamehub_devcontainer-app-1 git branch --show-current
```

If the container is missing, reopen the checkout in its development container.
Use the stable .NET 10 toolchain selected by [global.json](../../global.json).
The [image](../../.devcontainer/Dockerfile) obtains the Entity Framework Core tool
version from [Directory.Packages.props](../../Directory.Packages.props). Rebuild
after toolchain changes or if `dotnet ef --version` fails. Avoid host fallbacks,
ad hoc tool installs and hand-written substitutes for generated migrations.

## Checks by scope

Run the applicable rows together. Use the paths relative to `/workspaces/gamehub`
as working directories. For example, to run the frontend security tests use
`docker exec -w /workspaces/gamehub/frontend gamehub_devcontainer-app-1 npm run test:security`.

| Changed area | Directory | Checks |
| --- | --- | --- |
| Backend, tenant, sync, authentication or shared behavior | Repository root | Build affected projects, for example `dotnet build services/core/GameHub.Core.csproj` or `dotnet build services/ingest/GameHub.Ingest.csproj`. Run the full suite with `dotnet test --verbosity quiet`. |
| Database models, migrations or snapshots | Repository root | Verify generated migrations against disposable databases for the affected providers. Use `dotnet ef migrations add <Name> --project services/core/GameHub.Core.csproj` for a new Core migration. Select the Ingest project for Ingest changes. |
| Frontend | `frontend` | Lint changed files where practical, then run `npm run lint` and `npm run build`. |
| Authentication, browser-facing server routes, sessions, OpenID Connect, cookies, browser storage or request boundaries | `frontend` | Also run `npm run test:security` and verify the frontend production build. |
| Go tools and helper | `services/cli` | Run `go test -race ./...`, `go vet ./...` and `node --test scripts/test-macos-installer.mjs`. |
| Published handbook | `docs/site` | Follow [documentation verification](../documentation.md) and run `npm run check`. |

For every change run `git diff --check` and review the intended paths, including
dependency manifests, lockfiles and production configuration. For agent guidance
alone, check local links and skill references. The [automated check selector](../ci-and-releases.md#checks-selected-by-changed-files)
keeps the secret scan and aggregate check for that scope. Investigate unexpected
skips. Follow [dependency maintenance](../ci-and-releases.md#branches-and-dependency-maintenance)
for toolchain and workflow updates.
