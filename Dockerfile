FROM node:22-alpine
# npm needs git for a Colyseus dependency that resolves from a git URL
RUN apk add --no-cache git python3 make g++
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server ./server
COPY public ./public
ENV NODE_ENV=production
EXPOSE 2567
CMD ["npm", "start"]
