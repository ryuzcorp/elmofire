---
title: MCP Server
label: MCP Server
description: Connect AI coding agents to Elmofire over Streamable HTTP with OAuth 2.1, PKCE, and 28 scoped tools.
group: Get started
order: 30
---

# MCP Server

Connect AI coding agents directly to Elmofire over **Streamable HTTP** (`POST /mcp`) with **OAuth 2.1 + PKCE (`S256`)** and RFC 9728 discovery.

> [!IMPORTANT]
> MCP is **opt-in and disabled by default**. Set `ELMO_MCP_ENABLED=true` on your server to enable it.

When disabled, `/mcp`, `/.well-known/oauth-protected-resource*`, and `POST /oauth/register` return `404`. `/.well-known/oauth-authorization-server` also omits `registration_endpoint` and MCP scopes.

Endpoint (when enabled):

```text
https://api.elmofire.com/mcp
```

Self-hosted instances serve MCP at `${VOID_API_URL}/mcp` with discovery metadata at:

- `/.well-known/oauth-protected-resource/mcp` (RFC 9728)
- `/.well-known/oauth-authorization-server` (RFC 8414)
- `POST /oauth/register` (RFC 7591 public PKCE dynamic client registration)

## Connect your client

### Claude Code

```bash
claude mcp add --transport http elmofire https://api.elmofire.com/mcp
```

### Cursor / VS Code / MCP Inspector

Add a Streamable HTTP MCP server pointing to `https://api.elmofire.com/mcp`. Your client discovers the OAuth server automatically, registers a public PKCE client via `POST /oauth/register`, and requests a short-lived (1-hour) token scoped to `mcp:read` (or `mcp:deploy`).

## OAuth scopes

| Scope | What it allows |
| --- | --- |
| `mcp:read` | Read-only inspection, diagnostics, logs, resources, and prompts across projects you belong to. |
| `mcp:deploy` | Everything in `mcp:read`, plus 6 operational mutations (`create_project`, `cancel_deployment`, `rollback_deployment`, `add_domain`, `verify_domain`, `trigger_build`). Still requires the `developer` role per project. |

MCP tokens expire after **1 hour** and are bound to `${VOID_API_URL}/mcp` (RFC 8707). Browser cookies are never accepted on `/mcp`.

## Tools

### Read-only (`mcp:read`)

| Tool | Description |
| --- | --- |
| `list_projects` | List projects you can access. |
| `get_project` | Fetch project metadata by id or slug. |
| `diagnose_project` | Single-shot diagnostic: active deployment, latest build, recent error logs, request summaries, domains, secret names, GitHub link, zero-trust policy, usage, and Firecracker containers. |
| `get_deploy_subdomains` | List assigned platform subdomains. |
| `list_deployments` / `get_deployment` | Inspect deployment history and status. |
| `list_builds` / `get_build` | Inspect build jobs. |
| `get_build_logs` | Bounded, redacted build log output (max 32 KiB). |
| `get_runtime_logs` | Bounded, redacted runtime log entries. |
| `get_request_logs` | Recent HTTP request summaries (method, status, path, latency). |
| `get_project_usage` | Today's metered builds, requests, and AI tokens. |
| `list_domains` / `get_domain` | Custom domains and DCV verification status. |
| `list_secret_names` | Secret key names and update timestamps only (never values). |
| `get_github_link` | Connected GitHub repository and branch metadata. |
| `list_members` / `list_invitations` | Project team roles and pending invitations. |
| `get_zero_trust` | Zero-trust access policy summary. |
| `get_containers_status` | Firecracker runtime capability limits. |
| `list_project_containers` | Staged container image names, sizes, and SHA-256 digests. |
| `get_container_logs` | Bounded, redacted Firecracker container logs. |

### Operations (`mcp:deploy` + `developer` role)

| Tool | Description |
| --- | --- |
| `create_project` | Create a new project; caller becomes `owner`. |
| `cancel_deployment` | Cancel an in-flight deployment. |
| `rollback_deployment` | Instant rollback to a retained production deployment pack (refuses preview packs). |
| `add_domain` | Attach a custom domain and return HTTP/TXT DCV verification instructions. |
| `verify_domain` | Run HTTP/DNS TXT DCV verification for an attached custom domain. |
| `trigger_build` | Enqueue a CI build for the project's linked GitHub repository. |

## Resources

| URI | Description |
| --- | --- |
| `elmo://platform/status` | Platform version, domains, and Firecracker runtime status. |
| `elmo://projects` | Accessible projects list. |
| `elmo://project/{project}` | Single-shot project diagnostic snapshot. |
| `elmo://project/{project}/logs` | Bounded, redacted runtime logs. |
| `elmo://project/{project}/builds/latest/logs` | Latest build log output. |

## Prompts

| Prompt | Arguments | Description |
| --- | --- | --- |
| `diagnose_project` | `project` | Embeds live diagnostics to identify root cause and recommend next steps. |
| `review_deploy_readiness` | `project` | Pre-flight production checklist with live project state. |
| `triage_failed_build` | `project`, `build_id` | Embeds build metadata and redacted logs for targeted fixes. |

## Security model

- **Bearer-only**: ambient session cookies are rejected on `/mcp`.
- **Origin & Host allowlists**: cross-origin browser requests and invalid `Host` headers are rejected with `403`.
- **Strict membership**: MCP never auto-claims ownership of memberless projects and hides soft-deleted projects.
- **Log hygiene**: control characters are stripped, obvious token prefixes (`ef_`, `ee_`, `ghp_`, `sk-`, `Bearer `) are redacted, and outputs are capped at 32 KiB.
- **Audit trail**: every `tools/call` emits a structured JSON audit line on stderr (`event`, `userId`, `tool`, `project`, `scope`, `ok`).
- **Intentionally excluded**: reading or writing secret values, minting/renewing/revoking API tokens, hard-deleting projects, and arbitrary shell execution inside Firecracker sandboxes (use [`void/sandbox`](sandboxes.md) for per-app agent computers).

## Next steps

- Configure `ELMO_MCP_ENABLED` and rate limits in [Self-Hosting](self-hosting.md).
- Review passkey-only auth and fail-closed boundaries in the [Security Model](security.md).
- Spawn isolated sandboxes for agents with [Sandboxes](sandboxes.md) and [Agent Computers](agent-computers.md).
