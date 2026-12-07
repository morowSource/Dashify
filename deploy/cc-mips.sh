#!/bin/bash
out=()
skip=0
for a in "$@"; do
  if [ "$skip" = 1 ]; then skip=0; continue; fi
  case "$a" in
    --target=*) continue ;;
    -target) skip=1; continue ;;
  esac
  out+=("$a")
done
exec zig cc -target mips-linux-musleabi "${out[@]}"
