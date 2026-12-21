import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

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
writeFileSync(workerPath, '// CodeLens change: limit each console buffer to 2 Mi characters.\n' + worker)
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
cpSync(clang + '/assets', 'public/cpp', { recursive: true, dereference: true })
for (const file of ['LICENSE', 'THIRD-PARTY-NOTICES.md']) {
  cpSync(clang + '/' + file, 'public/cpp/' + file)
}

const python = 'node_modules/@antonz/python-wasi'
mkdirSync('public/python', { recursive: true })
writeFileSync('public/python/cpython-3.12.0.bin', gzipSync(readFileSync(python + '/dist/python.wasm')))
for (const file of ['LICENSE', 'README.md']) cpSync(python + '/' + file, 'public/python/' + file)
