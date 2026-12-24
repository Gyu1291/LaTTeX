// Run with an isolated Chromium profile, the real extension, real CodeMirror,
// and a local replacement for the upstream Overleaf site and Codex executable.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { mkdtempSync, mkdirSync, copyFileSync, chmodSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
import { harness } from './harness.mjs'
const full = process.argv.includes('--extension')
import { extensionId } from '../host/identity.mjs'

const home = mkdtempSync(join(tmpdir(), 'lattex-browser-'))
const bin = join(home, 'codex')
copyFileSync('test/fake-cli.mjs', bin)
chmodSync(bin, 0o700)
const env = {
  ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'),
  XDG_DATA_HOME: join(home, '.local/share'), XDG_CACHE_HOME: join(home, '.cache'),
  PATH: home + ':' + process.env.PATH, TEST_LOGIN: 'Logged in using ChatGPT',
}
const setup = (...args) => execFileSync(process.execPath,
  ['host/setup.mjs', '--chromium', ...args], { env, stdio: 'inherit' })
const ext = resolve('extension')
mkdirSync('test/out', { recursive: true })
setup()
let context
try {
  context = await chromium.launchPersistentContext(join(home, 'profile'), {
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true, ignoreDefaultArgs: full ? ['--disable-extensions'] : [],
    env, args: full ? ['--disable-extensions-except=' + ext, '--load-extension=' + ext] : [],
  })
  context.setDefaultTimeout(6500)
  const errors = []
  context.on('weberror', e => { errors.push(e.error()); console.error(e.error()) })
  let worker
  if (full) {
    worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
    assert.equal(new URL(worker.url()).hostname, extensionId)
  }
  const cm = await build({
    stdin: { contents: `
      import {EditorView, ViewPlugin} from '@codemirror/view'
      import {EditorState, Compartment} from '@codemirror/state'
      import {history, undo, isolateHistory} from '@codemirror/commands'
      window.undo = () => undo(window.view)
      window.start = (readOnly = false) => {
        window.view?.destroy()
        const extra = new Compartment()
        function collect() {
          const extensions = []
          const CodeMirror = {EditorView, ViewPlugin, isolateHistory}
          window.dispatchEvent(new CustomEvent('UNSTABLE_editor:extensions', {detail:{extensions,CodeMirror}}))
          return extensions
        }
        const source = 'The results shows very clearly that $x > 0$.'
        window.view = new EditorView({
          doc:'Before. '+source+' After.',
          selection:{anchor:8,head:8+source.length},
          extensions:[history(), EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly), extra.of(collect())],
          parent:document.body
        })
        window.addEventListener('editor:extension-loaded', () => {
          view.dispatch({effects:extra.reconfigure(collect())})
        },{once:true})
      }
      start()
    `, resolveDir: process.cwd() }, bundle: true, write: false,
  })
  await context.route('https://www.overleaf.com/**', route => route.fulfill({
    contentType: 'text/html',
    body: '<html><body><li role="treeitem" aria-label="main.tex" aria-selected="true"><div data-file-type="doc"></div></li><script>' +
      cm.outputFiles[0].text.replaceAll('</script>', '<\\/script>') + '</script></body></html>',
  }))
  const page = await context.newPage()
  if (!full) await page.addInitScript({ path: 'extension/editor.js' })
  await page.goto('https://www.overleaf.com/project/0123456789abcd')
  const doc = () => page.evaluate(() => view.state.doc.toString())
  const original = await doc()
  let panel
  if (full) {
    const tabId = await worker.evaluate(async () =>
      (await chrome.tabs.query({ url:'https://www.overleaf.com/project/*' }))[0].id)
    await new Promise(resolve => setTimeout(resolve, 300))
    const opts = await worker.evaluate(tabId => chrome.sidePanel.getOptions({tabId}), tabId)
    assert.equal(opts.path, 'panel.html?tab=' + tabId)
    panel = await context.newPage()
    await panel.goto('chrome-extension://' + extensionId + '/' + opts.path)
  } else {
    panel = await harness(context, page, env)
  }
  await panel.setViewportSize({ width: 392, height: 760 })
  const capture = name => panel.screenshot({path:'test/out/' + name + '.png'})
  const waitText = (selector,text) => panel.waitForFunction(([s,t]) => document.querySelector(s)?.textContent.includes(t),[selector,text])
  const send = async text => { await panel.fill('#prompt',text); await panel.click('#send') }
  const editMode = () => panel.click('#modes [data-mode=edit]')
  await waitText('#scope','Line 1')
  await waitText('#status','Codex connected')
  const layout = async (name, width, height, colorScheme) => {
    await panel.setViewportSize({width, height})
    await panel.emulateMedia({colorScheme})
    await panel.evaluate(() => document.fonts.ready)
    assert.equal(await panel.evaluate(() => document.body.scrollWidth <= window.innerWidth), true)
    assert.equal(await panel.evaluate(() => document.querySelector('header img').naturalWidth), 128)
    assert.equal(await panel.title(), 'LaTTeX')
    await capture(name)
  }
  assert.equal(await panel.locator('html').getAttribute('lang'), 'en')
  await waitText('#privacy', 'your selection')
  await panel.click('#status')
  await waitText('#setup', 'Check connection')
  await layout('setup-narrow', 295, 490, 'light')
  assert.ok(await panel.evaluate(() =>
    document.querySelector('#retry').getBoundingClientRect().bottom <=
    document.querySelector('#setup').getBoundingClientRect().bottom))
  await layout('setup', 320, 640, 'light')
  await panel.click('#status')
  await layout('start-narrow', 295, 490, 'light')
  await layout('start-dark', 392, 760, 'dark')
  await layout('start', 392, 760, 'light')
  await panel.click('.examples button:first-child')
  assert.equal(await panel.getAttribute('#modes [data-mode=edit]', 'aria-pressed'), 'true')
  assert.equal(await panel.isEnabled('#send'), true)
  assert.match(await panel.inputValue('#prompt'), /Polish this passage/)
  await capture('prompt')
  await panel.click('#reset')
  await send('echo')
  await waitText('.answer',original.slice(8,-7))
  assert.equal(await panel.isVisible('#review'),false)
  assert.equal(await doc(), original)
  await waitText('#privacy', '1 previous exchange.')
  await send('history')
  await waitText('.answer:last-child','1')
  await panel.click('#reset')
  await editMode()
  await send('Fix the grammar and make this sentence more concise.')
  await panel.waitForSelector('#diff ins')
  assert.equal(await doc(),original)
  assert.equal(await panel.isVisible('form'), false)
  await layout('review-dark', 392, 760, 'dark')
  await layout('review-narrow', 295, 490, 'light')
  await layout('review', 392, 760, 'light')
  await panel.click('[data-view=before]')
  assert.equal(await panel.textContent('#diff'),original.slice(8,-7))
  await panel.click('[data-view=after]')
  await panel.click('#apply')
  await waitText('#notice','Edits applied')
  assert.equal(await doc(), 'Before. The results show clearly that $x > 0$. After.')
  assert.equal(await page.evaluate(() => undo()),true)
  assert.equal(await doc(),original)
  await page.evaluate(() => view.dispatch({selection:{anchor:0}}))
  await waitText('#scope','Entire file')
  await waitText('#privacy','the entire file')
  await send('edit')
  await panel.waitForSelector('#diff ins')
  await page.evaluate(() => view.dispatch({changes:{from:0,insert:'collaborator '}}))
  await panel.click('#apply')
  await waitText('#notice','selection changed')
  assert.equal(await doc(),'collaborator ' + original)
  await panel.click('#discard')
  await page.evaluate(() => start())
  await waitText('#scope','Line 1')
  await send('edit')
  await panel.waitForSelector('#diff ins')
  await page.evaluate(() => start())
  await panel.click('#apply')
  await waitText('#notice','selection changed')
  await panel.click('#discard')
  await page.evaluate(() => start(true))
  await waitText('#scope','Read-only')
  await send('edit')
  await waitText('#notice','read-only')
  await panel.click('#modes [data-mode=ask]')
  await send('wait')
  await panel.click('#stop')
  await waitText('#notice','Request stopped')
  await send('echo')
  await waitText('.answer:last-child',original.slice(8,-7))
  assert.deepEqual(errors,[])
  console.log('PASS ·', full ? 'MV3' : 'Chrome API fixture', '· Native host, selection, history, preview, apply/undo, collaboration, switch, read-only and cancel')
} catch (error) {
  if (context) {
    const page = context.pages().at(-1)
    console.error(await page.locator('body').innerText({timeout:1000}).catch(()=>''))
    await page.screenshot({path:'test/out/error.png'}).catch(()=>{})
  }
  throw error
} finally {
  await context?.close()
  setup('--remove')
  rmSync(home, { recursive:true, force:true })
}
