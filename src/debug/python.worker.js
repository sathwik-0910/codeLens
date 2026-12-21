import { runPython } from './python.js'

let runtime
self.onmessage = async ({ data }) => {
  try {
    if (!runtime) {
      const response = await fetch('/python/cpython-3.12.0.bin')
      if (!response.ok) throw new Error('Python failed to download. Reload and try again.')
      const bytes = response.body.pipeThrough(new DecompressionStream('gzip'))
      runtime = await WebAssembly.compile(await new Response(bytes).arrayBuffer())
    }
    self.postMessage({ status: data.recorder ? 'Recording steps' : 'Running Python' })
    self.postMessage({ result: await runPython(runtime, data) })
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not run Python in this browser.' })
  }
}
