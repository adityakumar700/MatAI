FROM node:20-slim

WORKDIR /app

# Install shared root dependency (ioredis) and service dependencies
COPY package*.json ./
RUN npm install --omit=dev

COPY gateway/package*.json ./gateway/
RUN npm install --omit=dev --prefix gateway

COPY services/auth/package*.json ./services/auth/
RUN npm install --omit=dev --prefix services/auth

COPY services/chat/package*.json ./services/chat/
RUN npm install --omit=dev --prefix services/chat

COPY services/agent/package*.json ./services/agent/
RUN npm install --omit=dev --prefix services/agent

# Copy backend source files
COPY . .

ENV NODE_ENV=production
EXPOSE 8000

CMD ["npm", "start"]
