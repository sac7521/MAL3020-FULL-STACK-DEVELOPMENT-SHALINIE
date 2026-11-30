FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
EXPOSE 4301
CMD ["node", "server/src/index.js"]