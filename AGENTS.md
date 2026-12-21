# GameHub agent guide

Read the relevant project notes below before editing. Use the shared
[Codex guidance](https://learn.chatgpt.com/docs/agent-configuration/agents-md) and
[skills](https://learn.chatgpt.com/docs/build-skills) when installed. This guide
and its repository links also work in a standalone checkout. Keep private
standards and machine-specific links out of this public repository.

## Choose the workflow

| Task | Shared skill | GameHub instructions |
| --- | --- | --- |
| Select or resume work | `$github-project-workflow` | Read the project item, issue, comments and linked pull request. Use the [task form](.github/ISSUE_TEMPLATE/task.yml) for new tasks and its handoff format for updates. |
| Plan or hand off delivery | `$release-planning` | Follow [release planning](docs/ci-and-releases.md#release-planning), including the native milestone and final acceptance issue. |
| Prepare and review a change | `$pr-workflow`, `$code-review` | Follow [development conventions](docs/guides/development.md#make-a-focused-change) and the [checks by scope](docs/agents/dev-env.md#checks-by-scope). |
| Build, test or manage packages | `$docker-exec-build` | Use the [GameHub development container](docs/agents/dev-env.md) for all builds, tests, lint, migrations and package or framework commands. |

[GitHub Projects](https://docs.github.com/en/issues/planning-and-tracking-with-projects)
and linked issues govern scope, priority, dependencies and decisions. Use the configured
`github-projects` tools for boards and the GitHub connector for issues and pull requests.
Check access first and report missing tools before a browser fallback. If the board is
unavailable, report the blocker. Never infer the next task from [history](docs/agents/history.md).
For [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) work, start with
[GameHub MCP Evolution](https://github.com/orgs/happticde/projects/2) and
[tracker #66](https://github.com/happticde/gamehub/issues/66).

Keep status and priority in project fields. Respect dependency order.
Keep one implementation issue In Progress. Use Review for
a verified pull request and Done after the user merges. Report release target,
readiness, blockers and next action in both the issue or pull request and user reply.
The user owns merges, releases and documentation deployment.

## Project boundaries

- [Backend](docs/agents/backend.md) covers Core (`services/core`, unified library,
  matching and sync) and Ingest (`services/ingest`, provider data and exports).
  Use the local [endpoint skill](.agents/skills/add-api-endpoint/SKILL.md) for controller changes.
- [Frontend](docs/agents/frontend.md) covers Next.js, browser sessions and server routes.
  Use the local [component skill](.agents/skills/add-shadcn-component/SKILL.md) for shadcn/ui.
  Never expose tokens or provider credentials to browser JavaScript or local storage.
- For library data, sync, tags, manual links, authentication or backup and restore, read
  [tenant isolation requirements](docs/adr/008-data-portability-format.md) and
  [guarded multi-user enablement](docs/adr/012-guarded-multi-user-enablement.md).
  Keep multi-user mode off by default. Never enable or claim support without authenticated
  tenant scoping for reads, writes, background jobs and unique constraints. Cover new
  tenant behavior with cross-tenant isolation tests.
- See `services/cli` for the Go command-line tools and `services/mcp` for the MCP server.
  Check the relevant [architecture decisions](docs/adr/) before architectural changes.

## Checkout safeguards

Check the working tree before edits. Start new work on a `codex/` branch from current
`origin/main`. Never commit or push directly to `main`. Leave `.env` files entirely to
the user. Never read, inspect, print, create, change or remove them. Report required
variable names only. Keep repository content in English. Change dependencies or production settings
only when requested and check the latest stable version and date before adding a dependency.
Reread and correct failed edits. Verify the diff, run relevant checks and report any skips.
When sharing a link to create a pull request, prefill the title and fully encode the
Markdown body with the summary, verification and limitations.
