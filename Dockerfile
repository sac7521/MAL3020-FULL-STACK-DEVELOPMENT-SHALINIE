FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json angular.json tsconfig.json ./
COPY client ./client
RUN npm install && npm run build
FROM nginx:1.27-alpine
COPY --from=build /app/dist/ilmara/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
