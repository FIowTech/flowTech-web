# ==========================================
# ESTÁGIO 1 - BUILD DO FRONTEND (VITE)
# ==========================================
FROM node:22-alpine AS frontend-build

WORKDIR /workspace/app

COPY app/package*.json ./
RUN npm ci

COPY app/ ./

# Em produção, frontend e API rodam no mesmo host
ARG VITE_BASE_API_URL=http://3.141.238.158:80/api
ARG VITE_JAVA_SERVER=http://3.141.238.158:8080/relatorio
ENV VITE_JAVA_SERVER=$VITE_JAVA_SERVER
ENV VITE_BASE_API_URL=$VITE_BASE_API_URL

RUN npm run build


# ==========================================
# ESTÁGIO 2 - RUNTIME (EXPRESS)
# ==========================================
FROM node:22-alpine AS production

WORKDIR /server

COPY server/package*.json ./
RUN npm ci --omit=dev

COPY server/ ./

# O vite.config.js publica em ../server/public durante o build
COPY --from=frontend-build /workspace/server/public ./public

ENV NODE_ENV=production
ENV APP_HOST=0.0.0.0
ENV APP_PORT=3333

EXPOSE 3333

CMD ["npm", "start"]
