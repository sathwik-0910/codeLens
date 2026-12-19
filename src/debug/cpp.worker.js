import { createCompiler } from '@live-codes/clang-wasm'
import { instrumentCpp, decodeCpp } from './cpp.js'

let compiler
self.onmessage = async ({ data: { source, input, token, recorder } }) => {
  try {
    compiler ??= await createCompiler('cpp', { baseUrl: new URL('/cpp/', self.location.href) })
    const trace = recorder && instrumentCpp(source, recorder, token)
    self.postMessage({ status: trace ? 'Recording steps' : 'Running C++' })
    let result = await compiler.run(trace ? trace.code : source, input)
    let warning = ''
    if (trace && result.runMs == null) {
      self.postMessage({ status: 'Checking source' })
      result = await compiler.run(source, input)
      warning = 'This C++ program ran without a trace. Some syntax cannot be instrumented.'
    }
    let { output, frames, limited } = decodeCpp(result.output, token, trace?.sites)
    const error = result.errors.join('\n').slice(0,5000) ||
      (result.exitCode ? 'Program exited with code ' + result.exitCode : '')
    if (trace && !frames.length && !warning) warning = 'No traceable C++ statements were recorded.'
    if (limited) warning = 'Trace limit reached. The console shows the full output.'
    if (output.length > 50000) {
      output = output.slice(0,50000) + '\n… Output truncated'
      warning = 'Output limited to 50,000 characters.'
    }
    self.postMessage({ result: { output, frames, limited, error, warning: error ? '' : warning, runMs: result.runMs } })
  } catch (error) {
    self.postMessage({ error: error.message || 'Could not run C++ in this browser.' })
  }
}
