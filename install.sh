#!/bin/bash
# Installe Maxxed, ou le met à jour :
#   curl -fsSL https://raw.githubusercontent.com/KillermyB/maxxed/main/install.sh | bash
# Pour l'essayer sans GitHub : MAXXED_BASE (adresse des versions), MAXXED_DEST (dossier d'installation), MAXXED_OUVRIR=non.
# En anglais : MAXXED_LANGUE=en. Chaque phrase est écrite dans les deux langues, côte à côte ; l'app Mac lit leurs premiers mots.
# Le bouton « Installer » de l'app lance ce même fichier, avec MAXXED_APP=oui ; MAXXED_FORCER=oui remet la version déjà en place.
set -euo pipefail

REPO=KillermyB/maxxed
ID=ch.killermy.trackmytoken
MACOS=13.5

TMP= APP= FERMEE=
dit() { if [ "${MAXXED_LANGUE:-fr}" = en ]; then echo "$2"; else echo "$1"; fi; }
stop() { dit "Maxxed : $1" "Maxxed: $2" >&2; exit 1; }

# Quoi qu'il arrive pendant l'échange, l'ancienne app revient à sa place.
menage() {
  [ -n "$TMP" ] || return 0
  if [ -d "$TMP/ancienne.app" ] && [ ! -e "$APP" ]; then
    mv "$TMP/ancienne.app" "$APP" || { dit "Maxxed : l'ancienne app est gardée dans $TMP" "Maxxed: the previous app is kept in $TMP" >&2; return 0; }
  fi
  rm -rf "$TMP"
  # L'app a été fermée pour rien : elle revient à l'écran.
  if [ -n "$FERMEE" ] && [ -d "$APP" ]; then ouvrir; fi
}

# Numéro de l'app ouverte depuis CE dossier, et d'elle seule.
ouverte() { ps -axww -o pid=,comm= | awk -v c="$APP/Contents/MacOS/Maxxed" '{ p = $1; sub(/^ *[0-9]+ /, "") } $0 == c && !n++ { print p }'; }

quitter() {
  local pid
  pid=$(ouverte)
  [ -n "$pid" ] || return 0
  dit "Maxxed est ouvert : je lui demande de quitter." "Maxxed is open: asking it to quit."
  # Même demande que ⌘Q, adressée à ce programme précis.
  osascript -l JavaScript -e "ObjC.import('AppKit'); \$.NSRunningApplication.runningApplicationWithProcessIdentifier($pid).terminate" >/dev/null 2>&1 </dev/null || true
  for _ in $(seq 60); do
    if [ -z "$(ouverte)" ]; then FERMEE=oui; return 0; fi
    sleep 0.25
  done
  stop "l'app ne se ferme pas. Quitte-la (⌘Q), puis relance cette commande. Rien n'a changé." "the app won't close. Quit it (⌘Q), then run this command again. Nothing changed."
}

# Le dossier de la copie qui sert : celle qui est ouverte, sinon la dernière ouverte. La mettre à jour évite d'en poser une deuxième ailleurs.
deja() {
  local app
  { ps -axww -o comm= | sed -n 's|^\(/.*/Maxxed\.app\)/Contents/MacOS/Maxxed$|\1|p'; defaults read "$ID" emplacement 2>/dev/null || true; } | while IFS= read -r app; do
    case $app in */AppTranslocation/*|*/.Trash/*|/Volumes/*) continue ;; esac
    [ "$(plutil -extract CFBundleIdentifier raw -o - "$app/Contents/Info.plist" 2>/dev/null)" = "$ID" ] && [ -w "${app%/*}" ] || continue
    echo "${app%/*}"; break
  done
}

charger() { curl -fL --proto "$PROTO" --retry 3 --connect-timeout 20 "$@" </dev/null; }

installer() {
  [ "$(uname -s)" = Darwin ] || stop "l'app est faite pour macOS." "the app is made for macOS."
  local base=${MAXXED_BASE:-} dest=${MAXXED_DEST:-} mac arch sommes ligne somme zip version ancienne= reste
  PROTO='=https'
  if [ -n "$base" ]; then PROTO='=http,https'
  elif [ -n "$REPO" ]; then base=https://github.com/$REPO/releases
  else stop "le dépôt n'est pas encore choisi (REPO est vide dans install.sh)." "the repository isn't set yet (REPO is empty in install.sh)."; fi

  mac=$(sw_vers -productVersion)
  [ "$(printf '%s\n%s\n' "$MACOS" "$mac" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$MACOS" ] ||
    stop "il faut macOS $MACOS ou plus récent (ce Mac : $mac)." "macOS $MACOS or later is needed (this Mac: $mac)."
  # uname répond x86_64 dans un terminal ouvert avec Rosetta : c'est la puce qui compte.
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ] && arch=arm64 || arch=x64

  [ -n "$dest" ] || dest=$(deja) || true
  if [ -z "$dest" ]; then
    dest=/Applications
    if [ ! -d /Applications/Maxxed.app ] && [ -d "$HOME/Applications/Maxxed.app" ] || [ ! -w /Applications ]; then dest=$HOME/Applications; fi
  fi
  mkdir -p "$dest"
  dest=$(cd "$dest" && pwd -P)
  APP=$dest/Maxxed.app

  # Restes d'une installation coupée net (panne de courant).
  for reste in "$dest"/.Maxxed.??????; do
    [ -d "$reste" ] || continue
    [ -e "$APP" ] || [ ! -d "$reste/ancienne.app" ] || mv "$reste/ancienne.app" "$APP"
    [ -z "$(find "$reste" -maxdepth 0 -mmin +60)" ] || rm -rf "$reste"
  done

  sommes=$(charger -sS "$base/latest/download/SHA256SUMS") || stop "impossible de lire la dernière version. Vérifie ta connexion, puis réessaie." "can't read the latest version. Check your connection, then try again."
  ligne=$(grep -E "^[0-9a-f]{64}  Maxxed-[0-9]+\.[0-9]+\.[0-9]+-$arch\.zip$" <<< "$sommes" | head -1) || stop "pas d'app pour ce Mac ($arch) dans la dernière version." "no app for this Mac ($arch) in the latest version."
  somme=${ligne%% *} zip=${ligne##* }
  version=${zip#Maxxed-} version=${version%-"$arch".zip}

  if [ -d "$APP" ]; then
    ancienne=$(plutil -extract CFBundleShortVersionString raw -o - "$APP/Contents/Info.plist" 2>/dev/null) || ancienne=
    if [ "${MAXXED_FORCER:-non}" != oui ] && [ "$ancienne" = "$version" ] && codesign --verify --deep --strict "$APP" 2>/dev/null; then
      dit "Maxxed $version est déjà à jour." "Maxxed $version is already up to date."
      autres
      ouvrir
      return
    fi
  fi

  # Le bouton de l'app n'est là que pour avancer : il ne remet jamais une version plus ancienne.
  if [ -n "${MAXXED_APP:-}" ] && [ -n "$ancienne" ] && [ "$ancienne" != "$version" ] && [ "$(printf '%s\n%s\n' "$ancienne" "$version" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)" = "$ancienne" ]; then
    stop "la version proposée ($version) est plus ancienne que la tienne ($ancienne). Rien n'a changé." "the offered version ($version) is older than yours ($ancienne). Nothing changed."
  fi

  # Dans le dossier d'arrivée : l'échange se réduit à deux renommages.
  TMP=$(mktemp -d "$dest/.Maxxed.XXXXXX" 2>/dev/null) || stop "impossible d'écrire dans $dest." "can't write to $dest."
  trap menage EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM HUP
  dit "Téléchargement de Maxxed $version ($arch)" "Downloading Maxxed $version ($arch)"
  charger --progress-bar -o "$TMP/$zip" "$base/download/v$version/$zip" || stop "téléchargement interrompu. Rien n'a changé, réessaie." "download interrupted. Nothing changed, try again."
  [ "$(shasum -a 256 "$TMP/$zip" | cut -d' ' -f1)" = "$somme" ] || stop "fichier refusé, sa somme SHA-256 est différente. Rien n'a changé, réessaie." "file rejected, its SHA-256 checksum doesn't match. Nothing changed, try again."
  ditto -x -k "$TMP/$zip" "$TMP" && codesign --verify --deep --strict "$TMP/Maxxed.app" || stop "archive abîmée. Rien n'a changé." "damaged archive. Nothing changed."
  # Le bon nom sur une autre app, ou sur une version qui a déjà servi : refusé aussi.
  for ligne in "CFBundleIdentifier $ID" "CFBundleShortVersionString $version"; do
    [ "$(plutil -extract "${ligne% *}" raw -o - "$TMP/Maxxed.app/Contents/Info.plist" 2>/dev/null)" = "${ligne#* }" ] || stop "cette archive ne contient pas Maxxed $version. Rien n'a changé." "this archive doesn't contain Maxxed $version. Nothing changed."
  done

  quitter
  if [ -e "$APP" ]; then
    mv "$APP" "$TMP/ancienne.app" || stop "macOS refuse de remplacer l'app. Autorise $([ -n "${MAXXED_APP:-}" ] && echo Maxxed || echo 'ton terminal') dans Réglages Système > Confidentialité et sécurité > Gestion des apps, puis réessaie." "macOS won't let the app be replaced. Allow $([ -n "${MAXXED_APP:-}" ] && echo Maxxed || echo 'your terminal') in System Settings > Privacy & Security > App Management, then try again."
  fi
  mv "$TMP/Maxxed.app" "$APP" || stop "impossible d'installer l'app dans $dest." "can't install the app in $dest."
  FERMEE=; menage; TMP=

  if [ -z "$ancienne" ] || [ "$ancienne" = "$version" ]; then dit "Maxxed $version est installé dans $dest." "Maxxed $version is installed in $dest."
  else dit "Maxxed est passé de $ancienne à $version." "Maxxed went from $ancienne to $version."; fi
  autres
  ouvrir
}

# Une deuxième copie resterait à une vieille version, et Spotlight pourrait l'ouvrir. Le bouton de l'app n'en parle pas.
autres() {
  local a
  [ -z "${MAXXED_APP:-}" ] || return 0
  for a in /Applications/Maxxed.app "$HOME/Applications/Maxxed.app"; do
    [ ! -d "$a" ] || [ "$a" -ef "$APP" ] || dit "Une autre copie de Maxxed est restée dans ${a%/*}. Tu peux la mettre à la corbeille." "Another copy of Maxxed is still in ${a%/*}. You can move it to the Trash."
  done
}

ouvrir() { [ "${MAXXED_OUVRIR:-oui}" = non ] || open "$APP" </dev/null || dit "Ouvre Maxxed depuis $APP" "Open Maxxed from $APP"; }

# Dernière ligne : un script reçu à moitié ne fait rien.
installer
