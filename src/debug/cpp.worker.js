import { createCompiler } from '@live-codes/clang-wasm'
import { instrumentCpp, decodeCpp } from './cpp.js'

let compiler
self.onmessage = async ({ data: { language, source, input, token, recorder } }) => {
  const c = language === 'c'
  const name = c ? 'C' : 'C++'
  try {
    compiler ??= await createCompiler(language, { baseUrl: new URL('/cpp/', self.location.href) })
    const trace = recorder && instrumentCpp(source, recorder, token, c)
    self.postMessage({ status: trace ? 'Recording steps' : 'Running ' + name })
    // Unwritten C array elements need deterministic storage during snapshots.
    const options = c && trace ? { compileArgs: ['-ftrivial-auto-var-init=zero'] } : {}
    let result = await compiler.run(trace ? trace.code : source, input, options)
    let warning = ''
    if (trace && result.runMs == null) {
      self.postMessage({ status: 'Checking source' })
      result = await compiler.run(source, input)
      warning = 'This ' + name + ' program ran without a trace. Some syntax cannot be instrumented.'
    }
    let { output, frames, limited } = decodeCpp(result.output, token, trace?.sites)
    const error = result.errors.join('\n').slice(0,5000) ||
      (result.exitCode ? 'Program exited with code ' + result.exitCode : '')
    if (trace && !frames.length && !warning) warning = 'No traceable ' + name + ' statements were recorded.'
    if (limited) warning = 'Trace limit reached. The console shows the full output.'
    if (output.length > 50000) {
      output = output.slice(0,50000) + '\n… Output truncated'
      warning = 'Output limited to 50,000 characters.'
    }
    self.postMessage({ result: { output, frames, limited, error, warning: error ? '' : warning, runMs: result.runMs } })
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not run ' + name + ' in this browser.' })
  }
}
