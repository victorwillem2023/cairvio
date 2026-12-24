#!/usr/bin/env bash
# Makes the pictures of the README and the guides again, from the window in its practice mode: nothing real is opened or shown.
#   bash scripts/readme-pictures/make.sh
# On Linux, with Xvfb, ffmpeg, Python with Pillow, and Playwright where Node finds it (npm install --no-save playwright). Takes about five minutes.
# Look at every picture afterwards: a button with another name stops this script, but a changed screen doesn't.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); repo=$(cd "$here/../.." && pwd); to="$repo/docs/assets"
work=$(mktemp -d); export DISPLAY=:${PICTURES_SCREEN:-78} PICTURES_PORT=${PICTURES_PORT:-9344}
window= ; screen=
close() { [ -z "$window" ] || kill "$window" 2>/dev/null || true; window=; }
trap 'close; [ -z "$screen" ] || kill "$screen" 2>/dev/null || true; rm -rf "$work"' EXIT

(cd "$repo/app" && npx electron-vite build --logLevel error >/dev/null 2>&1)
Xvfb "$DISPLAY" -screen 0 2040x1320x24 >/dev/null 2>&1 & screen=$!
sleep 1
play() { # each one in a fresh practice project
  close; sleep 1; mkdir "$work/$1"
  (cd "$repo/app" && NODE_ENV= CAIRVIO_PRACTICE="$work/$1" exec node_modules/electron/dist/electron . --demo --no-sandbox --force-device-scale-factor=1.5 --remote-debugging-port="$PICTURES_PORT") >/dev/null 2>&1 & window=$!
  sleep 8; node "$here/record.mjs" "$1" "$work"
}
play card; play studio; play game; play content; play stills; close

film() { python3 "$here/draw.py" "$work/$1" "$to/$2.webp" "${@:3}"; }
film card app-card board:started:1.3 started:plan:2.2 plan:plan2:1.5 plan2:yes:1.5 yes:mayit:2 mayit:no:1.4 no:app:3.5 app+0.6:opened:1.3 opened:differs:9 differs:takeout:1.4 takeout:ready:11 ready:proofend:1.35 done:end:1.6
film card app-point beside:sent:1.2 sent:bigger:1.6 bigger:done:0.9
film studio app-studio studio:sent:1.3 sent:three:4 three:one:1.5 one:loaded:2 loaded:rise:1.35 rise:end:1
film game app-game title:hopped:1 hopped:light:2.6 light:floated:1 floated:playing:1.4 playing:found:3.5 found:end:1.2
film content app-video studio:sent:1.4 sent:three:3 three:one:1.4 one:loaded:2 loaded:end:1.3

still() { ffmpeg -y -loglevel error "${@:3}" -frames:v 1 -vf "$2scale=1400:-1:flags=lanczos" -c:v libwebp -quality 88 "$to/$1.webp"; }
proof=$(python3 -c "import json,subprocess,sys; n=sys.argv[1]; b=float(subprocess.check_output(['ffprobe','-v','error','-show_entries','format=start_time','-of','csv=p=0',n+'.mkv'])); print(next(e['t'] for e in json.load(open(n+'.json')) if e.get('m')=='proofend')-b-0.5)" "$work/card")
still app-proof "" -ss "$proof" -i "$work/card.mkv"
still app-board "" -i "$work/board.png"
still app-architecture "crop=1660:830:380:0," -i "$work/architecture.png"
still app-sprites "crop=1660:580:380:0," -i "$work/sprites.png"
# the three things you can make, all in one size
cover() { ffmpeg -y -loglevel error -i "$work/$2.png" -frames:v 1 -vf "crop=$3,scale=800:450:flags=lanczos" -c:v libwebp -quality 88 "$to/cover-$1.webp"; }
cover apps beside 1375:773:665:345
cover games hop 1375:773:665:330
cover content video 706:397:468:99
still app-timeline "" -i "$work/video.png"
still app-music "" -i "$work/music.png"
still app-parts "crop=880:352:395:257," -i "$work/parts.png"
still app-general "crop=1190:350:740:90," -i "$work/general.png"
still app-agents "crop=1190:585:740:90," -i "$work/agents.png"
still app-checks "crop=1190:735:740:90," -i "$work/checks.png"
still app-extras "crop=1190:850:740:85," -i "$work/extras.png"
still app-tools "crop=1190:640:740:630," -i "$work/plugins.png"
node "$here/guides.mjs" "$to" "$work"
ls -l "$to"
