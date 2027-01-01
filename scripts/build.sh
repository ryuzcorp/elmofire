#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

mkdir -p bin
blood pkg fetch
(cd pkg/cli && blood build --release -o ../../bin/elmo)
chmod 0755 bin/elmo
echo "bin/elmo"
