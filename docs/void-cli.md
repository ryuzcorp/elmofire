---
title: Void CLI, Teams & Git
description: Operate Elmofire with the stock void@1.22.0 CLI, manage RBAC teams, and deploy Git branch previews.
group: Workflows
order: 4
---

Elmofire implements the Void Platform discovery and HTTP API (`/.well-known/void-platform`), so you can use the unmodified stock `void@1.22.0` CLI.

## Connecting & authentication

```sh
export VOID_API_URL=https://api.elmofire.com
npx void connect https://api.elmofire.com
```

For cross-machine setups (CLI on a remote server, browser with passkey on your laptop), Elmofire's CLI approval page automatically mints a manual CLI token after passkey approval:

```sh
export VOID_TOKEN=<token>
export VOID_API_URL=https://api.elmofire.com
npx void auth status
```

## Verified CLI commands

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

# Zero Trust, domains & cache
npx void zero-trust status
npx void zero-trust protect
npx void domain list
npx void purge-cache

# Observability
npx void logs
npx void requests
```

## Teams & RBAC

Invite collaborators with scoped roles (`owner`, `admin`, `developer`, `viewer`):

```sh
npx void team list
npx void team invitations
```

Every team member enrolls their own WebAuthn passkey via Email OTP verification — no shared credentials or passwords.

## Git & preview deployments

Elmofire supports jailed (`bubblewrap`) remote Git builds and branch preview subdomains (`*.yourdomain.com`), giving every pull request or branch its own isolated edge URL.
