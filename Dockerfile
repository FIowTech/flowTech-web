# ==========================================
# ESTÁGIO 1 - BUILD DO FRONTEND
# ==========================================
FROM node:22-alpine AS frontend-build

WORKDIR /app

COPY ./app/package*.json ./

RUN npm ci

COPY ./app ./

# Disponibiliza a pasta server para o Vite
COPY ./server ./server

# Gera os arquivos em /app/server/public
RUN npm run build


# ==========================================
# ESTÁGIO 2 - DEPENDÊNCIAS DO BACKEND
# ==========================================
FROM node:22-alpine AS backend-build

WORKDIR /server

COPY ./server/package*.json ./

RUN npm ci --omit=dev

COPY ./server ./


# ==========================================
# ESTÁGIO 3 - PRODUÇÃO
# ==========================================
FROM node:22-alpine AS production

WORKDIR /server

# Backend e dependências
COPY --from=backend-build /server ./

# Frontend compilado
COPY --from=frontend-build /app/server/public ./public

ENV APP_HOST=0.0.0.0
ENV APP_PORT=3333
ENV NODE_ENV=production

EXPOSE 3333

CMD ["npm", "start"]
