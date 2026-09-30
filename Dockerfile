# EUCAIM Image Duplication Check Tool
# Build:  docker build -t eucaim-image-duplication-check-tool:1.0.0 .
# Run:    see README.md "Docker" section (CLI mode only)

FROM node:18-bookworm-slim

LABEL org.opencontainers.image.title="eucaim-image-duplication-check-tool" \
      org.opencontainers.image.description="CLI tool for detecting duplicate DICOM files by image content" \
      org.opencontainers.image.version="1.0.0" \
      org.opencontainers.image.licenses="MIT"

WORKDIR /app

# Install production dependencies first for better layer caching.
# package-lock.json is used when present for reproducible installs.
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-fund --no-audit \
    && npm cache clean --force

COPY findDuplicates.js ./

# Mount host DICOM data under /data and outputs under /work.
WORKDIR /work
ENV EUCAIM_BASE_DIR=/work
ENV EUCAIM_DOCKER=1

ENTRYPOINT ["node", "/app/findDuplicates.js"]
CMD []
