#!/bin/bash
# shot.sh in.svg out.png size
in=$(realpath "$1"); out=$(realpath -m "$2"); sz=$3
html=$(mktemp --suffix=.html)
echo "<html><body style='margin:0;background:transparent'><img src='file://$in' style='width:${sz}px;height:${sz}px;display:block'></body></html>" > "$html"
google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars --default-background-color=00000000 --window-size=$sz,$sz --screenshot="$out" "file://$html" >/dev/null 2>&1
rm -f "$html"
