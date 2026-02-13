FROM node:20-alpine AS builder
WORKDIR /app
COPY orchestrator/package*.json ./
RUN npm ci
COPY orchestrator/ .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY orchestrator/package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
USER node
EXPOSE 3001
CMD ["node", "dist/index.js"]
