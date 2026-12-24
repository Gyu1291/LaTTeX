import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createCodex } from '../packages/codex/index.mjs'
import { extensionId } from '../host/identity.mjs'
import { compare } from '../extension/changes.js'

const options = { executable: process.execPath, prefix: [resolve('test/fake-cli.mjs')] }
const source = 'The results shows $x > 0$.'
const edit = { mode: 'edit', instruction: 'correct', source }
const client = createCodex(options)

test('only ChatGPT login is accepted, including when an API key is in the environment', async () => {
  const previous = process.env.TEST_LOGIN
  process.env.TEST_LOGIN = 'Logged in using an API key'
  const api = createCodex(options)
  if (previous === undefined) delete process.env.TEST_LOGIN
  else process.env.TEST_LOGIN = previous
  await assert.rejects(api.request(edit), { code: 'LOGIN_REQUIRED' })
  await assert.rejects(api.models(), { code: 'LOGIN_REQUIRED' })
  assert.deepEqual(await client.status(), { auth: 'chatgpt' })
})

test('catalog exposes only visible, valid models with supported effort levels', async () => {
  assert.deepEqual(await client.models(), [
    { id: 'gpt-5.5', name: 'GPT-5.5', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
    { id: 'test-mini', name: 'Example Mini', efforts: ['low', 'medium'], defaultEffort: 'medium' },
    { id: 'test-fixed', name: 'Example Fixed', efforts: [], defaultEffort: null },
  ])
  const previous = process.env.TEST_CATALOG
  process.env.TEST_CATALOG = 'broken'
  const broken = createCodex(options)
  if (previous === undefined) delete process.env.TEST_CATALOG
  else process.env.TEST_CATALOG = previous
  await assert.rejects(broken.models(), { code: 'MODELS_UNAVAILABLE' })
  assert.equal((await broken.request({ ...edit, instruction: 'options' })).answer, 'default default')
})

test('model and effort overrides are optional, validated and passed as CLI arguments', async () => {
  const run = async options => (await client.request({ ...edit, instruction: 'options', ...options })).answer
  assert.equal(await run({}), 'default default')
  assert.equal(await run({ model: 'test-mini' }), 'test-mini default')
  assert.equal(await run({ model: 'gpt-5.5', reasoningEffort: 'xhigh' }), 'gpt-5.5 model_reasoning_effort="xhigh"')
  assert.equal(await run({ model: 'test-mini', reasoningEffort: 'low', mode: 'ask' }), 'test-mini model_reasoning_effort="low"')
  const missing = createCodex({ executable: resolve('test/missing') })
  for (const invalid of [{ model: '--help' }, { model: 'a b' }, { model: ['gpt'] }, { model: 'a'.repeat(129) },
    { reasoningEffort: 'high' }, { model: 'gpt-5.5', reasoningEffort: 'high" --flag' }]) {
    await assert.rejects(missing.request({ ...edit, ...invalid }), { code: 'INVALID_MODEL' })
  }
  await assert.rejects(run({ model: 'test-mini', instruction: 'unsupported' }), { code: 'INVALID_MODEL' })
})

test('structured response never requests an edit in ask mode', async () => {
  const input = '달 $a=b$\n\\cite{ref} "$(echo hello)" <svg/onload=x> 🚀'
  assert.deepEqual(await client.request({ mode: 'ask', source: input, instruction: 'echo' }),
    { answer: input, replacement: null })
  assert.equal((await client.request(edit)).replacement, 'The results show $x > 0$.')
})

test('invalid instructions, modes, history and oversized source rejected before spawn', async () => {
  const missing = createCodex({ executable: resolve('test/missing') })
  for (const invalid of [{ mode: 'other' }, { source: 'a'.repeat(16001) }, { source: '' },
    { history: [null] }, { instruction: 'a'.repeat(2001) }, { instruction: null }]) {
    await assert.rejects(missing.request({ ...edit, ...invalid }), { code: 'BAD_REQUEST' })
  }
  await assert.rejects(missing.status(), { code: 'CLI_MISSING' })
})

test('malformed output and CLI logs are not disclosed', async () => {
  await assert.rejects(client.request({ ...edit, instruction: 'invalid' }), { code: 'BAD_REPLY' })
  await assert.rejects(client.request({ ...edit, instruction: 'fail' }), error =>
    error.code === 'CLI_FAILED' && !error.message.includes('secret data'))
})

test('cancellation and timeout stop the child process', async () => {
  await assert.rejects(createCodex({...options, timeout: 120}).request({ ...edit, instruction: 'wait' }),
    { code: 'TIMEOUT' })
  await assert.rejects(client.request({ ...edit, instruction: 'wait' }, { signal: AbortSignal.timeout(130) }),
    { code: 'CANCELLED' })
})

test('diff operations preserve offsets in UTF-16 and reconstruct exact text', () => {
  for (const [before, after] of [
    ['가나다 test $x$','가나! test $y$'],
    ['alpha\nbeta\n','z\nalpha\nbeta'], ['x🪐z', '😀x🌸z'], ['a very long list',''],
    ['foo','bar'], ['abc','abc'], ['','new text'], ['  a  b', '   a b '],
  ]) {
    let value = '앞🌕' + before + '끝'
    const { changes } = compare(before, after, 3)
    for (const {from, to, insert} of changes.reverse()) {
      value = value.slice(0, from) + insert + value.slice(to)
    }
    assert.equal(value, '앞🌕' + after + '끝')
  }
})

test('manifest identity is stable and the native host refuses a different extension', () => {
  const manifest = JSON.parse(readFileSync('extension/manifest.json'))
  const hash = createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex')
  assert.equal(extensionId, hash.slice(0,32).replace(/./g, c => 'abcdefghijklmnop'[parseInt(c,16)]))
  const rejected = spawnSync(process.execPath, ['host/native.mjs','chrome-extension://bad/'])
  assert.equal(rejected.status,1)
  assert.equal(rejected.stdout.length,0)
})

test('worker enables separate panels only on Overleaf project tabs', async () => {
  const { runInNewContext } = await import('node:vm')
  let installed, updated
  const calls = []
  const chrome = {
    sidePanel: {
      setPanelBehavior: async behavior => assert.equal(behavior.openPanelOnActionClick, true),
      setOptions: async options => calls.push(options),
    },
    runtime: {onInstalled: {addListener(fn) {installed=fn}}, onStartup: {addListener() {}}},
    tabs: {
      query: async () => [{id:11,url:'https://www.overleaf.com/project/abc'}, {id:22}],
      onUpdated: {addListener(fn) {updated=fn}},
    },
  }
  runInNewContext(readFileSync('extension/worker.js','utf8'), {chrome})
  await installed()
  updated(11, {status:'complete'}, {id:11, url:'https://www.overleaf.com/project'})
  updated(33, {status:'complete'}, {id:33, url:'https://overleaf.com/project/def'})
  updated(44, {status:'complete'}, {id:44, url:'https://overleaf.com.example.org/project/abc'})
  assert.deepEqual(calls.map(c => c.enabled), [true,false,false,true,false])
  assert.deepEqual(calls.filter(c => c.enabled).map(c => c.path),
    ['panel.html?tab=11','panel.html?tab=33'])
})
