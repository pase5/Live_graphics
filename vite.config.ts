import { defineConfig, loadEnv, type Plugin } from 'vite';
import analyzeHandler from './api/analyze.ts';
import chatHandler from './api/chat.ts';

function attachApiRoutes(server: {
  middlewares: {
    use: (
      route: string,
      fn: (
        req: { method?: string; body?: unknown; on?: (e: string, l: (c?: unknown) => void) => void },
        res: { statusCode: number; setHeader: (n: string, v: string) => void; end: (b?: string) => void },
        next: () => void,
      ) => void,
    ) => void;
  };
}): void {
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
}

function localApiProxyPlugin(): Plugin {
  const loadServerEnv = (mode: string) => {
    const env = loadEnv(mode, process.cwd(), '');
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
  };

  return {
    name: 'local-gemini-api-proxy',
    configureServer(server) {
      loadServerEnv(server.config.mode);
      attachApiRoutes(server);
    },
    configurePreviewServer(server) {
      loadServerEnv('production');
      attachApiRoutes(server);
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
