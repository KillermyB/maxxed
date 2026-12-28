#!/bin/bash
# Fabrique et contrôle les archives Mac à télécharger, dans dist/ : bash macos/release.sh [--publier]
# --publier y joint l'archive Windows que GitHub a fabriquée et essayée pour ce même commit (windows.yml),
# puis crée la version GitHub v<version de package.json>. Le workflow release.yml le fait sur un tag v*.
set -euo pipefail
cd "$(dirname "$0")/.."
stop() { echo "$1" >&2; exit 1; }
case ${1:-} in ''|--publier) ;; *) stop "Option inconnue : $1" ;; esac

VERSION=$(plutil -extract version raw -o - package.json)
REPO=$(sed -n 's/^REPO=//p' install.sh)
grep -q "^MACOS=$(sed -n 's/^MACOS=//p' macos/build.sh)$" install.sh || stop "MACOS diffère entre install.sh et macos/build.sh."

if [ "${1:-}" = --publier ]; then
  [ -n "$REPO" ] || stop "REPO est vide dans install.sh."
  grep -q "\"repository\":.*$REPO" package.json || stop "Le dépôt diffère entre install.sh ($REPO) et package.json."
  [ "${GITHUB_REF_NAME:-v$VERSION}" = "v$VERSION" ] || stop "Le tag $GITHUB_REF_NAME ne correspond pas à la version $VERSION de package.json."
  [ -z "$(git status --porcelain)" ] || stop "Des changements ne sont pas dans un commit."
  if gh release view "v$VERSION" --repo "$REPO" >/dev/null 2>&1; then
    echo "La version $VERSION est déjà publiée."; exit 0
  fi
  FABRIQUE=$(gh run list --repo "$REPO" --workflow windows.yml --commit "$(git rev-parse HEAD)" --status success --limit 1 --json databaseId --jq '.[0].databaseId // empty')
  [ -n "$FABRIQUE" ] || stop "L'app Windows de ce commit n'est pas prête : https://github.com/$REPO/actions/workflows/windows.yml"
fi

TMP=$(mktemp -d)
PID=
trap '[ -z "$PID" ] || kill "$PID" 2>/dev/null || true; rm -rf "$TMP"' EXIT

# L'archive est rouverte et son moteur démarré avec le seul Node du paquet, sur une base vide.
essai() {
  local app=$TMP/$1/Maxxed.app data=$TMP/$1/donnees url=
  mkdir -p "$TMP/$1" "$data"
  ditto -x -k "$2" "$TMP/$1"
  codesign --verify --deep --strict "$app"
  if [ "$1" = x64 ] && ! arch -x86_64 /usr/bin/true 2>/dev/null; then echo "x64 : signature contrôlée, moteur non lancé (pas de Rosetta)."; return; fi
  env -i HOME="$data" TMT_DATA_DIR="$data" TMT_PORT=0 TMT_NO_SCAN=1 TMT_CLE=essai "$app/Contents/Helpers/node" "$app/Contents/Resources/app/src/server.js" > "$TMP/$1/journal" 2>&1 &
  PID=$!
  for _ in $(seq 450); do # 90 s : le premier lancement du moteur Intel passe par la traduction de Rosetta, lente sur un Mac chargé
    url=$(grep -Eo 'http://127\.0\.0\.1:[0-9]+' "$TMP/$1/journal" | head -1) && break
    sleep 0.2
  done
  if [ -z "$url" ] || ! curl -fsS -H "Maxxed-Cle: essai" "$url/api/status" >/dev/null || curl -fsS "$url/api/status" >/dev/null 2>&1 || ! curl -fsS "$url/" >/dev/null; then
    cat "$TMP/$1/journal" >&2; stop "$1 : le moteur ne démarre pas."
  fi
  kill "$PID"; wait "$PID" 2>/dev/null || true; PID=
  echo "$1 : signature et moteur contrôlés."
}

mkdir -p dist
rm -f dist/Maxxed-*.zip dist/SHA256SUMS
for arch in arm64 x64; do
  zip=Maxxed-$VERSION-$arch.zip
  bash macos/build.sh "$arch" "$TMP/paquet-$arch" >/dev/null
  ditto -c -k --keepParent --norsrc --noextattr --noacl "$TMP/paquet-$arch/Maxxed.app" "dist/$zip"
  essai "$arch" "dist/$zip"
done
archives=("Maxxed-$VERSION-arm64.zip" "Maxxed-$VERSION-x64.zip")
if [ "${1:-}" = --publier ]; then
  win=Maxxed-$VERSION-win-x64.zip
  gh run download "$FABRIQUE" --repo "$REPO" --name maxxed-windows --dir "$TMP/windows"
  (cd "$TMP/windows" && shasum -a 256 -c SHA256SUMS >/dev/null) && unzip -tq "$TMP/windows/$win" >/dev/null || stop "L'archive Windows est abîmée."
  [ "$(unzip -p "$TMP/windows/$win" Maxxed/app/package.json | plutil -extract version raw -o - -)" = "$VERSION" ] || stop "L'archive Windows n'est pas à la version $VERSION."
  cp "$TMP/windows/$win" dist/ && archives+=("$win")
  echo "win-x64 : somme et version contrôlées."
fi
(cd dist && shasum -a 256 "${archives[@]}" > SHA256SUMS && cat SHA256SUMS)

if [ "${1:-}" = --publier ]; then
  gh release create "v$VERSION" --repo "$REPO" --title "Maxxed $VERSION" --generate-notes --target "$(git rev-parse HEAD)" \
    "${archives[@]/#/dist/}" dist/SHA256SUMS
fi
