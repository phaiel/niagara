FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/basics/package.json packages/basics/
COPY packages/house/package.json packages/house/
COPY packages/physics/package.json packages/physics/
COPY packages/telemetry/package.json packages/telemetry/
COPY packages/twin/package.json packages/twin/
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/packages packages
RUN npm ci --omit=dev --workspace @niagara/server
COPY --from=build /app/apps/server/src apps/server/src
COPY --from=build /app/apps/web/build apps/web/build
RUN mkdir credentials && chown node credentials
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "apps/server/src/main.ts"]
