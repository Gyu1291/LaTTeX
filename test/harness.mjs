// Simulate only Chrome's extension APIs for managed browsers that block installs.
// Keep a separate document for the panel. Run the installed Native Messaging
// executable and pass actual length-prefixed frames over its pipes.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { endianness } from 'node:os'
import { extensionId, hostName } from '../host/identity.mjs'

export async function harness(context, page, env) {
  const panel = await context.newPage()
  await context.route('https://panel.test/**', route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    const types = { js: 'text/javascript', html: 'text/html', css: 'text/css', png: 'image/png' }
    const contentType = types[name.split('.').at(-1)]
    if (!contentType || !/^[a-z0-9]+\.[a-z]+$/.test(name)) return route.abort()
    return route.fulfill({ path: resolve('extension', name), contentType })
  })
  await panel.exposeFunction('execute', async args => {
    return [{ result: await page.evaluate(args => window.__lattexV1(...args), args) }]
  })
  const path = join(env.XDG_CONFIG_HOME, 'chromium/NativeMessagingHosts', hostName + '.json')
  const config = JSON.parse(readFileSync(path))
  const origin = 'chrome-extension://' + extensionId + '/'
  if (config.allowed_origins.join() !== origin) throw Error('wrong extension id')
  const processes = new Map()
  await panel.exposeFunction('cancel', id => { processes.get(id)?.stdin.end() })
  await panel.exposeFunction('post', (id, name, message) => new Promise((resolve, reject) => {
    if (name !== config.name) return reject(Error('invalid native host'))
    const child = spawn(config.path, [origin], { env, stdio: ['pipe','pipe','inherit'] })
    processes.set(id, child)
    const response = []
    child.stdout.on('data', chunk => response.push(chunk))
    child.on('close', () => {
      processes.delete(id)
      const data = Buffer.concat(response)
      if (data.length < 4 || data['readUInt32' + endianness()]() !== data.length - 4) return reject(Error('invalid frame'))
      resolve(JSON.parse(data.subarray(4)))
    })
    const body = Buffer.from(JSON.stringify(message))
    const header = Buffer.alloc(4)
    header['writeUInt32' + endianness()](body.length)
    child.stdin.write(header)
    child.stdin.write(body)
  }))
  await panel.addInitScript(() => {
    window.chrome.tabs = { get: async () => ({url:'https://www.overleaf.com/project/fixture'}) }
    window.chrome.scripting = { executeScript: ({args}) => window.execute(args) }
    window.chrome.runtime = {
      connectNative(name) {
        const id = crypto.randomUUID()
        let reply, close
        return {
          disconnect: () => window.cancel(id),
          onMessage: { addListener(fn) { reply = fn } },
          onDisconnect: { addListener(fn) { close = fn } },
          postMessage: msg => window.post(id, name, msg).then(reply, close),
        }
      },
    }
  })
  await panel.goto('https://panel.test/panel.html?tab=1')
  return panel
}
