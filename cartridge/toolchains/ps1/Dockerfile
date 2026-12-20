# official PSn00bSDK 0.24 + its mipsel-none-elf gcc. both ship as x86_64 linux only,
# so the image is amd64 and runs under rosetta on apple silicon. it doubles as the
# tools image for rip and grab (python, pillow, numpy, ndspy, 7zip, xorriso, ffmpeg).
# every download is pinned: base image by digest, zips and the wheel by sha256.
FROM --platform=linux/amd64 ubuntu@sha256:168a88cc61bdd95c8f871e3903d4e0a525e340c2b28a70dadd6d1503ecc7c391
ARG V=0.24
ARG GCC=12.3.0
ARG GCC_SHA=228f031a25cf2687d8845fd1421f625bafc211fa27da428e458e80d030a726f8
ARG SDK_SHA=5ada7c9478d795b22bde96ee23d6869290c14a740bcde3d57c01c342a26ded35
ARG NDSPY_SHA=d3b03e57ef5ba450e766035e1908293f7a6ba1a738736fae42b2c66952abb85b
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      cmake ninja-build make unzip curl ca-certificates python3 python3-pil python3-numpy python3-pip 7zip xorriso ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && echo "ndspy==4.2.0 --hash=sha256:${NDSPY_SHA}" > /tmp/req.txt \
    && pip install -q --break-system-packages --require-hashes --no-deps -r /tmp/req.txt \
    && rm /tmp/req.txt
RUN curl -fsSL -o /tmp/gcc.zip https://github.com/Lameguy64/PSn00bSDK/releases/download/v${V}/gcc-mipsel-none-elf-${GCC}-linux.zip \
    && curl -fsSL -o /tmp/sdk.zip https://github.com/Lameguy64/PSn00bSDK/releases/download/v${V}/PSn00bSDK-${V}-Linux.zip \
    && echo "${GCC_SHA}  /tmp/gcc.zip" | sha256sum -c - \
    && echo "${SDK_SHA}  /tmp/sdk.zip" | sha256sum -c - \
    && mkdir -p /opt/gcc /opt/sdk \
    && unzip -q /tmp/gcc.zip -d /opt/gcc && unzip -q /tmp/sdk.zip -d /opt/sdk \
    && rm /tmp/*.zip \
    && ln -s "$(dirname "$(find /opt/gcc -name mipsel-none-elf-gcc -type f | head -1)")/.." /opt/mipsel-none-elf \
    && ln -s "$(dirname "$(find /opt/sdk -name elf2x -type f | head -1)")/.." /opt/psn00bsdk
ENV PATH=/opt/mipsel-none-elf/bin:/opt/psn00bsdk/bin:$PATH \
    PSN00BSDK_LIBS=/opt/psn00bsdk/lib/libpsn00b
WORKDIR /work
