import { WASI, File, OpenFile, ConsoleStdout } from '@bjorn3/browser_wasi_shim'

// A new interpreter, stdin and memory per execution. Only the compiled Wasm
// module is reused. No host directories or JavaScript bridge are mounted.
const bootstrap = `
import sys, types
source, token = sys.argv[1:]
sys.argv = ["main.py"]
module = sys.modules["__main__"] = types.ModuleType("__main__")
namespace = module.__dict__
namespace["__file__"] = "main.py"
write = sys.stdout.write
def emit(data):
    write(token + data + "\\n")
program = compile(source, "main.py", "exec")
`
const trace = `
try:
    program = prepare()
except Exception:
    emit("untraced")
`

export async function runPython(module, { source, input, token, recorder }) {
  const script = bootstrap + (recorder ? recorder + trace : '') + '\nexec(program, namespace)\n'
  const start = performance.now()
  let written = 0
  function stream() {
    const decoder = new TextDecoder()
    let result = ''
    const fd = new ConsoleStdout(data => {
      written += data.length
      if (written > 2500000) throw new Error('Python exceeded the output limit.')
      result += decoder.decode(data, { stream: true })
    })
    return { fd, read: () => result + decoder.decode() }
  }
  const out = stream(), err = stream()
  const stdin = new OpenFile(new File(new TextEncoder().encode(input)))
  if (source.includes('\0')) throw new Error('Python source cannot contain null bytes.')
  const args = ['python', '-u', '-c', script, source, token]
  const wasi = new WASI(args,
    ['PYTHONIOENCODING=utf-8'], [stdin, out.fd, err.fd], { debug: false })
  // The shim counts UTF-16 code units but copies UTF-8 bytes into argv.
  const byteCount = args.reduce((n, a) => n + new TextEncoder().encode(a).length + 1, 0)
  const instance = await WebAssembly.instantiate(module, { wasi_snapshot_preview1: {
    ...wasi.wasiImport,
    args_sizes_get(count, size) {
      const memory = new DataView(instance.exports.memory.buffer)
      memory.setUint32(count, args.length, true)
      memory.setUint32(size, byteCount, true)
      return 0
    },
  } })
  const exit = wasi.start(instance)
  const stderr = err.read()
  const [first, ...parts] = out.read().split(token)
  let output = first, warning = '', limited = false
  const frames = []
  for (const part of parts) {
    const end = part.indexOf('\n')
    const record = part.slice(0, end)
    if (record === 'limit') limited = true
    else if (record === 'untraced') warning = 'Python ran without a trace for this syntax.'
    else frames.push({ ...JSON.parse(record), outputLength: output.length })
    output += part.slice(end + 1)
  }
  let error = ''
  if (exit) {
    const location = [...stderr.matchAll(/File "main.py", line (\d+)/g)].at(-1)
    const detail = stderr.replace(/^  File "<string>".*\n/gm, '').trim()
    error = (location ? 'main.py:' + location[1] + '\n' : '') +
      (detail.slice(-5000) || 'Program exited with code ' + exit)
    if (/EOFError/.test(error)) error += '\nAdd the next line in Input and run again.'
  } else output += stderr
  if (limited) warning = 'Trace limit reached. The console shows the final output.'
  else if (frames.length) frames.at(-1).outputLength = output.length
  else if (recorder && !warning) warning = 'No traceable Python statements were recorded.'
  if (output.length > 50000) {
    output = output.slice(0, 50000) + '\n… Output truncated'
    warning = 'Output limited to 50,000 characters.'
  }
  return { frames, limited, output, error, warning: error ? '' : warning, runMs: performance.now() - start }
}
