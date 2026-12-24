import { homedir, platform } from 'node:os'
import { dirname, join, delimiter, isAbsolute } from 'node:path'
import { copyFileSync, existsSync, mkdirSync, writeFileSync, rmSync, accessSync, constants } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { extensionId, hostName } from './identity.mjs'
import { createCodex } from '../packages/codex/index.mjs'

const win = platform() === 'win32'
const mac = platform() === 'darwin'
const home = homedir()
const args = process.argv.slice(2)
if (Number(process.versions.node.split('.')[0]) < 22) throw Error('LaTTeX requires Node.js 22 or later.')
if (args.some(a => !['--remove','--chromium'].includes(a))) throw Error('Usage: node host/setup.mjs [--remove] [--chromium]')
const chromium = args.includes('--chromium')
const root = join(win ? process.env.LOCALAPPDATA : mac ? join(home, 'Library/Application Support') :
  (process.env.XDG_DATA_HOME || join(home, '.local/share')), 'LaTTeX', chromium ? 'chromium' : 'chrome')
const hosts = win ? root : join(mac ?
  join(home, 'Library/Application Support', chromium ? 'Chromium' : 'Google/Chrome') :
  join(process.env.XDG_CONFIG_HOME || join(home, '.config'), chromium ? 'chromium' : 'google-chrome'),
'NativeMessagingHosts')
const manifest = join(hosts, hostName + '.json')
const reg = 'HKCU\\Software\\' + (chromium ? 'Chromium' : 'Google\\Chrome') + '\\NativeMessagingHosts\\' + hostName
const launcher = join(root, win ? 'start.cmd' : 'start.sh')
const json = value => JSON.stringify(value, null, 2) + '\n'
const src = fileURLToPath(new URL('../', import.meta.url))

function resolveCli() {
  // npm on Windows provides a .cmd shim. Use its native binary or Node script directly.
  const dirs = process.env.PATH.split(delimiter).filter(isAbsolute)
  for (const dir of dirs) {
    const exe = join(dir, win ? 'codex.exe' : 'codex')
    try {
      accessSync(exe, constants.X_OK)
      return { executable: exe }
    } catch { /* continue */ }
    if (win && existsSync(join(dir, 'codex.cmd'))) {
      const platformName = 'codex-win32-' + process.arch
      const target = process.arch === 'arm64' ? 'aarch64-pc-windows-msvc' : 'x86_64-pc-windows-msvc'
      for (const base of ['node_modules/@openai', 'node_modules/@openai/codex/node_modules/@openai']) {
        for (const folder of ['bin','codex']) {
          const binary = join(dir, base, platformName, 'vendor', target, folder, 'codex.exe')
          if (existsSync(binary)) return { executable: binary }
        }
      }
      const script = join(dir, 'node_modules/@openai/codex/bin/codex.js')
      if (existsSync(script)) return { executable: process.execPath, prefix: [script] }
    }
  }
  throw Error('Codex CLI not found. Run npm install -g @openai/codex@latest and try again.')
}

if (args.includes('--remove')) {
  if (win && existsSync(manifest)) execFileSync('reg.exe', ['delete', reg, '/f'])
  rmSync(manifest, { force: true })
  rmSync(root, { recursive: true, force: true })
  console.log('Removed the LaTTeX native host.')
} else {
  const config = resolveCli()
  const quote = s => "'" + s.replaceAll("'", "'\\''") + "'"
  const entry = join(root, 'host/native.mjs')
  const launch = win
    ? '@echo off\r\n"' + process.execPath + '" "' + entry + '" %*\r\n'
    : '#!/bin/sh\nexport PATH=' + quote(dirname(process.execPath)) + ':"$PATH"\nexec ' +
      quote(process.execPath) + ' ' + quote(entry) + ' "$@"\n'
  mkdirSync(hosts, { recursive: true, mode: 0o700 })
  for (const name of ['host/native.mjs','host/identity.mjs','packages/codex/index.mjs','packages/codex/reply.schema.json']) {
    mkdirSync(dirname(join(root, name)), { recursive: true, mode: 0o700 })
    copyFileSync(join(src, name), join(root, name))
  }
  writeFileSync(join(root, 'host/config.json'), json(config), { mode: 0o600 })
  writeFileSync(launcher, launch, { mode: 0o700 })
  writeFileSync(manifest, json({
    name: hostName, description: 'LaTTeX local Codex', path: launcher,
    type: 'stdio', allowed_origins: ['chrome-extension://' + extensionId + '/'],
  }), { mode: 0o600 })
  if (win) execFileSync('reg.exe', ['add', reg, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'])
  console.log('Installed the native host at', manifest, '\nIn Chrome, select Load unpacked and choose', join(src, 'extension'))
  try {
    await createCodex(config).status()
    console.log('Codex is signed in with ChatGPT.')
  } catch {
    console.warn('Run codex login in your terminal and sign in with ChatGPT.')
  }
}
