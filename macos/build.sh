#!/bin/bash
# Fabrique Maxxed.app, Node inclus : bash macos/build.sh [arm64|x64] [dossier de sortie, depuis la racine]
# Sans argument : pour ce Mac, dans build/.
set -euo pipefail
cd "$(dirname "$0")/.."

# Node LTS active. Pour en changer : sommes de https://nodejs.org/dist/v<version>/SHASUMS256.txt,
# et macOS minimal d'après le BUILDING.md de cette version (à reporter dans install.sh).
NODE=26.15.1
SHA_arm64=6c0bb15defe2f5ce840456c1fbb47a9e53a5783ae6a6da0014b73bb81f0d2d20
SHA_x64=ebe87985d5839d0a8e44eadaab59b7beb8c06e5f76edd492c3f00c4859311fc9
MACOS=13.5

[ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] && MOI=arm64 || MOI=x64
ARCH=${1:-$MOI}
case $ARCH in
  arm64) SHA=$SHA_arm64 CIBLE=arm64 ;;
  x64) SHA=$SHA_x64 CIBLE=x86_64 ;;
  *) echo "Architecture inconnue : $ARCH (arm64 ou x64)" >&2; exit 2 ;;
esac
VERSION=$(plutil -extract version raw -o - package.json)
IFS=. read -r a b c <<< "$VERSION"

mkdir -p "${2:-build}" dist/cache
SORTIE=$(cd "${2:-build}" && pwd)
NOM=node-v$NODE-darwin-$ARCH
ARCHIVE=dist/cache/$NOM.tar.xz
bonne() { echo "$SHA  $1" | shasum -a 256 -c - >/dev/null 2>&1; }
if ! bonne "$ARCHIVE"; then
  echo "Téléchargement de Node $NODE ($ARCH)" >&2
  curl -fsSL --retry 3 -o "$ARCHIVE.partiel" "https://nodejs.org/dist/v$NODE/$NOM.tar.xz"
  bonne "$ARCHIVE.partiel" || { rm -f "$ARCHIVE.partiel"; echo "Archive de Node refusée : somme SHA-256 différente." >&2; exit 1; }
  mv "$ARCHIVE.partiel" "$ARCHIVE"
fi

# Tout est fabriqué à côté : une erreur ne casse pas l'app en place.
TMP=$(mktemp -d "$SORTIE/.fabrique.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
C=$TMP/Maxxed.app/Contents
mkdir -p "$C/MacOS" "$C/Helpers" "$C/Resources/app" "$C/Resources/licences"
swiftc -O -swift-version 5 -target "$CIBLE-apple-macos$MACOS" macos/main.swift -o "$C/MacOS/Maxxed"
# Le binaire garde la signature de la Node.js Foundation.
tar -xJf "$ARCHIVE" -C "$TMP" "$NOM/bin/node" "$NOM/LICENSE"
mv "$TMP/$NOM/bin/node" "$C/Helpers/node"
mv "$TMP/$NOM/LICENSE" "$C/Resources/licences/Node.txt"
cp -X LICENSE "$C/Resources/licences/Maxxed.txt"
cp -X LICENCES-TIERCES.md "$C/Resources/licences/Autres.md"
cp -RX src public data package.json "$C/Resources/app/"
cp -X macos/AppIcon.icns install.sh "$C/Resources/"
find "$C" -name .DS_Store -delete
cat > "$C/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>ch.killermy.trackmytoken</string>
<key>CFBundleName</key><string>Maxxed</string>
<key>CFBundleExecutable</key><string>Maxxed</string>
<key>CFBundleIconFile</key><string>AppIcon</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleDevelopmentRegion</key><string>fr</string>
<key>CFBundleLocalizations</key><array><string>fr</string><string>en</string></array>
<key>CFBundleShortVersionString</key><string>$VERSION</string>
<key>CFBundleVersion</key><string>$((a * 10000 + b * 100 + c))</string>
<key>LSMinimumSystemVersion</key><string>$MACOS</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
P
codesign --force --sign - "$TMP/Maxxed.app"
codesign --verify --deep --strict "$TMP/Maxxed.app"

# Le dossier du paquet reste en place : le Dock le suit. L'identifiant ne change pas non plus : il garde les réglages de la fenêtre.
APP=$SORTIE/Maxxed.app
mkdir -p "$APP"
rm -rf "$APP/Contents"
mv "$C" "$APP/Contents"
echo "$APP"
