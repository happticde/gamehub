# Prepare the MCP server

Add [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) connections to a running
GameHub installation. Remote login and library access are **off by default**. Prepare the
server first. To [enable remote clients](#enable-remote-clients), use a published release
that supports remote access (0.6.0 or later).

## Before setup

Starting from scratch? [Install GameHub](installation.md), [configure HTTPS](deployment.md)
and [set up provider sign-in](authentication.md) first.

Your browser must already sign in through an external [OpenID Connect provider](https://openid.net/specs/openid-connect-core-1_0.html)
at the public HTTPS GameHub origin, with secure cookies. Preserve the existing provider settings,
account admission, guarded multi-user switch, project name and volumes. This setup changes none of them.
Caddy may run on another server; its existing connection to Frontend must be restricted to that
proxy over a trusted private network or encrypted tunnel. Secure that website connection first.

### Get the setup files

Choose the handbook version that matches your installed release. For example, use the
0.6.0 handbook with `GAMEHUB_VERSION=v0.6.0`. Keep the same installation folder and
Compose project name so the services continue using your existing data volumes.
If your browser displays a file as text, use **Save as** and keep the filename shown below.

| File | Where it goes |
| --- | --- |
| [compose.yaml](../../docker-compose.images.yml) | Base file for published images on the GameHub host. This is the file from the initial installation, also called `docker-compose.images.yml` in the release archive. |
| [compose.mcp.yaml](../../compose.mcp.yaml) | Save beside the base file on the GameHub host. It adds the managed storage and setup service settings. |
| [Caddyfile.mcp](../../deploy/Caddyfile.mcp) | Site example for the Caddy host. [Adapt it](#update-the-existing-caddy-site) after checking readiness. |

**Already running published images?** Keep your existing `compose.yaml`. If it lacks the
`mcp-setup` service, compare it with the download and merge the changes while preserving
your custom settings. Save the two Compose files under the exact names shown above.

**Building from source?** Your checkout already contains the files you need. Use
`docker-compose.yml` in place of `compose.yaml` in every command below. Keep
`compose.mcp.yaml` alongside it and use `deploy/Caddyfile.mcp` for the proxy.
If you use the published images directly from the checkout, use `docker-compose.images.yml`
as the base instead.

Only explicit enablement and your existing canonical public origin are new setup inputs. Keep
that origin byte-for-byte consistent with `GAMEHUB_PUBLIC_ORIGIN` and your working provider callback;
for example `https://games.example.com`, without a trailing slash. A non-default HTTPS port belongs
to the origin. Setup never reads or writes environment files. No secret value belongs in a command,
Compose addition or Caddy file.

## Prepare state, then deploy

Run these commands from your installation folder. Keep your usual `-p PROJECT` option
if you use one. Replace the example origin with your own. For a source build, add
`--build` after `run` to build the setup image.

```bash
docker compose -f compose.yaml -f compose.mcp.yaml run --rm --no-deps mcp-setup \
  --enable --public-origin https://games.example.com
```

Expected setup output is `{"Code":"ready","DaysRemaining":...}` and exit status `0`.
The short-lived setup runs as root only to assign the existing Core and Frontend service owners.
It prepares two private named volumes without starting Core, changing Caddy or contacting a provider.
Repeating the same command validates and reuses the existing identities. A different origin,
partial state or damaged initialized storage fails instead of replacing keys.

Review the addition, then recreate Core and Frontend through your normal deployment process:

```bash
docker compose -f compose.yaml -f compose.mcp.yaml up -d core frontend
docker compose -f compose.yaml -f compose.mcp.yaml exec frontend node scripts/mcp-readiness.mjs
```

Source deployments add their normal `--build` to `up`. The addition enables managed wiring in both
services; it leaves remote transport and the existing multi-user/account-admission choice alone.
Readiness exits `0` with `code: ready` when provider prerequisites, origin, private state and both
generated service credentials/generation agree with running Core. It is not a public Caddy,
provider-availability or native-client acceptance test. Never print private state or a merged
configuration containing your existing deployment secrets as a diagnostic shortcut.

## Update the existing Caddy site

Use [Caddyfile.mcp](../../deploy/Caddyfile.mcp) as the site definition. Replace
`games.example.com` in both the site address and `header_up Host`, and replace
`FRONTEND_PRIVATE_ADDRESS:3000` with the existing protected Frontend upstream. Preserve any existing
upstream transport/timeouts required by your protected connection. A non-default public port must
also appear in the canonical upstream Host. Caddy supplies normal public certificates; no new
private certificate authority, OpenSSL commands, copied trust file or MCP credential is needed.

The site blocks private consent and readiness paths, strips incoming internal proof headers and
keeps the existing Frontend destination. Frontend independently denies private/unknown protocol
routes, including trailing-slash/subpath variants. Core requires generated transport proof before
restoring the canonical HTTPS context; the separate consent credential and signed browser owner
remain mandatory. Native Node requests use the internal Host, so a manually copied public Host
header is not the service-trust mechanism.

Validate and reload Caddy using your existing service procedure, for example on the proxy server:

```bash
caddy validate --config /etc/caddy/Caddyfile
caddy reload --config /etc/caddy/Caddyfile
```

Keep access logs disabled for this site; protocol queries, codes, authorization headers and bodies
must not enter request logs. See the official
[Caddy reverse-proxy reference](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).
After the explicit deployment/reload, check your usual browser library and provider sign-in.
`/mcp/verify` should lead through normal sign-in. Public `/connect/verify`, its subpaths,
`/connect/authorize/consent` and `/internal/mcp/readiness` must return `404`. Check that
`POST /mcp` and `GET /connect/authorize` also return `404` before opting in. The existing
Docker client keeps its device login and separate `/api` resource.

## Enable remote clients

Use the matching release's Frontend and Compose addition **before** reloading the new site
on an upgrade. Retire the isolated acceptance configuration and its temporary switch.
The new site sends the exact remote routes to Frontend. Older sites block them at Caddy.
Keep Core private. Allow Core to retrieve the two public
[client metadata documents](https://github.com/happticde/gamehub/blob/main/docs/mcp-minimal-setup-contract.md#native-clients-and-registration-decision)
over HTTPS for new logins. GameHub accepts only the native Codex and Hermes profiles.

After readiness and the disabled checks pass, set `GAMEHUB_MCP_REMOTE_ENABLED=true`
in your deployment process when recreating Frontend. For a one-time deployment run:

```bash
GAMEHUB_MCP_REMOTE_ENABLED=true docker compose -f compose.yaml -f compose.mcp.yaml up -d --no-deps frontend
docker compose -f compose.yaml -f compose.mcp.yaml exec frontend node scripts/mcp-readiness.mjs
curl -i -X POST https://games.example.com/mcp
```

Use your own origin. Repeat the setting on every Frontend recreation. Only the exact value
`true` enables remote access. No additional keys, ports or setup command are needed.

| Public check | Expected result |
| --- | --- |
| Unauthenticated `POST /mcp` | `401` with a `WWW-Authenticate` challenge for your origin's `/.well-known/oauth-protected-resource/mcp` and `library:read` |
| `GET /mcp` | `405` because the server uses a stateless transport |
| `GET /.well-known/oauth-authorization-server` | `200` with your origin followed by `/` as issuer |
| `GET /.well-known/oauth-protected-resource/mcp` | `200` with your origin followed by `/mcp` as resource |
| `/mcp/`, `/connect/verify`, `/connect/authorize/consent`, `/internal/mcp/readiness` | `404` for reads and submissions, even after enablement |

If a private path responds differently, close access and check the active site and upstream.
If the transport still returns `404`, check the release, site and Frontend setting. A `ready`
report checks the service pairing only. Verify browser sign-in, then follow the
[native client guide](mcp.md#connect-remotely) with each client.

### Turn off remote access

Revoke unwanted connections under **Admin → Security**. Repeat the deployment command
with `GAMEHUB_MCP_REMOTE_ENABLED=false`. Check for `404` on both remote entry points
and confirm the browser library still works. Pending remote approvals can no longer be
submitted. Discovery, device login and shared token and revocation endpoints remain
available. Disabling access preserves grants, so existing connections may work again
after re-enabling. Keep the database and both managed volumes.

## Diagnose readiness

The command prints one bounded code and concrete fix, with no keys, paths, accounts or tokens.

| Code | Action |
| --- | --- |
| `disabled` | Include the MCP addition for both service deployments after setup. |
| `managed_storage_invalid` | Check the matching mounted volume and owner. Initialize only fresh storage; restore a consistent backup for an initialized installation. |
| `configuration_conflict` | After verified adoption, remove the old MCP override. Keep provider settings intact. |
| `provider_prerequisites` | Restore working provider sign-in, secure cookies and complete existing browser configuration. |
| `origin_mismatch` | Match setup's canonical origin to the working public origin/provider callback. |
| `invalid_core_destination` | Restore the existing private `CORE_URL` origin; do not use a public proxy or a URL path. |
| `core_unavailable` | Check Core health, service networking, matching image version and inclusion of the addition. |
| `pairing_rejected` | Recreate both services with their matching state volumes. Never regenerate initialized stores to hide a mismatch. |
| `renewal_due` | Run the supported key renewal, then recheck. |
| `managed_storage_unavailable` | Inspect Core storage permissions or restore a matching database/key backup. |

## Persistence, upgrades and disabling

The project-scoped `mcp_core_state` volume contains Core's private keys and persistent protection
ring. Core mounts it read-write as `1654:1654`. The separate `mcp_frontend_state` contains only its
paired configuration/credentials, mounted read-only as `1001:1001`. Private directories use `0700`,
files `0600`. Frontend never mounts Core certificates. Both survive ordinary service recreation.
Back up both volumes and the existing Core database consistently, with encrypted, restricted
backups. Missing keys cannot be repaired by restoring only the database.

Upgrade all matching images/files together, keep the same project/volumes, recreate the services,
and rerun readiness. Repeated setup is optional validation, never an automatic key reset.
Key renewal runs automatically while Core is up; explicit maintenance uses:

```bash
docker compose -f compose.yaml -f compose.mcp.yaml exec core dotnet GameHub.Core.dll mcp-keys check
docker compose -f compose.yaml -f compose.mcp.yaml exec core dotnet GameHub.Core.dll mcp-keys renew
```

Core detects offline renewal on its next hourly check or normal restart. Retained decryptors
preserve grants across supported renewal/recreation. For retention limits, expiry during prolonged
downtime and recovery, see the
[managed-key reference](https://github.com/happticde/gamehub/blob/main/docs/mcp-managed-keys.md).

To disable managed MCP, recreate Core and Frontend using only the original base file and remove
the optional Caddy protocol exposure. Keep both state volumes and the database. Browser/provider
settings remain as before. Do not run `down -v` or delete initialized keys. Re-enabling uses the
same addition/state and readiness check; disabling is not revocation, so explicitly revoke unwanted
connections before disabling if they must remain unusable after re-enablement.

## Existing manual installations

Keep the legacy path until scheduled migration. Stop Core and Frontend, preserve rollback files,
and take a consistent database/certificate/ring backup. The same setup service supports
`--adopt-existing /run/legacy/import.json` with explicit read-only legacy mounts and the private
descriptor documented in the
[managed-key adoption reference](https://github.com/happticde/gamehub/blob/main/docs/mcp-managed-keys.md#adopting-a-manual-installation).
Those one-time mounts are the migration exception to the fresh setup budget. Never paste keys
into command arguments, edit environment files with a generator or initialize over existing state.

After verified import, replace the legacy MCP override with `compose.mcp.yaml`, retaining every
existing provider/database setting. Remove conflicting legacy MCP environment entries from your
deployment override; the generator does not edit them. Use the Frontend-only Caddy site and verify
readiness, browser access and an existing connection before removing the old Core HTTPS listener,
aliases and trust mounts. Retain legacy private files through your tested rollback window.
No database migration, account provisioning or automatic connection revocation is part of setup.
Merge, product release, documentation publication and actual deployment remain operator actions.
