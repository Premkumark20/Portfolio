import { defineConfig, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import type { IncomingMessage, ServerResponse } from "http";
import { componentTagger } from "lovable-tagger";

function resumeStoragePlugin() {
  return {
    name: 'resume-storage-plugin',
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (req.url === '/api/portfolio/save' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: Buffer | string) => { body += chunk; });
          req.on('end', () => {
            try {
              const publicCsvPath = path.resolve(__dirname, 'public/data/portfolio.csv');
              const publicDir = path.dirname(publicCsvPath);
              if (!fs.existsSync(publicDir)) {
                fs.mkdirSync(publicDir, { recursive: true });
              }
              fs.writeFileSync(publicCsvPath, body, 'utf8');

              const distCsvPath = path.resolve(__dirname, 'dist/data/portfolio.csv');
              if (fs.existsSync(path.resolve(__dirname, 'dist'))) {
                const distDir = path.dirname(distCsvPath);
                if (!fs.existsSync(distDir)) {
                  fs.mkdirSync(distDir, { recursive: true });
                }
                fs.writeFileSync(distCsvPath, body, 'utf8');
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true }));
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Unknown error';
              res.statusCode = 500;
              res.end(JSON.stringify({ error: message }));
            }
          });
          return;
        }

        if (req.url === '/api/resume/upload' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk: Buffer | string) => { body += chunk; });
          req.on('end', () => {
            try {
              const { fileName, fileData } = JSON.parse(body);
              if (!fileName || !fileData) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing fileName or fileData' }));
                return;
              }

              const safeName = fileName.replace(/[^a-zA-Z0-9_.-]/g, '_');
              const base64Data = fileData.replace(/^data:.*?;base64,/, '');
              const buffer = Buffer.from(base64Data, 'base64');

              // Write to public/resume/
              const publicDir = path.resolve(__dirname, 'public/resume');
              if (!fs.existsSync(publicDir)) {
                fs.mkdirSync(publicDir, { recursive: true });
              }
              const publicFilePath = path.join(publicDir, safeName);
              fs.writeFileSync(publicFilePath, buffer);

              // Write to dist/resume/ if dist exists
              const distDir = path.resolve(__dirname, 'dist/resume');
              if (fs.existsSync(path.resolve(__dirname, 'dist'))) {
                if (!fs.existsSync(distDir)) {
                  fs.mkdirSync(distDir, { recursive: true });
                }
                fs.writeFileSync(path.join(distDir, safeName), buffer);
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, path: `/resume/${safeName}` }));
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Unknown error';
              res.statusCode = 500;
              res.end(JSON.stringify({ error: message }));
            }
          });
          return;
        }

        if ((req.url === '/api/resume/delete' || req.url?.startsWith('/api/resume/delete')) && (req.method === 'DELETE' || req.method === 'POST')) {
          let body = '';
          req.on('data', (chunk: Buffer | string) => { body += chunk; });
          req.on('end', () => {
            try {
              let fileName = '';
              if (body) {
                try {
                  const parsed = JSON.parse(body);
                  fileName = parsed.fileName || parsed.file;
                } catch {
                  /* ignore malformed JSON body */
                }
              }
              if (!fileName && req.url) {
                const urlObj = new URL(req.url, 'http://localhost');
                fileName = urlObj.searchParams.get('fileName') || urlObj.searchParams.get('file') || '';
              }

              if (fileName) {
                const safeName = path.basename(fileName);
                
                const publicFilePath = path.resolve(__dirname, 'public/resume', safeName);
                if (fs.existsSync(publicFilePath)) {
                  fs.unlinkSync(publicFilePath);
                }

                const distFilePath = path.resolve(__dirname, 'dist/resume', safeName);
                if (fs.existsSync(distFilePath)) {
                  fs.unlinkSync(distFilePath);
                }
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true }));
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Unknown error';
              res.statusCode = 500;
              res.end(JSON.stringify({ error: message }));
            }
          });
          return;
        }

        if ((req.url === '/api/resume/rename' || req.url?.startsWith('/api/resume/rename')) && (req.method === 'POST' || req.method === 'PUT')) {
          let body = '';
          req.on('data', (chunk: Buffer | string) => { body += chunk; });
          req.on('end', () => {
            try {
              let oldFileName = '';
              let newFileName = '';
              if (body) {
                try {
                  const parsed = JSON.parse(body);
                  oldFileName = parsed.oldFileName || parsed.oldName || '';
                  newFileName = parsed.newFileName || parsed.newName || '';
                } catch {
                  /* ignore malformed JSON body */
                }
              }
              if (!oldFileName || !newFileName) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing oldFileName or newFileName' }));
                return;
              }

              const safeOldName = path.basename(oldFileName);
              const safeNewName = path.basename(newFileName);

              const publicDir = path.resolve(__dirname, 'public/resume');
              const oldPublicPath = path.join(publicDir, safeOldName);
              const newPublicPath = path.join(publicDir, safeNewName);

              if (fs.existsSync(oldPublicPath)) {
                fs.renameSync(oldPublicPath, newPublicPath);
              }

              const distDir = path.resolve(__dirname, 'dist/resume');
              const oldDistPath = path.join(distDir, safeOldName);
              const newDistPath = path.join(distDir, safeNewName);

              if (fs.existsSync(oldDistPath)) {
                fs.renameSync(oldDistPath, newDistPath);
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, newPath: `/resume/${safeNewName}` }));
            } catch (err: unknown) {
              const message = err instanceof Error ? err.message : 'Unknown error';
              res.statusCode = 500;
              res.end(JSON.stringify({ error: message }));
            }
          });
          return;
        }

        next();
      });
    }
  };
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
	return {
		// Use root '/' for Netlify/standard deployments so nested routes never resolve relative ./assets/ as text/html
		base: process.env.DEPLOY_TARGET === 'gh-pages' ? '/Portfolio/' : '/',
		server: {
			host: true,
			port: 5173,
		},
		plugins: [
			react(),
			resumeStoragePlugin(),
			mode === 'development' &&
			componentTagger(),
		].filter(Boolean),
		resolve: {
			alias: {
				"@": path.resolve(__dirname, "./src"),
			},
		},
		build: {
			rollupOptions: {
				output: {
					manualChunks: {
						'vendor-react': ['react', 'react-dom', 'react-router-dom'],
						'vendor-three': ['three'],
						'vendor-motion': ['framer-motion'],
						'vendor-supabase': ['@supabase/supabase-js'],
					},
				},
			},
		},
	};
});
