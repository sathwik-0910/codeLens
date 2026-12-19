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
// The pinned compiler collects both streams in memory. Limit writes at
// their source so an infinite print loop cannot fill the browser tab.
function boundCppOutput() {
  return {
    name: 'cpp-output-limit',
    transform(code, id) {
      if (!id.replaceAll('\\', '/').endsWith('/@live-codes/clang-wasm/src/compile.js')) return
      if (!code.includes('const order = [];') || code.split('order.push(chunk);').length !== 3)
        throw new Error('Review the C++ output guard after updating Clang.')
      return code.replace('const order = [];', 'const order = []; let chars = 0;')
        .replaceAll('order.push(chunk);', `
          if ((chars += chunk.length) > 2097152 || order.length >= 100000)
            throw new Error("Program exceeded the output limit.");
          order.push(chunk);`)
    },
  }
}

export default defineConfig({
  worker: { plugins: () => [boundCppOutput()] },
  plugins: [
    react(),
    { name: 'local-account-api', configureServer: localApi, configurePreviewServer: localApi },
  ],
  build: { chunkSizeWarningLimit: 1000 },
})
