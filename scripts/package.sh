#!/usr/bin/env bash
# Packs bin/elmo + ui/dist/client into dist/elmo-<version>-linux-<arch>.tar.gz.
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(bin/elmo --version | awk '{print $2}')
case $(uname -m) in
    x86_64) arch=amd64 ;;
    aarch64) arch=arm64 ;;
    *) echo "unsupported arch: $(uname -m)" >&2; exit 1 ;;
esac

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

cp bin/elmo LICENSE README.md "$stage/"
if [[ -d ui/dist/client ]]; then
    mkdir -p "$stage/ui/dist"
    cp -r ui/dist/client "$stage/ui/dist/client"
fi

mkdir -p dist
name="elmo-${version}-linux-${arch}.tar.gz"
tar -C "$stage" --owner=0 --group=0 --mode=u+rwX,go+rX,go-w -czf "dist/$name" .
(cd dist && sha256sum "$name" >"SHA256SUMS-${arch}")
echo "dist/$name"
