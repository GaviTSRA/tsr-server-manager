FROM node:26-alpine AS tools
WORKDIR /workspace
ENV YARNSW_COREPACK_COMPAT=1
RUN apk add --no-cache bash curl && npm install -g --force corepack && corepack enable
COPY package.json yarn.lock .yarnrc.yml ./
COPY client/package.json ./client/
COPY server/package.json ./server/
COPY node/package.json ./node/
RUN yarn --version
RUN yarn switch trust --set true /workspace

FROM tools AS base
RUN yarn install --immutable
COPY server ./server

FROM base AS dev
WORKDIR /workspace/server
EXPOSE 3000
CMD ["yarn", "dev"]

FROM base AS build
WORKDIR /workspace/server
RUN yarn build

FROM tools AS prod-deps
RUN yarn workspaces focus @tsm/server --production

FROM base AS client-build
COPY client ./client
WORKDIR /workspace/client
RUN yarn build

FROM node:26-alpine AS prod
WORKDIR /workspace
ENV NODE_ENV=production
COPY --from=prod-deps /workspace ./
COPY --from=build /workspace/server/dist ./server/dist
COPY --from=client-build /workspace/client/dist ./client/dist
USER node
EXPOSE 3000
CMD ["node", "server/dist/src/index.js"]