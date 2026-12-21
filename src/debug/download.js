import { parts } from '../../shared/runtimeParts.js'

const fetchFile = self.fetch.bind(self)
const queue = []
let completed = 0, active = 0
function schedule() {
  while (active < 6 && queue.length) {
    active++
    queue.shift()().finally(() => { active--; schedule() })
  }
}

function piece(url) {
  return new Promise((resolve, reject) => {
    queue.push(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await fetchFile(url, { credentials: 'omit', redirect: 'error' })
          if (!response.ok) throw new Error('Runtime download failed.')
          const data = await response.blob()
          if (!data.size) throw new Error('Empty runtime download.')
          completed += data.size
          self.postMessage({ progress: completed })
          resolve(data)
          return
        } catch (error) {
          if (attempt) reject(error)
        }
      }
    })
    schedule()
  })
}

// Reassemble in source order. Each failed request retries just that part.
export async function download(url) {
  const n = parts[url.split('/').at(-1)]
  const files = await Promise.all(Array.from({ length: n }, (_, i) => piece(url + '.v1-' + i + '.bin')))
  return new Response(new Blob(files), { headers: { 'Content-Type': 'application/octet-stream' } })
}

export function installClangDownloads(base) {
  const assets = new Map()
  for (const file of Object.keys(parts).filter(name => name.endsWith('.gz'))) {
    const url = new URL('bin/' + file, base).href
    // Begin the linker in parallel with the compiler. Keep the compressed
    // result only until the runtime requests it.
    const pending = download(url).catch(() => null)
    assets.set(url, pending)
  }
  // Scoped to the Clang worker and these three exact, same-origin URLs.
  self.fetch = async (input, options) => {
    const url = String(input)
    const pending = assets.get(url)
    if (pending) {
      assets.delete(url)
      const response = await pending
      if (response) return response
    }
    return fetchFile(input, options)
  }
}
