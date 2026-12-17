import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { instrument, decode } from '../src/debug/instrument.js'
import { examples } from '../src/examples.js'
import { programs } from '../tests/coverage.js'
import { timeline } from '../src/debug/timeline.js'
import { pick, diagramKind } from '../src/debug/model.js'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'java/THIRD-PARTY-NOTICES.md')
  await page.addScriptTag({ url: '/java/java-wasm.iife.js' })
  await page.evaluate(async () => {
    window.rt = await JavaWasm.createRuntime()
  })
  const java = readFileSync('src/debug/Recorder.java', 'utf8')
  const results = {}
  for (const { title, source, input, output, passes, views } of programs) {
    const { debug, mainClass, sites } = instrument(source, java, '@@T@@')
    const result = await page.evaluate(
      ({ debug, input, mainClass }) => rt.run(debug, { input, mainClass }),
      { debug, input, mainClass },
    )
    assert.ok(result.ok, title + ' ' + result.error)
    const data = decode(result.stdout, '@@T@@', sites)
    assert.equal(data.output.trim(), output, title)
    assert.ok(data.frames.length, title + ' no trace')
    if (passes)
      assert.deepEqual(
        timeline(data.frames).groups.map((g) => g.starts.length),
        passes,
        title,
      )
    if (views) {
      let previous
      assert.deepEqual(
        data.frames.map((frame, i) => {
          const v = pick(frame, null, data.frames[i - 1], previous)
          previous = v.name
          return diagramKind(frame, v)
        }),
        views,
        title,
      )
    }
    console.log('Verified', title)
  }
  for (const { id, source, input } of examples) {
    const { mainClass, debug, plain, sites } = instrument(source, java, '@@T@@')
    const run = (source) =>
      page.evaluate(({ source, input, mainClass }) => rt.run(source, { input, mainClass }), {
        source,
        input,
        mainClass,
      })
    const result = await run(debug)
    assert.ok(result.ok, id + ' ' + result.error)
    const data = decode(result.stdout, '@@T@@', sites)
    const normal = await run(plain)
    assert.ok(normal.ok, normal.error)
    assert.equal(data.output, normal.stdout, id + ' altered output')
    assert.ok(data.frames.length, id + ' missing frames')
    results[id] = { source, input, ...data }
    console.log(
      id,
      data.frames.length,
      JSON.stringify(data.output),
      JSON.stringify(data.frames.at(-1).heap).slice(0, 250),
    )
  }
  if (process.argv.includes('--write'))
    writeFileSync('src/samples.json', JSON.stringify(results, null, 2) + '\n')
  else assert.deepEqual(results, JSON.parse(readFileSync('src/samples.json', 'utf8')))
} finally {
  await browser.close()
  await server.close()
}
