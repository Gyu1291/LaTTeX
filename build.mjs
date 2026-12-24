import { build } from 'esbuild'
import sharp from 'sharp'
import { copyFileSync } from 'node:fs'

const logo = sharp('assets/LaTTeX.png').trim({threshold: 15})
const mark = await logo.png().toBuffer()
for (const value of [16, 32, 48, 128]) {
  await sharp(mark).resize(value, value, {
    fit: 'contain', background: {r:0, g:0, b:0, alpha:0},
  }).png().toFile('extension/icon' + value + '.png')
}
copyFileSync('node_modules/diff/LICENSE', 'extension/diff.LICENSE')
await build({
  stdin: { contents: "export {diffWordsWithSpace} from 'diff'", resolveDir: process.cwd() },
  bundle: true, format: 'esm', target: 'chrome116', outfile: 'extension/diff.js',
})
