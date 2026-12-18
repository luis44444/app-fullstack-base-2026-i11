FROM node:22-alpine
WORKDIR /home/node/app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . ./src
CMD ["node", "--watch", "src/index.js"]
