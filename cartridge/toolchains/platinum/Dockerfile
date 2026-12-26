# what the pokeplatinum decompilation needs to build on linux, from its INSTALL.md, plus rsync.
# the project fetches its own compiler, which is 32-bit x86, so the i386 loader is here too. on apple
# silicon the image itself is arm64: only the compiler gets emulated, and the ~14000 small steps don't
FROM debian@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979
RUN dpkg --add-architecture i386 && apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      bison flex g++ gcc-arm-none-eabi git make ninja-build pkg-config wget python3 xz-utils nasm \
      libc6:i386 libpng-dev ca-certificates rsync \
    && rm -rf /var/lib/apt/lists/*
COPY build.sh /build.sh
WORKDIR /work
