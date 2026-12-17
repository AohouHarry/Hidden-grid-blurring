#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=$(mktemp -d "${TMPDIR:-/tmp}/yinge-mac-tests.XXXXXX")
xcrun clang -mmacosx-version-min=14.0 -fobjc-arc -O1 -DYG_TEST desktop/mac.m \
  -framework Cocoa -framework Carbon -framework ScreenCaptureKit -framework Security -o "$build/check"
"$build/check" "$@"
