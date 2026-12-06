# Tahap 1: kompilasi TypeScript menjadi JavaScript.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Tahap 2: memasang dependensi untuk jalan saja, tanpa alat kompilasi.
FROM node:26-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Tahap 3: image yang dijalankan.
FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production
# Perbaikan keamanan dari Debian sering terbit lebih dulu daripada image node yang baru.
# Baris ini memasangnya saat image dibangun.
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/*
# npm tidak dipakai saat aplikasi jalan, dan kerentanannya ikut terbawa. Jadi dibuang.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY migrations ./migrations

# Database disimpan di /data, yang dipasangi volume oleh compose.yaml.
# Folder itu dimiliki pengguna "node" supaya aplikasi tidak perlu jalan sebagai root.
RUN mkdir /data && chown node:node /data
USER node

# Di dalam container aplikasi harus mendengar di semua alamat.
# Yang membatasi ke komputer ini saja adalah baris "ports" di compose.yaml.
ENV HOST=0.0.0.0 PORT=8787 DB_PATH=/data/wragad.db
EXPOSE 8787
CMD ["node", "dist/node.js"]
