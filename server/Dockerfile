FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY server ./server
EXPOSE 3000
CMD ["node","server/src/index.js"]
