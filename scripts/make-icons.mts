/**
 * Generate packaging icons from the procedural icon art:
 *   build/icon.png  (1024x1024, used for macOS .icns and Linux)
 *   build/icon.ico  (16-256 px, used for the Windows exe and installer)
 * Run with: npm run icons   (Node 22.18+ runs TypeScript directly)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderIconPNG } from '../src/main/iconArt.ts'

const outDir = join(import.meta.dirname, '..', 'build')
mkdirSync(outDir, { recursive: true })

writeFileSync(join(outDir, 'icon.png'), renderIconPNG(1024))

// ICO container with embedded PNG images (supported since Windows Vista).
const sizes = [16, 24, 32, 48, 64, 128, 256]
const images = sizes.map((s) => renderIconPNG(s))
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0) // reserved
header.writeUInt16LE(1, 2) // type: icon
header.writeUInt16LE(sizes.length, 4)
const entries: Buffer[] = []
let offset = 6 + 16 * sizes.length
sizes.forEach((size, i) => {
  const e = Buffer.alloc(16)
  e.writeUInt8(size >= 256 ? 0 : size, 0) // width (0 = 256)
  e.writeUInt8(size >= 256 ? 0 : size, 1) // height
  e.writeUInt8(0, 2) // palette
  e.writeUInt8(0, 3) // reserved
  e.writeUInt16LE(1, 4) // color planes
  e.writeUInt16LE(32, 6) // bits per pixel
  e.writeUInt32LE(images[i].length, 8)
  e.writeUInt32LE(offset, 12)
  offset += images[i].length
  entries.push(e)
})
writeFileSync(join(outDir, 'icon.ico'), Buffer.concat([header, ...entries, ...images]))

console.log('wrote build/icon.png and build/icon.ico')
