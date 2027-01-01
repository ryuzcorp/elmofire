---
title: Getting Started
description: Install the elmo CLI, configure required secrets, and connect the stock void CLI in under two minutes.
group: Start
order: 1
---

Elmofire ships as a single native binary (`elmo`) written in Blood. It hosts the Void-compatible control plane, SQLite metadata store, content-addressed artifact storage, WebSocket relay, and wildcard tenant proxy.

## Install with mise

The fastest way to install `elmo` on Linux (`amd64` or `arm64`) is via [mise](https://mise.jdx.dev):

```sh
mise use -g github:ryuzcorp/elmofire
```

You can also run the prebuilt multi-arch OCI image from GHCR:

```sh
docker run --rm -p 127.0.0.1:8787:8787 \
  -e ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)" \
  -e ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)" \
  -v elmo-data:/data \
  ghcr.io/ryuzcorp/elmofire:latest
```

## Configure required secrets

Elmofire fails closed whenever its required secrets are unset:

```sh
export ELMO_INTERNAL_SECRET="$(openssl rand -hex 32)"
export ELMO_BOOTSTRAP_SECRET="$(openssl rand -hex 32)"
```

Verify your environment (BLADE binary, `bubblewrap`, Firecracker/KVM availability, and required secrets):

```sh
elmo doctor
```

## Start the control plane

```sh
elmo serve
```

By default, `elmo serve` listens on `127.0.0.1:8787` and stores state in `./data`.

## Connect the stock Void CLI

Point the stock `void@1.22.0` CLI at your Elmofire instance:

```sh
export VOID_API_URL=http://127.0.0.1:8787
npx void connect http://127.0.0.1:8787
```

Once connected, enroll your owner passkey at `/auth/bootstrap`, approve a CLI token, and check your session:

```sh
npx void auth status
npx void project list
```

## Next steps

- Learn about [Cloudflare Worker APIs](worker-apis.md) supported on BLADE
- Run [Cloudflare Containers on Firecracker](containers.md) without Docker
- Review the [fail-closed security model](security.md) before exposing an instance to the internet
