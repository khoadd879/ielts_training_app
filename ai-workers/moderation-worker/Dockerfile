FROM node:22-alpine AS build
WORKDIR /app
COPY ai-workers/moderation-worker/package.json ai-workers/moderation-worker/package-lock.json ./
RUN npm ci
COPY prisma ./prisma
RUN npx prisma generate
COPY ai-workers/moderation-worker/tsconfig.json ./
COPY ai-workers/moderation-worker/src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
CMD ["node", "dist/index.js"]
