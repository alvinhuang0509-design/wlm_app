FROM node:20-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY public ./public

RUN mkdir -p /app/server/data && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "server/index.js"]
