# Dockerfile for Vite/React Frontend
FROM node:24-alpine AS build
WORKDIR /app

COPY package*.json ./
COPY vite.config.ts ./
COPY tsconfig*.json ./
COPY index.html ./
COPY public ./public
COPY src ./src

# Build-time Vite config comes from compose args (root .env) — not from committed files
ARG VITE_BASE_PATH=/
ARG VITE_BACKEND_URL=/api
ARG VITE_ASSETS_PATH=/assets/
ARG VITE_DISCORD_CLIENT_ID=
ARG VITE_DISCORD_REDIRECT_URI=
ARG VITE_GOOGLE_CLIENT_ID=
RUN printf '%s\n' \
  "VITE_BASE_PATH=${VITE_BASE_PATH}" \
  "VITE_BACKEND_URL=${VITE_BACKEND_URL}" \
  "VITE_ASSETS_PATH=${VITE_ASSETS_PATH}" \
  "VITE_DISCORD_CLIENT_ID=${VITE_DISCORD_CLIENT_ID}" \
  "VITE_DISCORD_REDIRECT_URI=${VITE_DISCORD_REDIRECT_URI}" \
  "VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}" \
  > .env

COPY generate_skins_json.sh ./generate_skins_json.sh
RUN sed -i 's/\r$//' ./generate_skins_json.sh && chmod +x ./generate_skins_json.sh
COPY customs /customs
RUN sh ./generate_skins_json.sh /customs ./public/assets/skins.json

RUN npm ci
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY generate_skins_json.sh /generate_skins_json.sh
COPY docker-entrypoint.d/40-generate-skins.sh /docker-entrypoint.d/40-generate-skins.sh
RUN sed -i 's/\r$//' /generate_skins_json.sh /docker-entrypoint.d/40-generate-skins.sh \
  && chmod +x /generate_skins_json.sh /docker-entrypoint.d/40-generate-skins.sh

EXPOSE 80
# nginx image entrypoint runs /docker-entrypoint.d/*.sh then starts nginx
CMD ["nginx", "-g", "daemon off;"]
