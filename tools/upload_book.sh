#!/usr/bin/env bash
# 책 파일을 Supabase의 공개되지 않는 보관함에 올린다. 지은이 열쇠가 있어야 한다.
# 쓰는 법: AL_KEY=<지은이 열쇠> bash tools/upload_book.sh book-local
# 본문 자료(book.json)를 마지막에 올린다. 그때 판이 바뀌어, 독자 브라우저가 보관해 둔 책을 새로 받는다.
set -euo pipefail
DIR="${1:-book-local}"
: "${AL_KEY:?AL_KEY에 지은이 열쇠를 넣어 주십시오}"
URL="$(grep -o "https://[a-z0-9]*\.supabase\.co" js/config.js | head -1)/functions/v1/book"
put() { curl -sS --fail-with-body --retry 2 -X PUT "$URL?path=$1" -H "x-al-key: $AL_KEY" --data-binary @"$2" >/dev/null && echo "올림 $1"; }
for f in "$DIR"/img/*.webp; do put "img/$(basename "$f")" "$f"; done
put book.pdf "$DIR/book.pdf"
put book.json "$DIR/book.json"
