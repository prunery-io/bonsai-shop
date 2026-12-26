#!/bin/bash
# build a pokeplatinum checkout. runs inside the cartridge platinum image.
#
# /src is the user's checkout (read only), /work a copy kept between builds, /out where the game goes.
# fetch gets /work only: it has network and runs the project's code. a build that exits 90 has made the copy.
# the copy is there because ~29000 small files crawl over a mac or windows folder share.
#
# build.sh fetch   download the project's compiler and libraries, then configure (needs network)
# build.sh <name>  build /out/<name>, offline. exits 90 when a fetch has to run first
set -euo pipefail
exec 9>/work/.lock
flock -n 9 || exit 91

mkdir -p /work/game
# by content and without dates: an older picture dropped in still gets built, and a touched file doesn't
[ "$1" = fetch ] || rsync -rlpc --delete --exclude=.git --exclude=/build --exclude=/tools/metroskrew \
  --exclude='/subprojects/libvct-*' --exclude='/subprojects/Nitro*-*' --exclude='/subprojects/yyjson-*' \
  --exclude='/subprojects/meson-*' --exclude=/subprojects/metang --exclude=/subprojects/packagecache \
  --exclude=/subprojects/.wraplock --exclude=/platinum.us/main.lsf --exclude=/src/meson.build /src/ /work/game/
cd /work/game
# a checkout that moved to other library versions needs them fetched again
want=$(cat Makefile subprojects/*.wrap | sha256sum)

if [ "$1" = fetch ]; then
  rm -f build/.cart-ready  # first, so a fetch that's cut short never looks finished
  rm -rf build tools/metroskrew subprojects/{libvct-*,Nitro*-*,yyjson-*,meson-*,metang,packagecache}
  # cart runs this without the right to change a file's owner, and tar as root fails when it can't
  export TAR_OPTIONS=--no-same-owner
  # the project's own tools expect x86's signed char, and arm's is unsigned
  export CFLAGS_FOR_BUILD=-fsigned-char CXXFLAGS_FOR_BUILD=-fsigned-char
  make configure
  echo "$want" > build/.cart-ready
  exit
fi

[ "$(cat build/.cart-ready 2>/dev/null)" = "$want" ] || exit 90
# configure wrote these two into the copy, from main.lsf.in. this redoes them if that file changed
make platinum.us/main.lsf src/meson.build
ninja -C build pokeplatinum.us.nds
cp build/pokeplatinum.us.nds "/out/$1.part"
mv "/out/$1.part" "/out/$1"
