import { compare } from './changes.js'
import { selection, setModels } from './models.js'

const $ = id => document.getElementById(id)
const tabId = Number(new URLSearchParams(location.search).get('tab')) ||
  (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id

const messages = {
  NO_HOST: 'LaTTeX couldn’t reach the local host. Run the setup script and check the connection again.',
  CLI_MISSING: 'Couldn’t start Codex. Check the CLI installation and rerun node host/setup.mjs.',
  LOGIN_REQUIRED: 'Run codex login in a terminal and sign in with ChatGPT. LaTTeX does not support API key sign-in.',
  UPDATE_CLI: 'Update the Codex CLI to the latest version.',
  CLI_FAILED: 'The Codex request failed. Check your connection, CLI version, and subscription.',
  INVALID_MODEL: 'Codex rejected this model or reasoning effort. Try another option or choose Codex default.',
  OLD_HOST: 'To choose a model, run node host/setup.mjs from the updated LaTTeX folder, then click Check connection.',
  MODELS_UNAVAILABLE: 'Using Codex defaults. To see models, update the Codex CLI and click Check connection.',
  BAD_REPLY: 'Couldn’t read the response. Try a shorter passage.',
  BAD_REQUEST: 'Check the text and prompt length, then try again.',
  TIMEOUT: 'Codex timed out. Try a shorter passage.',
  CANCELLED: 'Request stopped.',
  LIMIT: 'You’ve reached your Codex limit. Check your account usage.',
  NO_EDITOR: 'Open the Code Editor in Overleaf. If it’s already open, refresh the page.',
  MULTIPLE: 'Select one passage at a time.',
  EMPTY: 'Select some text or open a file that contains text.',
  READ_ONLY: 'This file is read-only. You can still use Ask.',
  STALE: 'The document or selection changed. Check the text and try again.',
  FILTERED: 'Overleaf couldn’t apply the edits as shown. Check the document before trying again.',
  TOO_LONG: 'Select a shorter passage. Ask accepts up to 80,000 characters and Edit accepts up to 16,000.',
}

let context, pending, operation
let mode = 'ask'
let connected = false
let history = []
let historyId
let refreshing = false

function notice(text, success = false) {
  $('notice').textContent = text ?? ''
  $('notice').hidden = !text
  $('notice').classList.toggle('success', success)
}
function fail(error) {
  const code = error.message
  notice(messages[code] || 'Connection failed. Please try again.')
  if (['NO_HOST', 'CLI_MISSING', 'LOGIN_REQUIRED', 'UPDATE_CLI'].includes(code)) {
    status('failed')
    setup(true)
  }
}
function status(state) {
  connected = state === 'ready'
  $('status').className = state
  $('status').querySelector('span').textContent =
    connected ? 'Codex connected' : state === 'failed' ? 'Connect Codex' : 'Checking…'
  controls()
}
function setup(show) {
  $('setup').hidden = !show
  $('status').setAttribute('aria-expanded', String(show))
}
function native(message, signal) {
  return new Promise((resolve, reject) => {
    let port
    try { port = chrome.runtime.connectNative('org.lattex.codex') }
    catch { reject(Error('NO_HOST')); return }
    const abort = () => { port.disconnect(); reject(Error('CANCELLED')) }
    signal?.addEventListener('abort', abort, { once: true })
    port.onMessage.addListener(reply => {
      signal?.removeEventListener('abort', abort)
      port.disconnect()
      if (reply.ok) resolve(reply.result)
      else reject(Error(reply.error))
    })
    port.onDisconnect.addListener(() => {
      void chrome.runtime.lastError
      reject(Error('NO_HOST'))
    })
    port.postMessage(message)
  })
}
async function connect() {
  $('retry').disabled = true
  status('checking')
  try {
    let models = [], warning
    try {
      models = await native({ type: 'models' })
    } catch (error) {
      // Older native hosts reject the models message and ignore request options.
      if (!['BAD_REQUEST', 'MODELS_UNAVAILABLE', 'TIMEOUT'].includes(error.message)) throw error
      await native({ type: 'status' })
      warning = error.message === 'BAD_REQUEST' ? messages.OLD_HOST : messages.MODELS_UNAVAILABLE
    }
    notice(setModels(models, warning))
    status('ready')
    setup(false)
  } catch (error) { status('failed'); fail(error) }
  finally { $('retry').disabled = false }
}

// The page can return document data but cannot initiate a native request.
async function editor(action, data = null) {
  const target = { tabId }
  const run = () => chrome.scripting.executeScript({
    target, world: 'MAIN', args: [action, data],
    func: (action, data) => window.__lattexV1?.(action, data) ?? null,
  })
  let response
  try {
    const tab = await chrome.tabs.get(tabId)
    if (!/^https:\/\/(www\.)?overleaf\.com\/project\/[^/?#]+/.test(tab.url)) throw Error()
    response = (await run())[0]?.result
    if (!response && action === 'info') {
      await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['editor.js'] })
      response = (await run())[0]?.result
    }
  } catch { throw Error('NO_EDITOR') }
  if (!response || response.error) throw Error(response?.error || 'NO_EDITOR')
  return response
}
function label(info) {
  if (!info.selected) return 'Entire file'
  return info.line === info.lastLine ? 'Line ' + info.line : 'Lines ' + info.line + '–' + info.lastLine
}
async function refresh() {
  if (refreshing || document.hidden) return
  refreshing = true
  try {
    context = await editor('info')
    $('filename').textContent = context.name
    const count = context.to - context.from
    $('scope').textContent = (context.readOnly ? 'Read-only · ' : '') + label(context) +
      ' · ' + count.toLocaleString('en-US') + (count === 1 ? ' char' : ' chars')
    $('filename').title = context.name
  } catch (error) {
    context = null
    $('filename').textContent = error.message === 'MULTIPLE' ? 'Select one passage at a time' : 'Open the Overleaf Code Editor'
    $('scope').textContent = ''
  } finally {
    refreshing = false
    controls()
  }
}
function controls() {
  const locked = Boolean(operation || pending)
  $('prompt').disabled = locked
  $('picker').disabled = locked || !connected
  if ($('picker').disabled && $('preferences').matches(':popover-open')) $('preferences').hidePopover()
  $('send').disabled = locked || !connected || !context || !$('prompt').value.trim()
  $('send').hidden = Boolean(operation)
  $('stop').hidden = !operation
  $('progress').hidden = !operation
  $('reset').disabled = locked
  $('retry').disabled = !!operation || $('status').className === 'checking'
  $('review').hidden = !pending
  $('review-actions').hidden = !pending
  document.querySelector('form').hidden = Boolean(pending)
  $('privacy').hidden = Boolean(pending)
  const scope = context?.selected ? 'your selection' : 'the entire file'
  const turns = historyId === context?.id ? history.length : 0
  $('privacy').textContent = !context ? 'Select text or open a file to get started.'
    : turns ? 'Codex receives ' + scope + ', your prompt, and ' + turns +
      (turns === 1 ? ' previous exchange.' : ' previous exchanges.')
    : 'Codex receives ' + scope + ' and your prompt.'
  for (const button of document.querySelectorAll('[data-mode]')) {
    button.disabled = locked
    if (button.closest('#modes')) button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
  }
}
function selectMode(next) {
  mode = next
  $('prompt').placeholder = mode === 'ask' ? 'Ask about your draft' : 'Describe the changes you want'
  controls()
  $('prompt').focus()
}
function turn(kind, title, body) {
  const item = document.createElement('div')
  item.className = kind
  const heading = document.createElement(kind === 'question' ? 'small' : 'b')
  heading.textContent = title
  item.append(heading, document.createTextNode(body))
  $('turns').append(item)
  return item
}
function bottom() { $('feed').scrollTop = $('feed').scrollHeight }
function renderReview(variant) {
  const { snapshot, replacement, parts } = pending
  $('target').textContent = snapshot.name
  $('target').title = snapshot.name + ' · ' + label(snapshot)
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === variant))
  }
  $('diff').replaceChildren()
  if (variant !== 'diff') {
    $('diff').textContent = variant === 'before' ? snapshot.source : replacement
    return
  }
  for (const part of parts) {
    const span = document.createElement(part.added ? 'ins' : part.removed ? 'del' : 'span')
    span.textContent = part.value
    $('diff').append(span)
  }
}

async function send(event) {
  event.preventDefault()
  if ($('send').disabled) return
  const expected = context
  const preferences = selection()
  const instruction = $('prompt').value.trim()
  const controller = new AbortController()
  operation = controller
  controls()
  notice()
  let question
  try {
    const snapshot = await editor('read')
    if (!expected || ['id', 'revision', 'from', 'to', 'selected'].some(key => expected[key] !== snapshot[key])) {
      throw Error('STALE')
    }
    const source = snapshot.source
    if (!source.trim()) throw Error('EMPTY')
    if (mode === 'edit' && snapshot.readOnly) throw Error('READ_ONLY')
    if (mode === 'edit' && source.length > 16000) throw Error('TOO_LONG')
    if (controller.signal.aborted) throw Error('CANCELLED')
    if (historyId !== snapshot.id) history = []
    historyId = snapshot.id
    $('intro').hidden = true
    question = turn('question', snapshot.name + ' · ' + label(snapshot), instruction)
    bottom()
    const { answer, replacement } = await native({
      type: 'request', payload: { mode, source, instruction, history, ...preferences },
    }, controller.signal)
    if (controller.signal.aborted) throw Error('CANCELLED')
    $('prompt').value = ''
    turn('answer', 'Codex', answer)
    history.push({ question: instruction, answer: answer.slice(0, 4000) })
    history = history.slice(-4)
    if (mode === 'edit' && replacement && source !== replacement) {
      pending = { snapshot, replacement, ...compare(source, replacement, snapshot.from) }
      renderReview('diff')
    } else if (mode === 'edit') notice('No changes suggested.', true)
  } catch (error) {
    question?.remove()
    $('intro').hidden = Boolean($('turns').childElementCount)
    fail(error)
  } finally {
    operation = null
    controls()
    if (pending) $('review').scrollIntoView({ block: 'nearest' })
    else bottom()
  }
}

$('apply').onclick = async () => {
  $('apply').disabled = $('discard').disabled = true
  try {
    const { snapshot, changes, replacement } = pending
    const applied = await editor('apply', { snapshot, changes, replacement })
    if (!applied.ok) throw Error('FILTERED')
    pending = null
    notice('Edits applied. You can undo them in Overleaf.', true)
    await refresh()
  } catch (error) { fail(error) }
  finally { $('apply').disabled = $('discard').disabled = false; controls() }
}
$('discard').onclick = () => { pending = null; notice(); controls(); $('prompt').focus() }
$('reset').onclick = () => {
  history = []
  $('turns').replaceChildren()
  $('intro').hidden = false
  $('prompt').value = ''
  notice()
  selectMode('ask')
}
for (const button of document.querySelectorAll('[data-mode]')) {
  button.onclick = () => {
    if (button.dataset.prompt) $('prompt').value = button.dataset.prompt
    selectMode(button.dataset.mode)
  }
}
for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => renderReview(button.dataset.view)
}
$('prompt').oninput = controls
$('prompt').onkeydown = event => {
  if (!event.isComposing && event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault()
    document.querySelector('form').requestSubmit()
  }
}
document.querySelector('form').onsubmit = send
$('stop').onclick = () => operation?.abort()
$('retry').onclick = connect
$('status').onclick = () => setup($('setup').hidden)
document.addEventListener('visibilitychange', refresh)
void connect()
void refresh()
setInterval(refresh, 750)
