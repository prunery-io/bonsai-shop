# the official ps2dev image (ps2sdk, gsKit, ee/iop gcc) pinned by digest. it ships without make,
# so the one package on top is alpine's make at a pinned version. native arm64 and amd64.
FROM ps2dev/ps2dev@sha256:191e871c226311ab22d50d2fb44f908d429e7c5f21b2c92e9c2b3c5479bc8a56
RUN apk add --no-cache make=4.4.1-r4
WORKDIR /work
