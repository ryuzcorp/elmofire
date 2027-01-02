# syntax=docker/dockerfile:1.7
# Built following https://mise.jdx.dev/mise-cookbook/docker.html (binary copy pattern).

FROM ubuntu:24.04 AS builder

COPY --from=ghcr.io/jdx/mise:2026.12.23 /usr/local/bin/mise /usr/local/bin/mise

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        ca-certificates \
        clang \
        curl \
        git \
        lld \
    && rm -rf /var/lib/apt/lists/*

ENV MISE_DATA_DIR="/mise"
ENV MISE_CONFIG_DIR="/mise"
ENV MISE_CACHE_DIR="/mise/cache"
ENV PATH="/mise/shims:$PATH"

WORKDIR /app

COPY .mise.toml ./
RUN mise trust && mise install && mise use -g node@24

COPY ui/package.json ui/nub.jsonc ui/nub.lock ui/tsconfig.json ui/vite.config.ts ./ui/
COPY ui/src ./ui/src
RUN cd ui && nub install && nub run build

COPY workspace.blood package.lock ./
COPY migrations ./migrations
COPY scripts/build.sh ./scripts/build.sh
COPY pkg ./pkg
RUN ./scripts/build.sh

FROM ubuntu:24.04 AS runtime

ARG TARGETARCH
ARG BLADE_VERSION=0.1.0-beta.24

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        bubblewrap \
        ca-certificates \
        curl \
    && rm -rf /var/lib/apt/lists/* \
    && case "${TARGETARCH}" in \
        amd64) sha256="f7f9886729704969f48aaee54f68ff32f976665ee755458c333607a2dd5f7fe7" ;; \
        arm64) sha256="64a2f7024978bc961f27fc4332cc9bbf32952761ee3021e500d98285831296be" ;; \
        *) echo "unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;; \
    esac \
    && tmp="$(mktemp -d)" \
    && curl -fsSL -o "${tmp}/blade.tar.gz" "https://github.com/ryuzcorp/blade/releases/download/v${BLADE_VERSION}/blade-${BLADE_VERSION}-linux-${TARGETARCH}.tar.gz" \
    && echo "${sha256}  ${tmp}/blade.tar.gz" | sha256sum -c - \
    && tar -xzf "${tmp}/blade.tar.gz" -C "${tmp}" \
    && install -m 0755 "${tmp}/blade" /usr/local/bin/blade \
    && rm -rf "${tmp}"

COPY --from=builder /app/bin/elmo /usr/local/bin/elmo
COPY --from=builder /app/ui/dist/client /srv/elmo/ui/dist/client
COPY LICENSE README.md /srv/elmo/

ENV ELMO_DATA_DIR="/data"
ENV ELMO_UI_DIR="/srv/elmo/ui"
ENV ELMO_PORT="8787"
ENV ELMO_BLADE_BIN="/usr/local/bin/blade"

VOLUME ["/data"]
EXPOSE 8787

ENTRYPOINT ["elmo"]
CMD ["serve"]
