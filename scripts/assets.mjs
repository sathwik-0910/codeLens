import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { parts } from '../shared/runtimeParts.js'

const source = 'node_modules/@live-codes/java-wasm'
const dest = 'public/java'
mkdirSync(dest, { recursive: true })
cpSync(source + '/dist', dest, { recursive: true, dereference: true })
// Limit the worker's own buffers before a program can exhaust the tab with
// repeated prints. The upstream runner otherwise buffers output until exit.
const workerPath = dest + '/worker-java.js'
let worker = readFileSync(workerPath, 'utf8')
for (const [channel, buffer] of [
  ['Stdout', 'c'],
  ['Stderr', 'i'],
]) {
  const start = 'putchar' + channel + '=T=>{'
  if (!worker.includes(start + buffer + '+=String.fromCharCode(T&65535)')) {
    throw new Error('Review output limits after updating the Java runtime.')
  }
  worker = worker.replace(
    start,
    start + 'if(' + buffer + '.length>=2097152)throw Error("Program exceeded the output limit.");',
  )
}
// Patch the pinned Java worker at build time, failing closed on SDK changes.
// Reuse generated Wasm bytes only. mt() always creates a fresh program with
// new input, output buffers and static fields, including on a cache hit.
function patchWorker(before, after) {
  if (worker.split(before).length !== 2) throw new Error('Review Java worker optimizations after an SDK change.')
  worker = worker.replace(before, () => after)
}
patchWorker('Ie=t,z=(await Te(t+"compiler.wasm")).exports.createCompiler();let r=new Int8Array(await(await fetch(t+"compile-classlib-teavm.bin")).arrayBuffer()),s=new Int8Array(await(await fetch(t+"runtime-classlib-teavm.bin")).arrayBuffer());',
  `Ie=t;
   const library=async file=>new Int8Array(await (await fetch(t+file)).arrayBuffer());
   const [engine,r,s]=await Promise.all([Te(t+"compiler.wasm"),library("compile-classlib-teavm.bin"),library("runtime-classlib-teavm.bin")]);
   z=engine.exports.createCompiler();`)
patchWorker('async function pt(t,e,r,s="posix"){let o=z,',
  `let lastBuild;
   async function pt(t,e,r,s="posix"){
     if(lastBuild && t===lastBuild.source && e===lastBuild.mainClass){
       const result=await mt(lastBuild.bytes,r,s);
       return {...result,ok:result.error==null,exitCode:result.error==null?0:1,compileMs:0,generateMs:0};
     }
     let o=z,`)
patchWorker('let{stdout:x,stderr:k,runMs:b,error:v}=await mt(g,r,s);',
  'lastBuild={source:t,mainClass:e,bytes:g.slice()};let{stdout:x,stderr:k,runMs:b,error:v}=await mt(g,r,s);')
writeFileSync(workerPath, '// CodeLens changes: limit output, load in parallel, reuse the last build.\n' + worker)
for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) {
  cpSync(source + '/' + file, dest + '/' + file)
}
for (const family of ['inter', 'jetbrains-mono']) {
  cpSync(
    'node_modules/@fontsource-variable/' + family + '/LICENSE',
    dest + '/' + family + '-LICENSE.txt',
  )
}

const clang = 'node_modules/@live-codes/clang-wasm'
cpSync(clang + '/assets', 'public/cpp/clang-0.3.0', { recursive: true, dereference: true })
for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) {
  cpSync(clang + '/' + file, 'public/cpp/' + file)
}

const python = 'node_modules/@antonz/python-wasi'
mkdirSync('public/python', { recursive: true })
writeFileSync('public/python/cpython-3.12.0.bin', gzipSync(readFileSync(python + '/dist/python.wasm')))
for (const file of ['LICENSE', 'README.md']) cpSync(python + '/' + file, 'public/python/' + file)

for (const [file, count] of Object.entries(parts)) {
  const path = (file.endsWith('.gz') ? 'public/cpp/clang-0.3.0/bin/' : 'public/python/') + file
  const bytes = readFileSync(path)
  const size = Math.ceil(bytes.length / count)
  for (let i = 0; i < count; i++)
    writeFileSync(path + '.v1-' + i + '.bin', bytes.subarray(i * size, (i + 1) * size))
}
