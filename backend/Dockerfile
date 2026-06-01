# Stage 1: Build stage
# FROM node:18 as builder
FROM --platform=linux/amd64 node:20 as builder

# Set the working directory
WORKDIR /usr/src/app

# Copy package.json and install dependencies
COPY package*.json ./
RUN npm install

# Copy the source code and build it
COPY . .
RUN npm run build

# Stage 2: Production stage
# FROM node:18-slim
FROM --platform=linux/amd64 node:20-slim

RUN apt-get update && apt-get install -y curl && rm -rf /var/lib/apt/lists/*

# Set the working directory
WORKDIR /usr/src/app

# Copy only the built files from the previous stage
COPY --from=builder /usr/src/app/dist ./dist
COPY --from=builder /usr/src/app/package*.json ./


# Copy health check script
COPY healthcheck.sh /usr/src/app/healthcheck.sh
RUN chmod +x /usr/src/app/healthcheck.sh

# Copy the .env file
# COPY .env ./

# Install only production dependencies
RUN npm install --omit=dev

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD /usr/src/app/healthcheck.sh

# Expose port and start the application
CMD ["node", "dist/src/main.js"]