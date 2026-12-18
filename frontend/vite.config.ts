import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Shared port configuration lives in the repo-root .env so dev, Docker Compose and
// Kubernetes all use the same values. The Docker build stage only copies frontend/,
// so the lookup finds nothing there and the defaults below apply.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, '');
  const frontendPort = Number(env.FRONTEND_PORT) || 3000;
  const backendPort = Number(env.BACKEND_PORT) || 8080;

  return {
    plugins: [react()],
    server: {
      port: frontendPort,
      // Fail instead of silently moving to another port, which would not match the CORS allowlist.
      strictPort: true,
      proxy: {
        // Forward API calls to the Spring Boot backend during development.
        '/transactions': `http://localhost:${backendPort}`,
      },
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './src/test/setup.ts',
    },
  };
});
