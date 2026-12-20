import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
const page = await browser.newPage({ viewport: { width: 1360, height: 820 } })
page.setDefaultTimeout(4500)
const errors = []
page.on('pageerror', e => errors.push(e.message))
const locate = selector => page.locator(selector)
const size = async (selector, dim) => (await locate(selector).boundingBox())[dim]
const shot = async name => {
  if (process.env.SCREEN_DIR) await page.screenshot({ path: process.env.SCREEN_DIR + '/' + name + '.png', fullPage: true })
}
async function drag(handle, dx, dy) {
  const box = await locate('.split-' + handle).boundingBox()
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}
async function edit(text) {
  await locate('.cm-content').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText(text)
}
async function choose(text, key) {
  const option = locate('.cm-tooltip-autocomplete [aria-selected] .cm-completionLabel')
  await option.waitFor()
  assert.equal(await option.innerText(), text)
  await page.waitForTimeout(90)
  await page.keyboard.press(key)
  await locate('.cm-tooltip-autocomplete').waitFor({state:'hidden'})
}
try {
  await page.route('**/api/lens?*', route => route.fulfill({ json: { config:null } }))
  await page.goto(server.resolvedUrls.local[0])
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await locate('.cm-content').waitFor()
  const width = await size('.leftPanel', 'width')
  const height = await size('.stage', 'height')
  const consoleHeight = await size('.consoleGrid', 'height')
  await drag('columns', -140, 0)
  assert.ok(Math.abs(await size('.leftPanel','width') - width + 140) < 2)
  await drag('editor', 0, 60)
  assert.ok(Math.abs(await size('.consoleGrid','height') - consoleHeight + 60) < 2)
  assert.equal(await size('.stage','height'), height)
  await drag('visual', 0, -120)
  assert.ok(Math.abs(await size('.stage','height') - height + 120) < 2)
  await page.reload()
  await locate('.cm-content').waitFor()
  assert.ok(Math.abs(await size('.leftPanel','width') - width + 140) < 2)
  await locate('.split-columns').press('ArrowRight')
  assert.ok(Math.abs(await size('.leftPanel','width') - width + 128) < 2)
  await locate('.split-columns').dblclick()
  assert.equal(await size('.leftPanel','width'), width)
  for (const name of ['editor', 'visual']) await locate('.split-' + name).press('Enter')
  assert.equal(await size('.stage','height'), height)
  await page.getByLabel('Expand visualizer').click()
  assert.ok(await size('.rightPanel','width') > 1200)
  await page.getByLabel('Restore editor').click()
  console.log('Split panes, saved sizes, keyboard control, reset and expand passed')

  await edit('class Main {\n    public static void main(String[] args) {\n        int total = 42;\n        ')
  await page.keyboard.type('System.out.pr')
  await locate('.cm-tooltip-autocomplete').waitFor()
  await shot('suggest-java')
  await page.keyboard.type('intl')
  await choose('println','Tab')
  assert.match(await locate('.cm-content').innerText(), /System\.out\.println\(\)/)
  await page.keyboard.type('tot')
  await choose('total', 'Enter')
  assert.match(await locate('.cm-content').innerText(), /println\(total\)/)
  await edit('Scanner input = new Scanner(System.in);\ninput')
  await page.keyboard.type('.nextI')
  await choose('nextInt', 'Tab')
  const before = await size('#stdin','width')
  await drag('input', -75, 0)
  assert.ok(Math.abs(await size('#stdin','width') - before - 75) < 2)
  await edit('// no suggestions ')
  await page.keyboard.type('sout')
  await page.waitForTimeout(250)
  assert.equal(await locate('.cm-tooltip-autocomplete').count(),0)
  await edit(' ')
  await page.keyboard.type('sout')
  await choose('sout','Enter')
  assert.match(await locate('.cm-content').innerText(), /System\.out\.println\(\);/)
  await page.keyboard.press('Control+Space')
  await locate('.cm-tooltip-autocomplete').waitFor()
  await page.keyboard.press('Escape')
  await page.getByLabel('Language').selectOption('cpp')
  await edit('#include <vector>\nint main() {\n    std::vector<int> values;\n    values')
  await page.keyboard.type('.pu')
  await locate('.cm-tooltip-autocomplete').waitFor()
  await shot('suggest-cpp')
  await choose('push_back','Tab')
  assert.match(await locate('.cm-content').innerText(), /values\.push_back\(\)/)
  await edit('#include <iostream>\nint main() {\n    ')
  await page.keyboard.type('cou')
  await choose('cout', 'Enter')
  assert.match(await locate('.cm-content').innerText(), /std::cout << ;/)
  await edit('std::')
  await page.keyboard.type('cou')
  await choose('cout', 'Tab')
  assert.equal((await locate('.cm-content').innerText()).trim(), 'std::cout << ;')
  console.log('Java and C++ completions, snippet insertion, identifiers and comments passed')

  for (const width of [820, 781, 768, 390, 320]) {
    await page.setViewportSize({width, height:800})
    await page.waitForTimeout(100)
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width)
    for (const selector of ['.file','.vizBar','.tabs','.consoleBar'])
      assert.ok(await locate(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), selector + ' clipped at ' + width)
    if (width === 390) {
      const initial = await size('.stage','height')
      await locate('.split-visual').scrollIntoViewIfNeeded()
      await drag('visual', 0, 45)
      assert.ok(Math.abs(await size('.stage','height') - initial - 45) < 2)
    }
    await shot('panels-' + width)
  }
  assert.deepEqual(errors, [])
  console.log('Responsive layout and stacked panel resizing passed')
} catch (error) {
  await shot('workspace-failure')
  console.error(errors)
  throw error
} finally {
  await browser.close()
  await server.close()
}
