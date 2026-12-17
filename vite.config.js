import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { Readable } from 'node:stream'

function localApi(server) {
  Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ''))
  server.middlewares.use(async (req, res, next) => {
    if (!req.url.startsWith('/api/lens?')) return next()
    try {
      const { default: api } = await import('./api/lens.js')
      const request = new Request('http://localhost' + req.url, {
        method: req.method,
        headers: req.headers,
        ...(req.method === 'POST' ? { body: Readable.toWeb(req), duplex: 'half' } : {}),
      })
      const response = await api.fetch(request)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(Buffer.from(await response.arrayBuffer()))
    } catch (e) {
      next(e)
    }
  })
}
export default defineConfig({
  plugins: [
    react(),
    { name: 'local-account-api', configureServer: localApi, configurePreviewServer: localApi },
  ],
  build: { chunkSizeWarningLimit: 1000 },
})
