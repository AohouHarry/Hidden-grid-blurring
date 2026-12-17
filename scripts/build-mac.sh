#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=dist/隐格打码.app
build=$(mktemp -d "${TMPDIR:-/tmp}/yinge-build.XXXXXX")
app="$build/隐格打码.app"
mkdir -p dist "$app/Contents/MacOS" "$app/Contents/Resources" "$build/Yinge.iconset"
cp desktop/Info.plist "$app/Contents/Info.plist"
for size in 16 32 128 256 512; do
    sips -z "$size" "$size" icon-512.png --out "$build/Yinge.iconset/icon_${size}x${size}.png" >/dev/null
    double=$((size * 2))
    sips -z "$double" "$double" icon-512.png --out "$build/Yinge.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$build/Yinge.iconset" -o "$app/Contents/Resources/Yinge.icns"
for arch in arm64 x86_64; do
    xcrun clang -arch "$arch" -mmacosx-version-min=14.0 -fobjc-arc -Os -Wall -Werror desktop/mac.m \
      -framework Cocoa -framework ScreenCaptureKit -framework Carbon -framework Security -o "$build/$arch"
done
lipo -create "$build/arm64" "$build/x86_64" -output "$app/Contents/MacOS/Yinge"
codesign -f -s - "$app"
codesign --verify --strict "$app"
ditto "$app" "$out"
codesign --verify --strict "$out"
ditto -c -k --keepParent --norsrc "$app" dist/Yinge-macOS.zip
echo "Built $out and dist/Yinge-macOS.zip"
