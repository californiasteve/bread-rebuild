#!/bin/bash
# Copies the shared engine into the WordPress plugin and the standalone app, then builds zip files.
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
ENGINE="$ROOT/engine"
PLUGIN="$ROOT/wordpress/loaf-meeting-list"
APP="$ROOT/standalone"
DIST="$ROOT/dist"
copy_engine() {
  local dest="$1"
  rm -rf "$dest"; mkdir -p "$dest"
  cp -r "$ENGINE/vendor" "$ENGINE/fonts" "$dest/"
  cp "$ENGINE"/*.js "$ENGINE"/*.css "$ENGINE"/*.json "$ENGINE"/wheelchair.png "$dest/"
}
copy_engine "$PLUGIN/assets/engine"
[ -d "$APP" ] && copy_engine "$APP/engine"
mkdir -p "$DIST"
rm -f "$DIST"/*.zip
(cd "$ROOT/wordpress" && zip -qr "$DIST/loaf-meeting-list.zip" loaf-meeting-list -x '*.DS_Store')
[ -d "$APP" ] && (cd "$ROOT" && zip -qr "$DIST/loaf-standalone.zip" standalone -x '*.DS_Store' 'standalone/config.local.json')
ls -la "$DIST"
