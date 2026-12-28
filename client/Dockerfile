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
COPY client ./client
COPY server ./server

FROM base AS dev
WORKDIR /workspace/client
EXPOSE 3001
CMD ["yarn", "dev", "--", "--host"]
