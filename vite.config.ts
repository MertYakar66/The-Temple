/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import type { IncomingMessage, ServerResponse } from 'node:http'

// Firebase authorizes localhost, not the numeric loopback aliases. Keep both
// dev and production previews on one origin before the auth SDK initializes.
function localAuthOrigin(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const alias = /^(?:127\.0\.0\.1|\[::1\])(?::(\d+))?$/.exec(req.headers.host || '')
  if (!alias) { next(); return }
  res.writeHead(307, { Location: `http://localhost${alias[1] ? `:${alias[1]}` : ''}${req.url || '/'}`, 'Cache-Control': 'no-store' })
  res.end()
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), {
    name: 'local-auth-origin',
    configureServer(server) { server.middlewares.use(localAuthOrigin) },
    configurePreviewServer(server) { server.middlewares.use(localAuthOrigin) },
  }],
  build: {
    rollupOptions: {
      output: {
        // Split heavy vendor code out of the single app chunk. A function (vs a
        // static map) lets us catch recharts' d3-* transitive deps too.
        manualChunks: (id: string) => {
          if (!id.includes('node_modules')) return undefined;
          // Charting — only pulled in by the Progress route.
          if (
            id.includes('node_modules/recharts') ||
            id.includes('node_modules/d3-') ||
            id.includes('node_modules/victory-vendor')
          ) {
            return 'recharts';
          }
          // Firebase SDK — eager (auth/sync) but large; isolate for caching.
          if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
            return 'firebase';
          }
          // React runtime + router.
          if (
            id.includes('node_modules/react-router') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/react/') ||
            id.includes('node_modules/scheduler')
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    // Hermetic unit tests: placeholder Firebase config, so any test that
    // imports src/lib/firebase.ts initializes identically on a dev machine and
    // in CI, which has no .env. Without it getAuth throws auth/invalid-api-key.
    // `demo-` project IDs are Firebase's emulator-only namespace, never production.
    env: {
      VITE_FIREBASE_API_KEY: 'test-api-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'demo-temple-test.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'demo-temple-test',
      VITE_FIREBASE_STORAGE_BUCKET: 'demo-temple-test.appspot.com',
      VITE_FIREBASE_MESSAGING_SENDER_ID: '0',
      VITE_FIREBASE_APP_ID: 'demo-temple-test-app',
      VITE_USE_FIREBASE_EMULATORS: 'false',
    },
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      reporter: ['text', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/test/**', 'src/**/*.d.ts'],
    },
  },
})
