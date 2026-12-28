# BaBy Shopper Photo Search — Railway Free (0.5GB RAM / up to 1 vCPU)
# Index + model are baked into the image: search needs no outbound network
# and never depends on cPanel or a volume. No secrets in this image.
FROM node:22-bookworm-slim

ENV NODE_ENV=production \
    UV_THREADPOOL_SIZE=1 \
    OMP_NUM_THREADS=1 \
    VIPS_CONCURRENCY=1 \
    OPENBLAS_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    MALLOC_ARENA_MAX=2 \
    MODEL_CACHE_DIR=/app/models

WORKDIR /app

# Model files downloaded at BUILD time (not at runtime / wake).
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir -p models/Xenova/clip-vit-base-patch32/onnx \
 && base=https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main \
 && curl -fsSL $base/config.json -o models/Xenova/clip-vit-base-patch32/config.json \
 && curl -fsSL $base/preprocessor_config.json -o models/Xenova/clip-vit-base-patch32/preprocessor_config.json \
 && curl -fsSL $base/onnx/vision_model_quantized.onnx -o models/Xenova/clip-vit-base-patch32/onnx/vision_model_quantized.onnx \
 && apt-get purge -y curl && apt-get autoremove -y

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --chown=node:node server.mjs ./
COPY --chown=node:node widget/widget.js ./widget/
# Low-RAM binary index (JSON parse peaked ~603MB RSS > 0.5GB limit).
# data/index.json.gz stays in the package as canonical rebuild source only.
COPY --chown=node:node data/vectors.i8 data/vecmeta.bin data/meta.json.gz ./data/

USER node
# Railway injects PORT; 3000 is only the local default.
EXPOSE 3000
CMD ["node", "--max-old-space-size=384", "--expose-gc", "--v8-pool-size=1", "server.mjs"]
