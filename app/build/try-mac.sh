#!/bin/bash
# Does with the disk image what a person does: drag it to Applications and open it, with the bare path an app gets from the Finder.
# Then it looks whether the app opened and the command works. Only for a computer that is thrown away: it writes in the home folder.
set -euxo pipefail
[ -n "${CI:-}" ]
image=$(ls "$PWD"/dist/Cairvio-mac-*.dmg); shots=$PWD/dist/shots; mkdir -p "$shots"
hdiutil attach "$image" -nobrowse -mountpoint /tmp/cairvio-image
ditto /tmp/cairvio-image/Cairvio.app /Applications/Cairvio.app
hdiutil detach /tmp/cairvio-image
codesign --verify --deep --strict --verbose=2 /Applications/Cairvio.app
app=/Applications/Cairvio.app/Contents
"$(find $app -path '*claude-agent-sdk-darwin*/claude' -type f)" --version

# opens it, and says whether it still runs and what it shows
try() {
  local name=$1; shift
  env -i HOME="$HOME" USER="$USER" SHELL=/bin/zsh TMPDIR="$TMPDIR" PATH=/usr/bin:/bin:/usr/sbin:/sbin "$app/MacOS/Cairvio" --remote-debugging-port=9333 "$@" > "$shots/$name.txt" 2>&1 &
  local pid=$! page=
  for _ in $(seq 40); do sleep 1; page=$(curl -s http://127.0.0.1:9333/json/list | grep -o 'renderer/index.html' | head -1 || true); [ -n "$page" ] && break; done
  sleep 8
  screencapture -x "$shots/$name.png" || true
  cat "$shots/$name.txt"
  kill -0 $pid
  [ -n "$page" ]
  node build/what-shows.mjs 9333
  kill $pid; wait $pid || true
}
try practice --demo
try real
[ ! -e "$HOME/Library/Application Support/cairvio-app/didnt-start.txt" ]
# a new terminal finds the command
env -i HOME="$HOME" /bin/zsh -lc 'command -v cairvio && cairvio --version'
# thrown away, it holds nobody
mv /Applications/Cairvio.app /tmp/gone.app
echo '{}' | env -i HOME="$HOME" /bin/zsh -lc 'cairvio stop-points --everywhere --tool'
