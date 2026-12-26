# Local build context is restricted to the two converter files by Dockerfile.dockerignore.
FROM debian:bookworm-slim AS archive
RUN apt-get update && apt-get install --no-install-recommends -y ca-certificates curl xz-utils
WORKDIR /opt/blender
# Blender 4.2 LTS. Both distribution mirrors must match the pinned digest.
RUN set -eu; file=blender-4.2.23-linux-x64.tar.xz; \
    for mirror in https://mirrors.ocf.berkeley.edu/blender https://ftp.nluug.nl/pub/graphics/blender; do \
      curl -fLsS --retry 2 --connect-timeout 15 --max-time 240 "$mirror/release/Blender4.2/$file" -o /tmp/blender.txz && \
      echo "bea0eb3146be13eae6225409a117b215184f41b7f79e799f97cb3abb8f6dc404  /tmp/blender.txz" | sha256sum -c - && break; \
    done; echo "bea0eb3146be13eae6225409a117b215184f41b7f79e799f97cb3abb8f6dc404  /tmp/blender.txz" | sha256sum -c -; \
    tar -xJf /tmp/blender.txz --strip-components=1 --exclude='*/4.2/datafiles/assets/*' --exclude='*/4.2/scripts/templates*' --exclude='*/4.2/scripts/presets/*'

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install --no-install-recommends -y \
    libx11-6 libxext6 libxi6 libxrender1 libxfixes3 libxkbcommon0 libxxf86vm1 libsm6 \
    libxrandr2 libxcursor1 libxinerama1 libgl1 libegl1 libgomp1 libdbus-1-3 libfontconfig1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=archive /opt/blender /opt/blender
WORKDIR /app
COPY scripts/blender-worker.mjs scripts/blender-worker.mjs
COPY scripts/field-job.mjs scripts/field-job.mjs
COPY src/studio3d/blender/build_field.py src/studio3d/blender/build_field.py
COPY src/studio3d/blender/build_scene.py src/studio3d/blender/build_scene.py
ENV BLENDER_BIN=/opt/blender/blender BLENDER_CONTAINER=1 PORT=8576
USER node
RUN "$BLENDER_BIN" --background --factory-startup --disable-autoexec --python-exit-code 1 \
    --python-expr "import bpy; assert bpy.app.version[:2] == (4,2); assert bpy.ops.export_scene.gltf.get_rna_type()"
EXPOSE 8576
CMD ["node","scripts/blender-worker.mjs"]
