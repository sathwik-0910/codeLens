import { instrument, decode } from './instrument.js'
import { languages } from '../../shared/languages.js'

let worker, loaded, java, token
function discardJava() {
  java?.then(engine => engine.destroy(), () => {})
  java = null
}
function getJava() {
  worker?.terminate()
  worker = null
  if (!window.JavaWasm) throw new Error('Java did not load. Reload the page to retry.')
  if (!java) {
    const pending = window.JavaWasm.createRuntime({ baseUrl: '/java/' })
    java = pending
    pending.catch(() => { if (java === pending) java = null })
  }
  return java
}
function getWorker(language) {
  discardJava()
  const family = language === 'python' ? 'python' : 'clang'
  if (worker && loaded === family) return worker
  worker?.terminate()
  loaded = family
  worker = family === 'python'
    ? new Worker(new URL('./python.worker.js', import.meta.url), { type: 'module' })
    : new Worker(new URL('./cpp.worker.js', import.meta.url), { type: 'module' })
  return worker
}

// Load only the selected engine. Never execute editor contents in the background.
export function prepare(language) {
  if (cancelPending) return
  try {
    if (language === 'java') getJava()
    else {
      const target = getWorker(language)
      target.onerror = () => {
        target.terminate()
        if (worker === target) worker = null
      }
      target.postMessage({ language, warm: true })
    }
  } catch { /* Missing resources are retried by Run. */ }
}

function marker() {
  // A per-tab marker keeps instrumented source identical across input changes.
  return token ??= '@@codelens' + crypto.randomUUID() + '@@'
}
export function prepareCpp(source, recorder) {
  if (cancelPending || loaded !== 'clang' || !worker || !source.trim() || source.length > 50000) return
  worker.postMessage({ language: 'cpp', source, token: marker(), recorder, compileOnly: true })
}

function runWorker(language, source, input, token, recorder, onStatus) {
  const name = languages[language].name
  onStatus('Starting ' + name)
  getWorker(language)
  return new Promise((resolve, reject) => {
    function fail(message) {
      clearTimeout(timer)
      worker.terminate()
      worker = null
      cancelPending = null
      reject(new Error(message))
    }
    // Downloads on slow connections should not consume the execution budget.
    let timer = setTimeout(() => fail(name + ' download timed out. Check your connection.'), 120000)
    cancelPending = () => fail('Execution stopped.')
    worker.onerror = () => fail(name + ' did not load. Reload the page to retry.')
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        return onStatus('Loading ' + name + ' · ' + (data.progress / 1000000).toFixed(1) + ' MB')
      }
      if (data.status) {
        if (data.status !== 'Checking source') {
          clearTimeout(timer)
          timer = setTimeout(() => fail(name + ' timed out. Check your loops.'), 60000)
        }
        return onStatus(data.status)
      }
      if (data.error) return fail(data.error)
      clearTimeout(timer)
      cancelPending = null
      worker.onmessage = worker.onerror = null
      resolve(data.result)
    }
    worker.postMessage({ language, source, input, token, recorder })
  })
}

let cancelPending

export function stop() {
  cancelPending?.()
}
export async function run(source, input, onStatus, mode = 'plain', recorder, language = 'java') {
  if (!source.trim()) throw new Error('Enter a program first.')
  if (source.length > 50000 || input.length > 50000)
    throw new Error('Limit code and input to 50,000 characters each.')
  if (mode !== 'plain' && !recorder) throw new Error('Sign in to unlock visual debugging.')
  const token = marker()
  if (language !== 'java') {
    return runWorker(language, source, input, token, mode === 'plain' ? null : recorder, onStatus)
  }
  const { debug, plain, mainClass, sites } = instrument(source, recorder, token)
  const controller = new AbortController()
  const signal = controller.signal
  cancelPending = () => controller.abort(new Error('Execution stopped.'))
  const timer = setTimeout(
    () => controller.abort(new Error('Stopped after 20 seconds. Check your loops and input.')),
    20000,
  )
  const aborted = new Promise((_, reject) =>
    signal.addEventListener('abort', () => {
      discardJava()
      reject(signal.reason)
    }),
  )
  async function execute() {
    onStatus('Starting Java')
    const runtime = await getJava()
    if (signal.aborted) return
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
