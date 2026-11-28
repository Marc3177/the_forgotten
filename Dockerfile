# syntax=docker/dockerfile:1

# ---- build: compile the client (Vite) and bundle the server (esbuild) ----
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- runtime: production dependencies + built output only ----
FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.js ./server.js
USER node
EXPOSE 8080
ENV PORT=8080
CMD ["node", "server.js"]
