---
name: add-api-endpoint
description: Add or change a GameHub Core or Ingest application programming interface (API) endpoint, including client integration and tests.
---

# Add a GameHub endpoint

Read the [backend conventions](../../../docs/agents/backend.md) and the tenant
requirements in [the project guide](../../../AGENTS.md#project-boundaries).
Check the neighboring actions for the correct route and authorization policy.

| Responsibility | Controller |
| --- | --- |
| Unified library, matching, enrichment and sync | Core `LibraryController` |
| Provider retrieval | Ingest `RetrieveController` |
| Data export for Core sync | Ingest `ExportController` |
| Raw platform records | Ingest platform-specific `IngestControllerBase` subclasses |

## Implement the action

- Include the request method, route and purpose in the `/// <summary>` comment.
- Bind optional query values with `[FromQuery]` and nullable defaults. Use a typed
  `[FromBody]` record for payloads. Derive ownership from trusted authentication.
- Use asynchronous database calls and structured `ILogger` fields. Never log tokens,
  credentials or raw request bodies.
- Match existing response types. Use a named response model for complex contracts.

## Connect the frontend when needed

Read the [frontend conventions](../../../docs/agents/frontend.md). Match the TypeScript
contract in `frontend/types/` to the serialized response, with PascalCase type names
and camelCase properties. For authenticated Core calls use the existing helpers.

- Browser components call [fetchAuthenticated](../../../frontend/lib/authenticated-fetch.ts)
  with the same-origin `/api/core/...` route. The server handles session cookies.
- Server components use [fetchCoreApi](../../../frontend/lib/core-api.ts).
  Keep internal Core-to-Ingest credentials and tenant delegation on the server.

## Verify

Add coverage in `tests/GameHub.Tests/` using `MethodName_Scenario_ExpectedResult`.
Include authorization and isolation cases for tenant-owned data. Follow the
[GameHub checks](../../../docs/agents/dev-env.md#checks-by-scope) for the affected
services, frontend contracts and session boundaries.
