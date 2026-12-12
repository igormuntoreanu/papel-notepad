#!/bin/bash
# Build the Linux binary and the Arch package inside archlinux:base-devel.
# The GitHub workflow runs this with the repository mounted at /src.
# Node is the same major version the Windows workflow uses, so `npm ci`
# sees the lockfile the way that workflow does. Arch's own nodejs package
# moves independently and has rejected this lockfile before.
set -euo pipefail

cd /src

pacman -Syu --noconfirm
pacman -S --noconfirm --needed \
  base-devel \
  curl \
  wget \
  file \
  openssl \
  pkgconf \
  rust \
  webkit2gtk-4.1 \
  gtk3 \
  librsvg \
  zstd \
  zenity \
  ca-certificates \
  xz

NODE_VERSION=24.24.0
curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" -o /tmp/node.tar.xz
tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1
node -v
npm -v
rustc -vV

export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
npm ci
npm run tauri:build
npm run package:linux

chmod -R a+rX dist-portable
find dist-portable -maxdepth 1 -type f -printf '%p %s\n'
