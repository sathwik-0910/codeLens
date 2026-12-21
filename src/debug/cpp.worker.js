import { createCompiler } from '@live-codes/clang-wasm'
import { createToolchain, CLANG_DRIVER_DEFAULT_ARGS } from '@live-codes/clang-wasm/toolchain'
import { instrumentCpp, decodeCpp } from './cpp.js'
import { installClangDownloads } from './download.js'

// Both drivers share Clang, the linker and the same in-memory file system.
const drivers = new Map()
const baseUrl = new URL('/cpp/clang-0.3.0/', self.location.href)
installClangDownloads(baseUrl)
const compileArgs = ['-O1']
let tools, preparing = false
self.onmessage = async ({ data: { language, source, input, token, recorder, warm, compileOnly } }) => {
  const c = language === 'c'
  const name = c ? 'C' : 'C++'
  try {
    if (!drivers.has(language)) {
      drivers.set(language, createCompiler(language, { baseUrl, compileArgs }))
    }
    const compiler = await drivers.get(language)
    if (warm || compileOnly) {
      tools ??= createToolchain({ baseUrl }).catch(error => { tools = null; throw error })
    }
    if (warm) {
      const toolchain = await tools
      toolchain.runtime.prefetch(c ? 'C' : 'CPP')
      return
    }
    const trace = recorder && instrumentCpp(source, recorder, token, c)
    if (compileOnly) {
      if (preparing || c) return
      preparing = true
      try {
        const toolchain = await tools
        // Use the compiler's own single-artifact cache and lock. Run will
        // check the full source and flags again, then supply fresh stdin.
        await toolchain.lock(() => toolchain.captureCompilerOutput(() =>
          toolchain.runtime.compileArtifact(trace ? trace.code : source, {
            language: 'CPP', fileName: 'main.cpp',
            compileArgs: [...CLANG_DRIVER_DEFAULT_ARGS, '-std=' + compiler.std, ...compileArgs],
          })))
      } finally { preparing = false }
      return
    }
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
    if (compileOnly) return
    drivers.delete(language)
    if (warm) return
    self.postMessage({ error: error.message || 'Could not run ' + name + ' in this browser.' })
  }
}
