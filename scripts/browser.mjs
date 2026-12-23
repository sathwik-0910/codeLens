import { testManual } from '../tests/manual-browser.js'
import { testInstagram } from '../tests/instagram-browser.js'
import { testWeb } from '../tests/web-browser.js'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'
import { testBundle, stubAccount } from '../tests/browser-services.js'
import { examples } from '../src/examples.js'
import { substring } from '../tests/coverage.js'
import assert from 'node:assert/strict'

const outDir = await testBundle()
// Serve the production security policy directly, including for worker assets.
// A request proxy can still be forwarding compiler bytes when the tab closes.
const config = JSON.parse(readFileSync('vercel.json', 'utf8'))
const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]))
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0, headers } })
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 300))
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const select = (name, value) => page.getByLabel(name, { exact: true }).selectOption(value)
  const text = (selector) => page.locator(selector).innerText()
  const bounds = async (selector) => {
    const box = await page.locator(selector).first().boundingBox()
    assert.ok(box, 'Missing ' + selector)
    return box
  }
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
    await button('Stop').waitFor({ state: 'hidden', timeout: 80000 })
    const message = await text('.output')
    console.log(mode, message.slice(0, 230))
    return message
  }
  await testInstagram(browser, outDir)
  await testWeb(browser, server.resolvedUrls.local[0])
  await testManual(browser, server.resolvedUrls.local[0])
  const tester = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await stubAccount(tester, true)
  await tester.goto(server.resolvedUrls.local[0])
  const tap = (name) => tester.getByRole('button', { name, exact: true }).click({ timeout: 6000 })
  await tester.getByText('Sign in to CodeLens').waitFor({ timeout: 6000 })
  assert.equal(await tester.locator('.cm-content').count(), 0)
  assert.ok(await tester.evaluate(() => document.body.scrollWidth <= innerWidth))
  if (process.env.SCREEN_DIR) await tester.screenshot({path: process.env.SCREEN_DIR + '/welcome-mobile.png'})
  await tap('Continue with Google')
  await tap('My account')
  await tester.getByText('Owner access').waitFor({ timeout: 6000 })
  await tap('Close')
  await tap('Test plans')
  assert.deepEqual(await tester.locator('.priceGrid s').allTextContents(), ['₹39', '₹79'])
  assert.deepEqual(await tester.locator('.priceGrid strong').allTextContents(), ['₹9', '₹49'])
  if (process.env.SCREEN_DIR) await tester.screenshot({path: process.env.SCREEN_DIR + '/offers-mobile.png'})
  await tester.locator('.priceGrid button').last().click()
  await tap('Test ₹49 for Max')
  await tester.getByText('Test payment verified. No charge or live subscription.').waitFor({ timeout: 6000 })
  await tester.close()
  await stubAccount(page)
  await page.goto(server.resolvedUrls.local[0])
  await page.evaluate(() => document.fonts.ready)
  await button('Continue with Google').waitFor()
  await shot('welcome')
  await button('Skip for now').click()
  await page.locator('.cm-content').waitFor()
  await page.reload()
  await page.locator('.cm-content').waitFor()
  assert.equal(await page.locator('.memberCount').count(), 0)
  await shot('guest')
  assert.equal((await exec()).trim(), '4\n11\n13\n22\n27')
  assert.equal(await text('.step'), 'Step 0 / 0')
  assert.match(await text('.planPreview'), /₹4.08\/mo/)
  assert.deepEqual(await page.locator('.planPreview s').allTextContents(), ['₹39', '₹79'])
  assert.deepEqual(await page.locator('.planPreview .offerPrice strong').allTextContents(), ['₹9', '₹49'])
  await shot('preview')
  await button('Dismiss offer').click()
  for (const lang of ['c', 'python']) {
    await select('Language', lang)
    assert.equal((await exec()).trim(), '4\n11\n13\n22\n27')
    assert.equal(await text('.step'), 'Step 0 / 0')
  }
  await select('Language','cpp')
  assert.equal((await exec()).trim(), '4\n11\n13\n22\n27')
  assert.equal(await text('.step'), 'Step 0 / 0')
  await select('Language','java')
  await button('Code history').click()
  assert.equal(await page.locator('.historyEntry').count(), 1)
  await button('Close history').click()
  await page.locator('.historyDialog').waitFor({ state: 'detached', timeout: 4000 })
  await button('Debug').click()
  await button('Continue with Google').click()
  await page.locator('.priceGrid button').last().click()
  assert.match(await text('.priceGrid'), /12 months/)
  await shot('plans')
  assert.ok(await button('Pay ₹49 for Max').isDisabled())
  await page.getByLabel('Mobile number for Cashfree checkout').fill('9999999999')
  await button('Pay ₹49 for Max').click({ timeout: 5000 })
  await button('Back to debugger').click({ timeout: 6000 })
  await button('Code history').click()
  assert.equal(await page.locator('.historyEntry').count(), 0)
  await button('Close history').click()
  await page.locator('.historyDialog').waitFor({ state: 'detached', timeout: 4000 })
  assert.match(await text('.expires'), /Expires/)
  for (const lang of ['c', 'python']) {
    await select('Language', lang)
    const c = lang === 'c'
    const file = c ? 'main.c' : 'main.py'
    assert.equal((await exec('Debug')).trim(), '4\n11\n13\n22\n27')
    assert.equal(await text('.step'), c ? 'Step 1 / 19' : 'Step 1 / 18')
    assert.equal(await page.locator('.cell').count(), 5)
    await button('Last step').click()
    await shot(lang)
    await edit(c ? '#include <stdio.h>\nint main(void){int n;scanf("%d",&n);printf("%d",n*3);}'
      : 'n = int(input())\nprint(n*4)')
    await page.locator('#stdin').fill(c ? '14' : '11')
    assert.equal((await exec('Debug')).trim(), c ? '42' : '44')
    const saved = page.waitForEvent('download')
    await button('Download ' + (c ? 'C' : 'Python') + ' file').click()
    assert.equal((await saved).suggestedFilename(), file)
    await edit(c ? 'int main(){oops;}' : 'print(1/0)')
    assert.ok((await exec()).includes(file + ':1'))
    await edit(c ? 'int main(){for(;;){}}' : 'while True:\n    pass')
    await button('Run').click()
    await button('Stop').click()
    await page.getByText('Execution stopped.', {exact:false}).first().waitFor({timeout:5000})
    await button('Code history').click()
    assert.equal(await page.locator('.historyEntry').count(), 3)
    await button('Close history').click()
    await page.locator('.historyDialog').waitFor({state:'detached',timeout:4000})
  }
  await select('Language', 'c')
  assert.equal(await page.locator('#stdin').inputValue(), '14')
  assert.match(await text('.cm-content'), /for\(;;\)/)
  await select('Language','cpp')
  await exec('Debug')
  assert.equal(await text('.step'), 'Step 1 / 19')
  assert.equal(await page.locator('.cell').count(), 5)
  await button('Last step').click()
  await shot('cpp')
  await edit('#include <iostream>\n#include <list>\nint main(){std::list<int> nums={10,20,30};nums.push_back(40);std::cout << nums.back();}')
  assert.equal((await exec('Debug')).trim(), '40')
  await button('Last step').click()
  assert.equal(await page.locator('.linkNode').count(), 4)
  await checkList()
  await shot('cpp-list')
  await edit('#include <iostream>\nint main(){ int n; std::cin >> n; std::cout << n*3; }')
  await page.locator('#stdin').fill('14')
  assert.equal((await exec()).trim(), '42')
  await page.locator('#stdin').fill('21')
  assert.equal((await exec()).trim(), '63')
  await edit('int main(){for(;;){}}')
  await button('Run').click()
  await button('Stop').click()
  await page.getByText('Execution stopped.', {exact:false}).first().waitFor({timeout:5000})
  await edit('int main(){oops;}')
  assert.match(await exec(), /main.cpp:1/)
  await select('Language','java')
  await exec('Debug')
  await page.locator('.cell').first().waitFor({ timeout: 5000 })
  assert.equal(await text('.step'), 'Step 1 / 18')
  assert.equal(await page.getByLabel('Examples', { exact: true }).count(), 0)
  assert.equal(await page.getByLabel('Diagram type', { exact: true }).count(), 0)
  await edit('import java.util.*; class Main { static int calls; public static void main(String[] args) { Scanner sc = new Scanner(System.in); System.out.println(++calls + sc.nextInt()); }}')
  await page.locator('#stdin').fill('10')
  assert.equal((await exec()).trim(), '11')
  await page.locator('#stdin').fill('50')
  assert.equal((await exec()).trim(), '51')
  assert.match(await text('.step'), /^Step 1 \/ [1-9]/)
  await edit(substring.source)
  assert.match(await text('.inputLabel'), /2 strings/)
  await page.locator('#stdin').fill('')
  assert.match(await exec('Debug'), /Enter 2 strings.*0 provided/)
  await page.locator('#stdin').fill(substring.input)
  assert.equal((await exec('Debug')).trim(), substring.output)
  assert.equal(await text('.step'), 'Step 1 / 104')
  assert.equal(await page.locator('.loops .group').count(), 6)
  const scrub = (step) => page.getByLabel('Execution step').fill(String(step))
  await scrub(6)
  assert.equal(await text('.line'), 'Ln 13')
  assert.equal(await page.locator('.matrix .cell').count(), 36)
  assert.match(await text('.message'), /6 rows and 6 columns/)
  await scrub(12)
  assert.equal(await text('.matrix .cell.lit'), '1')
  assert.match(await text('.message'), /dp\[1\]\[1\]/)
  await scrub(18)
  assert.equal(await text('.matrix .cell.lit'), '0')
  assert.match(await text('.message'), /dp\[1\]\[2\]/)
  const matrixVisible = () => page.locator('.matrix .cell.lit').evaluate(cell => {
    const box = cell.getBoundingClientRect()
    return [cell.closest('.canvas'), cell.closest('.structureBody')].every(parent => {
      const area = parent.getBoundingClientRect()
      return box.top >= area.top && box.bottom <= area.bottom && box.right <= area.right
    })
  })
  assert.ok(await matrixVisible())
  const split = await bounds('.split-columns')
  await page.mouse.move(split.x + split.width / 2, split.y + 100)
  await page.mouse.down()
  await page.mouse.move(split.x - 90, split.y + 100, { steps: 6 })
  await page.mouse.up()
  await page.locator('.split-visual').press('ArrowDown')
  assert.equal(await text('.step'), 'Step 18 / 104')
  assert.ok(await matrixVisible())
  assert.equal((await text('.output')).trim(), substring.output)
  await page.locator('.split-columns').press('Enter')
  await page.locator('.split-visual').press('Enter')
  await shot('substring')
  await page.setViewportSize({ width: 390, height: 800 })
  await scrub(96)
  await scrub(18)
  assert.ok(await matrixVisible())
  await shot('substring-mobile')
  await page.setViewportSize({ width: 1360, height: 820 })
  await button('Last step').click()
  assert.equal(await text('.step'), 'Step 104 / 104')
  await page.locator('#stdin').fill('')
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
  await page.waitForTimeout(1150)
  assert.equal(await text('.step'), 'Step 1 / 29')
  assert.ok(await button('Play steps').isVisible())
  const firstCell = await bounds('.cell')
  const firstArray = await bounds('[data-variable="a"]')
  await button('Last step').click()
  assert.deepEqual(await bounds('.cell'), firstCell)
  assert.deepEqual(await bounds('[data-variable="a"]'), firstArray)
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
  assert.deepEqual(await bounds('.cell'), firstCell)
  assert.deepEqual(await bounds('[data-variable="a"]'), firstArray)
  assert.match(await text('.message'), /3 × 2 = 6/)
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
  await checkDrag('array', '[data-kind="array"]')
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
    if (id === 'linked') await checkList()
    if (id === 'matrix') await checkMatrixResize()
    await checkDrag(id, selector === '.scalar' ? '.scalar[data-variable]' : '[data-kind="' + id + '"]')
    await shot(id)
  }
  async function checkDrag(id, selector) {
    const card = page.locator('.canvas ' + selector).nth(id === 'variables' ? 1 : 0)
    const header = card.locator('.boxMove')
    const grip = card.locator('.boxGrip')
    const step = await text('.step')
    const drag = async (target, dx, dy) => {
      await target.scrollIntoViewIfNeeded()
      const b = await target.boundingBox()
      const x = b.x + b.width / 2, y = b.y + b.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 6 })
      await page.mouse.up()
    }
    const offset = () => card.evaluate(el => {
      const a = el.getBoundingClientRect(), b = el.parentElement.getBoundingClientRect()
      return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }
    })
    const before = await offset()
    const near = (a,b) => assert.ok(Math.abs(a-b) <= 1, id + ': expected ' + b + ', got ' + a)
    await drag(header, 32, 14)
    const moved = await offset()
    near(moved.x, before.x + 32)
    near(moved.y, before.y + 14)
    assert.equal(await header.getAttribute('aria-pressed'), 'false')
    const dy = before.h > 270 ? -35 : 36
    await drag(grip, 64, dy)
    const larger = await offset()
    near(larger.w, before.w + 64)
    near(larger.h, before.h + dy)
    near(larger.x, moved.x)
    near(larger.y, moved.y)
    if (id === 'variables') {
      for (let i = 0; i < 5; i++) {
        await grip.press('Shift+ArrowDown')
        await grip.press('Shift+ArrowUp')
      }
      assert.deepEqual(await offset(), larger, 'Repeated resizes must preserve the exact origin')
    }
    await header.press('Shift+ArrowRight')
    near((await offset()).x, moved.x + 1)
    assert.equal(await text('.step'), step)
    await shot('adjusted-' + id)
    await button('Reset box layout').click()
    assert.deepEqual(await offset(), before)
    console.log('Adjusted', id)
  }
  async function checkMatrixResize() {
    const card = '[data-kind="matrix"]'
    const handle = page.locator(card + ' .boxGrip')
    const initial = await bounds(card)
    const cell = await bounds('.matrix .cell')
    const grip = await bounds(card + ' .boxGrip')
    const step = await text('.step')
    await page.mouse.move(grip.x + 12, grip.y + 12)
    await page.mouse.down()
    await page.mouse.move(grip.x + 102, grip.y + 82, { steps: 6 })
    await page.mouse.up()
    const larger = await bounds(card)
    assert.ok(larger.width >= initial.width + 85 && larger.height >= initial.height + 65)
    assert.ok((await bounds('.matrix .cell')).width > cell.width)
    assert.ok((await bounds('.matrix .cell')).height > cell.height)
    assert.equal(await text('.step'), step)
    await button('Previous step').click()
    assert.equal((await bounds(card)).width, larger.width)
    await handle.press('ArrowLeft')
    assert.equal((await bounds(card)).width, larger.width - 12)
    await button('Next step').click()
    assert.equal(await text('.step'), step)
    await shot('matrix-resized')
    await handle.dblclick()
    assert.equal((await bounds(card)).width, initial.width)
    assert.equal((await bounds(card)).height, initial.height)
    assert.ok(await page.locator(card + ' .structureBody').evaluate(el =>
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1))
  }
  async function checkList() {
    const body = page.locator('.structureBody').filter({has: page.locator('.linkNode')}).first()
    assert.ok(await body.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1),
      'Linked nodes, arrows and tail fit without inner scrollbars')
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
  const aBox = await bounds('[data-variable="a"]')
  const aValue = await bounds('[data-variable="a"] strong')
  assert.match(await text('.message'), /a and put 5/)
  await button('Next step').click()
  assert.equal(await page.locator('.canvas .scalar').count(), 2)
  const bBox = await bounds('[data-variable="b"]')
  assert.deepEqual(await bounds('[data-variable="a"]'), aBox)
  assert.deepEqual(await bounds('[data-variable="a"] strong'), aValue)
  assert.deepEqual(await page.locator('.scalar strong').allTextContents(), ['5', '6'])
  await button('Next step').click()
  assert.equal(await page.locator('.canvas .scalar').count(), 3)
  assert.deepEqual(await bounds('[data-variable="a"]'), aBox)
  assert.deepEqual(await bounds('[data-variable="b"]'), bBox)
  assert.match(await text('.message'), /5 \+ 6 = 11/)
  await shot('boxes')
  await button('Next step').click()
  assert.deepEqual(await bounds('[data-variable="a"]'), aBox)
  await button('Previous step').click()
  assert.deepEqual(await bounds('[data-variable="b"]'), bBox)

  await edit(
    'int a = 5;\nint[] nums = {1, 2};\nint b = 6;\nint[] more = {3, 4};\nnums[0] = 123456789;\na = -1000000;\nSystem.out.println(nums[0]);',
  )
  assert.equal((await exec()).trim(), '123456789')
  const anchor = await bounds('[data-variable="a"]')
  await button('Next step').click()
  const nums = await bounds('[data-variable="nums"]')
  const secondCell = await bounds('[data-variable="nums"] .unit:nth-child(2) .cell')
  for (let n = 3; n <= 7; n++) {
    await button('Next step').click()
    assert.deepEqual(await bounds('[data-variable="a"]'), anchor)
    assert.deepEqual(await bounds('[data-variable="nums"]'), nums)
    assert.deepEqual(await bounds('[data-variable="nums"] .unit:nth-child(2) .cell'), secondCell)
  }
  assert.deepEqual(await page.locator('.cell').allTextContents(), ['123456789', '2', '3', '4'])
  assert.ok(
    await page
      .locator('.cell')
      .first()
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  )
  await button('more').click()
  assert.equal(
    await page.locator('[data-variable="more"] .structTitle').getAttribute('aria-pressed'),
    'true',
  )
  assert.deepEqual(await page.locator('.scalar strong').allTextContents(), ['-1000000', '6'])
  await shot('mixed')
  await edit('int x = 10 / 0;')
  const divZero = await exec('Debug')
  assert.match(divZero, /ArithmeticException|Division by zero/i)
  assert.ok(!divZero.includes('decorateException'))
  await page.getByRole('button', { name: 'Report' }).click()
  await page.getByRole('dialog').waitFor({ state: 'visible' })
  assert.match(await page.getByRole('dialog').innerText(), /mailforsathwik@gmail\.com/)
  const dialog = page.getByRole('dialog')
  const details = page.locator('#bug-details')
  const report = 'Input #2 & output? + 100% ✓'
  await details.fill(report)
  const send = dialog.getByRole('link', { name: 'Send by email' })
  const mail = async () => new URL(await send.getAttribute('href'))
  assert.equal((await mail()).protocol, 'mailto:')
  assert.equal((await mail()).pathname, 'mailforsathwik@gmail.com')
  assert.equal((await mail()).searchParams.get('subject'), 'CodeLens Java Bug Report')
  assert.ok((await mail()).searchParams.get('body').includes(report))
  assert.ok(!(await mail()).searchParams.get('body').includes('int x = 10 / 0;'))
  await dialog.getByRole('checkbox').check()
  assert.ok((await mail()).searchParams.get('body').includes('int x = 10 / 0;'))
  // Suppress only the external handler. Exercise the real click and React update.
  await send.evaluate((el) => el.addEventListener('click', (e) => e.preventDefault(), { once: true }))
  await send.click()
  await page.waitForTimeout(400)
  assert.ok(await dialog.isVisible())
  assert.equal(await details.inputValue(), report)
  assert.match(await dialog.innerText(), /Your draft stays here/)
  for (const name of ['Gmail', 'Outlook']) {
    const href = new URL(await dialog.getByRole('link', { name }).getAttribute('href'))
    assert.equal(href.hostname, name === 'Gmail' ? 'mail.google.com' : 'outlook.live.com')
    assert.equal(href.searchParams.get('to'), (await mail()).pathname)
    assert.equal(href.searchParams.get('body'), (await mail()).searchParams.get('body'))
  }
  await shot('report')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Report' }).click()
  assert.equal(await details.inputValue(), report)
  assert.equal(await dialog.getByRole('checkbox').isChecked(), false)
  await page.reload()
  await page.getByRole('button', { name: 'Report' }).click()
  assert.equal(await details.inputValue(), report)
  await dialog.getByRole('button', { name: 'Close' }).click()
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
    const position = async () =>
      page
        .locator('.cell')
        .first()
        .evaluate((el) => {
          const root = el.closest('.canvas').getBoundingClientRect(),
            cell = el.getBoundingClientRect()
          return [cell.x - root.x, cell.y - root.y]
        })
    const start = await position()
    await button('Next step').click()
    assert.deepEqual(await position(), start)
    await button('First step').click()
  }
  await page.setViewportSize({ width: 390, height: 800 })
  await button('Code history').click()
  const searchHistory = page.getByLabel('Search code history')
  await searchHistory.fill('no such program')
  assert.equal(await page.locator('.historyEntry').count(), 0)
  await searchHistory.fill('read and double')
  await shot('history-mobile')
  assert.ok((await page.locator('.historyEntry').count()) > 0)
  await page.locator('.historyEntry').first().click()
  assert.match(await text('.historyPreview'), /reader.nextInt/)
  await button('Restore code').click()
  assert.equal(await page.locator('#stdin').inputValue(), '1 2 3 4 5')
  assert.equal(await text('.step'), 'Step 0 / 0')
  await page.setViewportSize({ width: 1360, height: 820 })
  await page.reload()
  await button('My account').waitFor()
  await button('Code history').click()
  await searchHistory.fill('print')
  await shot('history')
  const total = await page.locator('.historyEntry').count()
  assert.ok(total > 1)
  await page.locator('.historyEntry').first().click()
  await button('Remove').click()
  await button('Delete').click()
  assert.equal(await page.locator('.historyEntry').count(), total - 1)
  await button('Clear history').click()
  await button('Delete').click()
  assert.equal(await page.locator('.historyEntry').count(), 0)
  await button('Close history').click()
  await page.locator('.historyDialog').waitFor({ state: 'detached', timeout: 4000 })
  await button('My account').click()
  await button('Sign out').click()
  await button('Skip for now').click()
  await button('View plans').waitFor()
  assert.equal(await text('.step'), 'Step 0 / 0')
  assert.deepEqual(errors, [])
  console.log('Browser checks passed')
} finally {
  console.log(errors)
  await browser.close()
  await server.close()
}
