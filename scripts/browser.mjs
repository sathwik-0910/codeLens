import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'
import { examples } from '../src/examples.js'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } })
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]))
  await page.route('**/*', async (route) => {
    const response = await route.fetch()
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } })
  })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 300))
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const select = (name, value) => page.getByLabel(name, { exact: true }).selectOption(value)
  const text = (selector) => page.locator(selector).innerText()
  const shot = async (id) => {
    if (!process.env.SCREEN_DIR) return
    await page.waitForTimeout(330)
    await page.screenshot({ path: process.env.SCREEN_DIR + '/' + id + '.png', fullPage: true })
  }
  const edit = async (code) => {
    await page.locator('.cm-content').click()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.insertText(code)
  }
  const exec = async (mode = 'Run') => {
    await button(mode).click()
    await button('Stop').waitFor({ state: 'hidden', timeout: 24500 })
    const message = await text('.output')
    console.log(mode, message.slice(0, 230))
    return message
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(() => document.fonts.ready)
  await page.locator('.cell').first().waitFor({ timeout: 5000 })
  assert.equal(await text('.step'), 'Step 1 / 18')
  assert.equal(await page.getByLabel('Examples', { exact: true }).count(), 0)
  assert.equal(await page.getByLabel('Diagram type', { exact: true }).count(), 0)
  const arrayProgram = [
    'import java.util.Scanner;',
    'class Main {',
    '    public static void main(String[] args) {',
    '        // Read and double five integers.',
    '        int []a = new int[5];',
    '        Scanner reader = new Scanner(System.in);',
    '        for (int j=0; j<5; ++j) {',
    '            a[j] = reader.nextInt();',
    '            a[j] *= 2;',
    '        }',
    '        for (int j=0; j<5; j++)',
    '            System.out.println(a[j]);',
    '    }',
    '}',
  ].join('\n')
  await edit(arrayProgram)
  assert.match(await text('.inputLabel'), /5 integers/)
  assert.match(await exec(), /Enter 5 integers/)
  await page.locator('textarea').fill('1 2 3 4 5')
  const expected = '2\n4\n6\n8\n10\n'
  assert.equal(await exec(), expected)
  await button('Debug').click()
  assert.equal(await text('.step'), 'Step 1 / 29')
  assert.equal(await text('.output'), expected)
  assert.match(await text('.line'), /5$/)
  assert.deepEqual(await page.locator('.cell').allTextContents(), ['0', '0', '0', '0', '0'])
  const alignment = await page.evaluate(() => {
    const line = document.querySelector('.executed')
    const gutter = [...document.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].find(
      (el) => el.textContent === '5',
    )
    return Math.abs(line.getBoundingClientRect().top - gutter.getBoundingClientRect().top)
  })
  assert.ok(alignment < 2, 'Line alignment off by ' + alignment)
  await page.locator('.group').first().click()
  assert.equal(await page.locator('.passes button').count(), 5)
  await button('Iteration 3 of loop on line 7').click()
  await button('Next step').click()
  assert.equal(await text('.cell.lit'), '3')
  await button('Next step').click()
  assert.equal(await text('.cell.lit'), '6')
  assert.equal(await text('.output'), expected)
  await shot('desk')
  await button('Previous step').click()
  assert.equal(await text('.cell.lit'), '3')
  await button('Last step').click()
  await button('Iteration 4 of loop on line 11').click()
  await button('Next step').click()
  assert.equal((await text('.output mark')).trim(), '8')
  await button('First step').click()
  await page.locator('.cm-gutterElement').getByText('8', { exact: true }).first().click()
  assert.equal(await text('.cell.lit'), '1')
  for (const [id, selector] of Object.entries({
    stack: '.slab',
    tree: 'circle',
    graph: 'circle',
    linked: '.cell',
    matrix: '.cell',
    queue: '.cell',
    map: '.pair',
    variables: '.scalar',
    recursion: '.scalar',
  })) {
    const sample = examples.find((e) => e.id === id)
    await edit(sample.source)
    if (sample.input) await page.locator('textarea').fill(sample.input)
    await exec()
    if (await button('Last step').isEnabled()) await button('Last step').click()
    await page
      .locator('.canvas ' + selector)
      .first()
      .waitFor({ timeout: 2500 })
    await shot(id)
  }
  await button('Expand visualizer').click()
  await button('Restore editor').click()

  await edit(
    'public class Test { public static void main(String[] args) {\n  int[] a = {2, 4, 6};\n  int sum = 0;\n  for (int n : a) sum += n;\n  System.out.println(sum);\n}}',
  )
  assert.equal((await exec()).trim(), '12')
  assert.equal(await page.locator('.cell').count(), 3)
  assert.equal((await exec('Debug')).trim(), '12')
  assert.equal(await text('.step'), 'Step 1 / 9')
  await select('Playback speed', '4')
  await button('Play steps').click()
  await page.waitForTimeout(650)
  await button('Pause').click()
  assert.notEqual(await text('.step'), 'Step 1 / 9')
  await edit('class Main { public static void main(String[] args){int x = ;} }')
  assert.match(await exec(), /Main.java:1/)
  await edit(
    'import java.util.*;\nclass Main {public static void main(String[] args){Scanner s=new Scanner(System.in);int n=s.nextInt();System.out.println(n*2);}}',
  )

  await page.locator('textarea').fill('28\n')
  assert.equal((await exec()).trim(), '56')
  await edit(
    'class Main { static class Node { int data; Node next; Node(int d){data=d;} } public static void main(String[] args){ Node a=new Node(3); a.next=new Node(7); a.next.next=a; System.out.println(a.next.data); }}',
  )
  assert.equal((await exec()).trim(), '7')
  if (await button('Last step').isEnabled()) await button('Last step').click()
  assert.equal(await page.locator('.cell').count(), 2)
  assert.match(await text('.canvas'), /↩ 3/)
  await edit(
    'class Main { public static void main(String[] args) { int[][] edges={{1,2},{2,3},{3,1}}; System.out.println(edges[0][1]); }}',
  )
  assert.equal((await exec()).trim(), '2')
  assert.equal(await page.locator('svg.network circle').count(), 3)
  assert.match(await text('.detected'), /Edge list/)
  await edit(
    'class Main {static int n=0; public static void main(String[] args) { int[] a=new int[4]; while(n<4){ a[n]=n*n; n++; } System.out.println(java.util.Arrays.toString(a)); }}',
  )
  assert.equal((await exec()).trim(), '[0, 1, 4, 9]')
  assert.equal(await page.locator('.cell').count(), 4)
  await edit(
    'class Main {public static void main(String[] args){for(int i=0;i<500;i++) System.out.print(""); System.out.println("finished");}}',
  )
  const limited = await exec()
  assert.match(limited, /finished/)
  assert.match(limited, /Trace limit/)
  await edit('class Main { public static void main(String[] args){while(true){} } }')
  await button('Debug').click()
  await button('Stop').click()
  assert.match(await text('.output'), /stopped/)
  await edit('public class Main {public static void main(String[] args){System.out.println(42);}}')
  assert.equal((await exec()).trim(), '42')
  await edit('int a = 5;\nint b = 6;\nint c = a + b;\nSystem.out.println(c);')
  assert.equal((await exec('Debug')).trim(), '11')
  assert.equal(await text('.step'), 'Step 1 / 4')
  assert.equal(await page.locator('.canvas .scalar').count(), 1)
  await button('Next step').click()
  assert.equal(await page.locator('.canvas .scalar').count(), 2)
  await button('Next step').click()
  assert.equal(await page.locator('.canvas .scalar').count(), 3)
  await edit('int x = 10 / 0;')
  const divZero = await exec('Debug')
  assert.match(divZero, /ArithmeticException|Division by zero/i)
  assert.ok(!divZero.includes('decorateException'))
  await page.getByRole('button', { name: 'Report' }).click()
  await page.getByRole('dialog').waitFor({ state: 'visible' })
  assert.match(await page.getByRole('dialog').innerText(), /mailforsathwik@gmail\.com/)
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await edit(
    'class Main { public static void main(String[] args) { int i=0; String line="x".repeat(1000); while(i++ < 2500) System.out.println(line); }}',
  )
  assert.match(await exec(), /exceeded the output limit/)
  await edit(arrayProgram)
  await page.locator('textarea').fill('1 2 3 4 5')
  await exec('Debug')
  for (const width of [320, 390, 768, 820, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    await shot('array' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  console.log(errors)
  await browser.close()
  await server.close()
}
