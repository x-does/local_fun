FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY amsterdam-server.ts amsterdam-navigation.ts amsterdam-router.mjs amsterdam-gps.ts amsterdam-motorists.ts amsterdam-physics.ts amsterdam-sites.ts amsterdam-contact.ts amsterdam-street.ts amsterdam-roads.gz circuits.ts ./
RUN mkdir public && ln -s ../dist/amsterdam public/amsterdam
COPY package.json server.ts game.ts sectors.ts designs.ts room.ts db.ts arcade.ts challenges.ts memory.ts drop.ts neon.ts dice.ts sun.ts cup.ts ./
ENV BIND=0.0.0.0
ARG REVISION=development
LABEL org.opencontainers.image.revision=$REVISION
RUN echo "$REVISION" > /app/REVISION
USER node
CMD ["npm","start"]
