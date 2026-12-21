FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY whatsapp-worker/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY whatsapp-worker/*.js ./
USER node
CMD ["node","index.js"]
