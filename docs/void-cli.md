---
title: CLI & Teams
label: CLI & Teams
description: Operate Elmofire with the unmodified void@1.22.0 CLI, the native elmo CLI, and passkey-based RBAC teams.
group: Get started
order: 20
---

Elmofire implements the Void Platform discovery document and HTTP API (`/.well-known/void-platform`), so you can drive it with the unmodified stock `void@1.22.0` CLI alongside the native `elmo` CLI.

## Connect and authenticate

```sh
export VOID_API_URL=https://api.elmofire.com
npx void connect https://api.elmofire.com
```

Running the CLI on a remote machine while approving with a passkey on your laptop? Elmofire's approval page mints a manual bearer token after passkey verification:

```sh
export VOID_API_URL=https://api.elmofire.com
export VOID_TOKEN=<token>
npx void auth status
```

## Common `void` commands

```sh
# Projects & deployments
npx void project list
npx void link
npx void status
npx void deploy

# Sealed secrets & tokens
npx void secret put API_KEY
npx void secret list
npx void token create --name ci-deploy
npx void token list

# Zero Trust, custom domains & cache
npx void zero-trust status
npx void zero-trust protect
npx void domain list
npx void purge-cache

# Observability
npx void logs
npx void requests
```

## Native `elmo` CLI commands

Use `elmo` for server operations, diagnostics, garbage collection, containers, and CI builds:

```sh
elmo serve                                     # Start control plane & edge proxy
elmo info                                      # Print discovery document (JSON)
elmo doctor                                    # Verify runtime deps & secret flags
elmo gc --dry-run                              # Preview unreferenced blob cleanup
elmo containers status                         # Inspect Firecracker runtime status
elmo containers push <proj> ./app.ext4 app.ext4
elmo builds list <proj>                        # List project CI builds
elmo builds drain <proj>                       # Drain next queued build
elmo builds cancel <proj> <build-id>           # Cancel queued/running build
elmo builds logs <proj> <build-id> --follow    # Stream SSE build logs
```

## Teams and RBAC

Invite collaborators with scoped roles (`owner`, `admin`, `developer`, `viewer`):

```sh
npx void team list
npx void team invitations
```

Every member enrolls their own WebAuthn passkey via Email OTP verification — Elmofire never stores passwords or shared team credentials.

## Next steps

- Connect an AI agent to your instance with the [MCP Server](mcp.md).
- Configure automatic webhooks and sandboxed builds in [CI Builds & Logs](ci-builds.md).
- Run [Containers on Firecracker](containers.md) from your projects.
- Review your auth and isolation boundaries in the [Security Model](security.md).
