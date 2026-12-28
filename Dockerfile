# The build stage always runs on the builder's own platform: the page and the licenses are the same for every
# processor, and the app itself has no dependencies to compile.
FROM --platform=$BUILDPLATFORM node:26.15.1-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && mkdir /empty

# Only files are copied here, so no processor has to be emulated.
FROM node:26.15.1-alpine
WORKDIR /app
ENV NODE_ENV=production SPOTTER_DATA=/data
COPY package.json LICENSE ./
COPY src/core src/core
COPY src/server src/server
COPY --from=build /app/dist dist
COPY --from=build --chown=1000:1000 /empty /data
USER 1000:1000
EXPOSE 3000
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.SPOTTER_PORT || 3000}/api/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/server/main.ts"]
