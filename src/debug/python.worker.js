import { runPython } from './python.js'

async function load() {
  const response = await fetch('/python/cpython-3.12.0.bin')
  if (!response.ok) throw new Error('Python failed to download. Reload and try again.')
  const bytes = response.body.pipeThrough(new DecompressionStream('gzip'))
  return WebAssembly.compile(await new Response(bytes).arrayBuffer())
}
let loading
self.onmessage = async ({ data }) => {
  try {
    loading ??= load().catch(error => { loading = null; throw error })
    const runtime = await loading
    if (data.warm) return
    self.postMessage({ status: data.recorder ? 'Recording steps' : 'Running Python' })
    self.postMessage({ result: await runPython(runtime, data) })
  } catch (error) {
    if (data.warm) return
    self.postMessage({ error: error.message || 'Could not run Python in this browser.' })
  }
}
