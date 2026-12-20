FROM node:22-alpine

RUN apk upgrade --no-cache
WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev \
    && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

COPY server.js ./
RUN chown -R node:node /app

USER node
EXPOSE 3000

CMD ["node", "server.js"]