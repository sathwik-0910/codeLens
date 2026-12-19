import { instrument, decode } from './instrument.js'

let cppWorker
function runCpp(source, input, token, recorder, onStatus) {
  onStatus(cppWorker ? 'Compiling C++' : 'Loading C++')
  cppWorker ??= new Worker(new URL('./cpp.worker.js', import.meta.url), { type: 'module' })
  return new Promise((resolve, reject) => {
    function fail(message) {
      clearTimeout(timer)
      cppWorker.terminate()
      cppWorker = null
      cancelPending = null
      reject(new Error(message))
    }
    const timer = setTimeout(() => fail('C++ timed out. Check your connection and loops.'), 60000)
    cancelPending = () => fail('Execution stopped.')
    cppWorker.onerror = () => fail('C++ did not load. Reload the page to retry.')
    cppWorker.onmessage = ({ data }) => {
      if (data.status) return onStatus(data.status)
      if (data.error) return fail(data.error)
      clearTimeout(timer)
      cancelPending = null
      cppWorker.onmessage = cppWorker.onerror = null
      resolve(data.result)
    }
    cppWorker.postMessage({ source, input, token, recorder })
  })
}

let runtime
let cancelPending

export function stop() {
  cancelPending?.()
}
export async function run(source, input, onStatus, mode = 'plain', recorder, language = 'java') {
  if (!source.trim()) throw new Error('Enter a program first.')
  if (source.length > 50000 || input.length > 50000)
    throw new Error('Limit code and input to 50,000 characters each.')
  if (mode !== 'plain' && !recorder) throw new Error('Sign in to unlock visual debugging.')
  const token = '@@codelens' + crypto.randomUUID() + '@@'
  if (language === 'cpp') return runCpp(source, input, token, mode === 'plain' ? null : recorder, onStatus)
  const { debug, plain, mainClass, sites } = instrument(source, recorder, token)
  if (!window.JavaWasm) throw new Error('Java did not load. Reload the page to retry.')
  const controller = new AbortController()
  const signal = controller.signal
  cancelPending = () => controller.abort(new Error('Execution stopped.'))
  const timer = setTimeout(
    () => controller.abort(new Error('Stopped after 20 seconds. Check your loops and input.')),
    20000,
  )
  const aborted = new Promise((_, reject) =>
    signal.addEventListener('abort', () => {
      runtime?.destroy()
      runtime = null
      reject(signal.reason)
    }),
  )
  async function execute() {
    if (!runtime) {
      onStatus('Loading Java')
      const engine = await JavaWasm.createRuntime({ baseUrl: '/java/' })
      if (signal.aborted) {
        engine.destroy()
        return
      }
      runtime = engine
    }
    onStatus(mode === 'plain' ? 'Running' : 'Recording steps')
    const options = { input, mainClass }
    let result = await runtime.run(mode === 'plain' ? plain : debug, options)
    let warning = ''
    if (signal.aborted) return
    if (!result.ok && result.runMs == null && mode !== 'plain') {
      onStatus('Checking source')
      result = await runtime.run(plain, options)
      warning = 'This program ran without a trace. Some Java syntax cannot be instrumented.'
    }
    if (signal.aborted) return
    let { output, frames, limited } = decode(result.stdout, token, sites)
    if (limited)
      warning = 'Trace limit reached. The console still shows the final output at the last step.'
    if (!result.ok) warning = ''
    let error = (result.error || '')
      .split(/\n\s+at (?:https?:|blob:|decorateException|wasm-function)/)[0]
      .replaceAll('Main.java', mainClass.split('.').pop() + '.java')
      .trim()
    if (/^\(could not fetch message\)(?:\s*\nError)?$/i.test(error) || error === 'Error') {
      error = /\/\s*0\b/.test(source)
        ? 'ArithmeticException: / by zero'
        : 'Runtime error: an uncaught Java exception occurred.'
    }
    error = error.slice(0, 5000)
    if (output.length > 50000) {
      output = output.slice(0, 50000) + '\n… Output truncated'
      warning = (warning + ' Output limited to 50,000 characters.').trim()
    }
    return { output, frames, error, limited, warning, runMs: result.runMs }
  }
  try {
    return await Promise.race([execute(), aborted])
  } finally {
    clearTimeout(timer)
    cancelPending = null
  }
}
