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

steps=() # what to do in the window, for what-shows.mjs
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
  node build/what-shows.mjs 9333 ${steps[@]+"${steps[@]}"}
  if [ "$name" = signing ]; then
    # Claude's own program waits for the answer of the browser, on a port of this computer
    local asks waits=
    asks=$(pgrep -f 'claude auth login' | head -1)
    for _ in $(seq 20); do waits=$(lsof -a -nP -p "$asks" -iTCP -sTCP:LISTEN || true); [ -n "$waits" ] && break; sleep 1; done
    echo "$waits"
    [ -n "$waits" ]
    sleep 5
    pgrep -lx Safari # the browser of the Mac did open
  fi
  screencapture -x "$shots/$name-after.png" || true
  kill $pid; wait $pid || true
}
steps=('press:To the board' 'press:Plan first' 'type:Show five routes in a city' 'press:Send' 'see:Change something first')
try plan --demo
steps=('press:Practice' 'press:Start a new project' 'press:Throw ideas around' 'see:The dreamer' 'type:A game about a lighthouse' 'press:Send' 'see:thinking along')
try board --demo
# a person gets a question from the Mac for each of these folders that a program looks in, so a start stays out of them
mkdir -p "$HOME"/{Documents,Desktop,Downloads,Music,Movies,Pictures,lookhere}
sudo fs_usage -w -f pathname > /tmp/files.txt 2>&1 &
sleep 3
steps=('press:Start a new one' 'see:Throw ideas around')
try real
sudo pkill -INT fs_usage || true; sleep 2
grep -E '(Cairvio|claude|node|git)[^/]*\.[0-9]+ *$' /tmp/files.txt > /tmp/ours.txt
wc -l /tmp/files.txt /tmp/ours.txt
# the search for projects did run, or the next line says nothing
grep -E "$HOME/lookhere.*Cairvio" /tmp/ours.txt | head -3 | grep .
# asking whether such a folder is there gives no question; opening it, or anything in it, does
asked="$HOME/(Documents|Desktop|Downloads|Music|Movies|Pictures)"
if grep -E " (open|open_nocancel|openat|opendir) .*$asked|$asked/" /tmp/ours.txt; then echo 'The start opened a folder that a Mac asks about.'; exit 1; fi
# nobody is signed in to Claude here, so the page of a new project says it and opens Claude's own page
steps=('press:Start a new one' 'see:Throw ideas around' 'see:Claude needs you to sign in first' 'press:Sign in' 'see:Finish it in your browser')
try signing
sleep 2
if pgrep -fl 'claude auth login'; then echo 'The sign-in still waits after Cairvio was closed.'; exit 1; fi
[ ! -e "$HOME/Library/Application Support/cairvio-app/didnt-start.txt" ]
# a new terminal finds the command
env -i HOME="$HOME" /bin/zsh -lc 'command -v cairvio && cairvio --version'
# thrown away, it holds nobody
mv /Applications/Cairvio.app /tmp/gone.app
echo '{}' | env -i HOME="$HOME" /bin/zsh -lc 'cairvio stop-points --everywhere --tool'
