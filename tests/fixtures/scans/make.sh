#!/bin/bash
# Makes the scans from the held-out texts. Needs Chrome, poppler and ImageMagick 6. Run it only to change the pictures:
# the recorded error rates belong to exactly these files.
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

page() { # language, font
  python3 - "$1" "$2" "$work" <<'P'
import html, re, sys
language, font, work = sys.argv[1:]
text = '\n\n'.join(re.sub(r'⟦[^|⟧]*\|([^⟧]*)⟧', r'\1', open(f'../heldout/{language}-{n}.txt').read()).strip() for n in (1, 2))
style = f'@page{{size:A4;margin:20mm}}body{{font:10.5pt/1.4 "{font}";white-space:pre-wrap;margin:0}}'
open(f'{work}/{language}.html', 'w').write(f'<!doctype html><meta charset=utf-8><style>{style}</style>' + html.escape(text))
P
  google-chrome --headless=new --no-pdf-header-footer --user-data-dir="$work/$1" --print-to-pdf="$work/$1.pdf" "$work/$1.html" 2>/dev/null
  pdftoppm -gray -r 200 -f 1 -l 1 -singlefile "$work/$1.pdf" "$work/$1"
  local p="$work/$1.pgm" w h
  w=$(identify -format %w "$p") h=$(identify -format %h "$p")
  local end=(-seed 7 -attenuate 0.12 +noise Gaussian -strip -quality 62)
  convert "$p" -blur 0x0.6 "${end[@]}" "$1-clean.jpg"
  convert "$p" -background white -rotate -4 -blur 0x0.6 "${end[@]}" "$1-skewed.jpg"
  convert "$p" -blur 0x0.8 +level 52%,74% "${end[@]}" "$1-pale.jpg"
  convert "$p" \( -size "${w}x$h" gradient:white-gray45 \) -compose multiply -composite -virtual-pixel gray \
    -distort Perspective "0,0 60,40 $w,0 $((w - 20)),10 0,$h 10,$((h - 30)) $w,$h $((w - 70)),$((h - 60))" -blur 0x0.9 "${end[@]}" "$1-photo.jpg"
}
# Without arguments all of them, or only the languages named: make.sh de es
wanted() { [ -z "$all" ] && [[ " $chosen " != *" $1 "* ]] && return 1; return 0; }
chosen="$*" all=$([ $# = 0 ] && echo yes || true)
wanted cs && page cs Carlito &
wanted sk && page sk Caladea &
wanted en && page en 'Liberation Sans' &
wanted de && page de 'Liberation Serif' &
wanted es && page es Carlito &
wait
