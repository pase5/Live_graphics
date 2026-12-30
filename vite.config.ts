import { defineConfig, loadEnv, type Plugin } from 'vite';
import analyzeHandler from './api/analyze.ts';
import chatHandler from './api/chat.ts';

function localApiProxyPlugin(): Plugin {
  return {
    name: 'local-gemini-api-proxy',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      if (env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY) {
        process.env.GEMINI_API_KEY = env.GEMINI_API_KEY;
      }
      if (env.VITE_GEMINI_API_KEY && !process.env.VITE_GEMINI_API_KEY) {
        process.env.VITE_GEMINI_API_KEY = env.VITE_GEMINI_API_KEY;
      }
      if (env.GEMINI_MODEL && !process.env.GEMINI_MODEL) {
        process.env.GEMINI_MODEL = env.GEMINI_MODEL;
      }
      if (env.VITE_GEMINI_MODEL && !process.env.VITE_GEMINI_MODEL) {
        process.env.VITE_GEMINI_MODEL = env.VITE_GEMINI_MODEL;
      }

      server.middlewares.use('/api/analyze', (req, res, next) => {
        if (!req.method) {
          next();
          return;
        }
        void analyzeHandler(req, res);
      });

      server.middlewares.use('/api/chat', (req, res, next) => {
        if (!req.method) {
          next();
          return;
        }
        void chatHandler(req, res);
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [localApiProxyPlugin()],
  build: {
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
});
