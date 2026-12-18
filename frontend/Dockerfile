# Stage 1: install dependencies and build the production bundle with Vite.
FROM node:22-alpine AS build
WORKDIR /workspace

# Install dependencies in their own layer so they are cached until the lockfile changes.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Stage 2: serve the static bundle with nginx and proxy API calls to the backend.
FROM nginx:alpine
# Populate NGINX_LOCAL_RESOLVERS from /etc/resolv.conf so nginx.conf can resolve the backend
# dynamically in both Docker Compose and Kubernetes.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# Default backend upstream for Docker Compose; Kubernetes overrides it with the Service FQDN.
ENV BACKEND_URL=http://backend:8080
COPY --from=build /workspace/dist /usr/share/nginx/html
# Rendered to /etc/nginx/conf.d/default.conf by the official entrypoint (envsubst).
COPY nginx.conf /etc/nginx/templates/default.conf.template
EXPOSE 80
