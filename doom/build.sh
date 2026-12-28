#!/bin/sh
# builds public/doom/doom.wasm. only needed after changing something in this folder.
# needs git and zig (https://ziglang.org), which is only here as a C compiler
set -eu
cd "$(dirname "$0")"

fetch() {
  [ -d "build/$1" ] && return
  git init -q "build/$1"
  git -C "build/$1" fetch -q --depth 1 "https://github.com/$2" "$3"
  git -C "build/$1" checkout -q FETCH_HEAD
}
fetch engine floooh/doom-sokol 58e7d1eeff0aceecf40d0d094cfded0be60fffec
fetch chocolate chocolate-doom/chocolate-doom 17ec6052eec645601baa2f921b56a96d4aa5aa73

rm -rf build/src
mkdir -p build/src
cp build/engine/src/*.[ch] build/src
cp build/chocolate/opl/opl.h build/chocolate/opl/opl3.[ch] build/chocolate/opl/opl_queue.[ch] \
  build/chocolate/opl/wf_rom.h build/chocolate/src/i_oplmusic.c build/chocolate/src/mus2mid.[ch] \
  build/chocolate/src/midifile.[ch] build/src
(cd build/src && patch -s -p1 <../../engine.patch && rm -f *sokol* mus.h tsf.h)
cp web.c web.h opl.c build/src

cd build/src
${ZIG:-zig} cc -target wasm32-wasi -mexec-model=reactor -O2 -s -std=gnu11 -w -fno-sanitize=all \
  -DNDEBUG -include web.h -Wl,-z,stack-size=1048576 \
  -o ../../../public/doom/doom.wasm *.c

# the GPL wants the source to be where the program is
cp ../../build.sh ../../engine.patch .
cp ../engine/LICENSE ../../../public/doom/COPYING.txt
tar -czf ../../../public/doom/source.tar.gz -C .. src
