/**
 * Procedurally drawn app/tray icons, encoded as PNG with no image dependencies.
 * The icon is the "hub" logo from the sidebar, in Ruota's style: a tilted
 * yellow tile with a thick ink outline and a hard offset shadow, with "hub"
 * in heavy ink letters (just "h" at tray size, where three letters can't be
 * read). Optional red unread dot. A monochrome "template" variant is used for
 * the macOS menu bar.
 */
import { deflateSync } from 'node:zlib'

export interface IconOptions {
  /** Draw the red unread dot in the top-right corner. */
  dot?: boolean
  /** macOS template image: black silhouette on transparent background. */
  template?: boolean
}

type RGBA = [number, number, number, number]

const INK: RGBA = [17, 17, 17, 255]
const TILE: RGBA = [255, 210, 63, 255] // Ruota --yellow, as on the sidebar logo
const RED: RGBA = [255, 92, 92, 255] // Ruota --red
const BLACK: RGBA = [0, 0, 0, 255]

// ---- signed distance functions (negative inside), unit coordinates ----

function sdRoundRect(x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number): number {
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const qx = Math.abs(x - cx) - ((x1 - x0) / 2 - r)
  const qy = Math.abs(y - cy) - ((y1 - y0) / 2 - r)
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r
}

const sdCircle = (x: number, y: number, cx: number, cy: number, r: number): number => Math.hypot(x - cx, y - cy) - r

/** Ring of outer radius r and thickness w. */
const sdRing = (x: number, y: number, cx: number, cy: number, r: number, w: number): number =>
  Math.abs(Math.hypot(x - cx, y - cy) - (r - w / 2)) - w / 2

// ---- the "hub" letters, drawn from stems and rings (heavy, like Archivo Black) ----
// Glyph space: x-height from y=0 to y=1 (baseline at 1), letters 1 unit wide.
const W = 0.36 // stroke weight
const R = 0.5 // bowl radius
const ASC = -0.55 // top of the ascenders
const stem = (x: number, y: number, x0: number, y0: number, y1: number): number =>
  sdRoundRect(x, y, x0, y0, x0 + W, y1, 0.04)

function sdH(x: number, y: number): number {
  const arch = Math.max(sdRing(x, y, R, R, R, W), y - R)
  return Math.min(stem(x, y, 0, ASC, 1), arch, stem(x, y, 1 - W, R, 1))
}
function sdU(x: number, y: number): number {
  const cup = Math.max(sdRing(x, y, R, 1 - R, R, W), 1 - R - y)
  return Math.min(stem(x, y, 0, 0, 1 - R), cup, stem(x, y, 1 - W, 0, 1))
}
function sdB(x: number, y: number): number {
  return Math.min(stem(x, y, 0, ASC, 1), sdRing(x, y, R, R, R, W))
}

const GAP = 0.16
/** "hub" centred on (0, 0) in glyph units. */
function sdWord(x: number, y: number): number {
  const total = 3 + 2 * GAP
  const gx = x + total / 2
  const gy = y + (1 - ASC) / 2 + ASC // centre between ascender top and baseline
  return Math.min(sdH(gx, gy), sdU(gx - 1 - GAP, gy), sdB(gx - 2 * (1 + GAP), gy))
}
/** A single "h" centred on (0, 0). */
const sdLetterH = (x: number, y: number): number => sdH(x + 0.5, y + (1 - ASC) / 2 + ASC)

// ---- layout ----

const TILT = (-6 * Math.PI) / 180
const CENTER = 0.5
const SHADOW = 0.05

/** Point in the tile's own (untilted) frame. */
function untilt(x: number, y: number): [number, number] {
  const dx = x - CENTER
  const dy = y - CENTER
  const c = Math.cos(-TILT)
  const s = Math.sin(-TILT)
  return [CENTER + dx * c - dy * s, CENTER + dx * s + dy * c]
}

function sdTileAt(x: number, y: number, small: boolean): number {
  // A wide tile like the sidebar logo; squarer at tray size so the "h" can be big.
  return small ? sdRoundRect(x, y, 0.08, 0.1, 0.9, 0.86, 0.2) : sdRoundRect(x, y, 0.05, 0.2, 0.93, 0.78, 0.16)
}

function sdText(x: number, y: number, small: boolean): number {
  if (small) {
    const k = 0.34 // glyph units -> icon units
    return sdLetterH((x - 0.49) / k, (y - 0.48) / k) * k
  }
  const k = 0.2
  return sdWord((x - 0.49) / k, (y - 0.49) / k) * k
}

/** Color of one sample point in unit coordinates; `size` sets stroke widths. */
function sample(x: number, y: number, opts: IconOptions, size: number): RGBA | null {
  const stroke = Math.max(0.04, 1.2 / size)
  const small = size < 32
  const dotD = sdCircle(x, y, 0.83, 0.17, 0.15)

  const [ux, uy] = untilt(x, y)
  const tile = sdTileAt(ux, uy, small)
  const text = sdText(ux, uy, small)

  if (opts.template) {
    if (opts.dot && dotD <= 0) return BLACK
    if (opts.dot && dotD <= 0.07) return null
    if (tile <= 0 && text > 0.02) return BLACK
    return null
  }

  if (opts.dot) {
    if (dotD <= 0) return RED
    if (dotD <= stroke) return INK
  }

  if (tile <= 0) {
    if (text <= 0 || tile > -stroke) return INK
    return TILE
  }
  // Hard shadow behind the tile, offset down-right on screen.
  const [sx, sy] = untilt(x - SHADOW, y - SHADOW)
  if (!small && sdTileAt(sx, sy, small) <= 0) return INK
  return null
}

/** Render an RGBA buffer with 4x4 supersampling for smooth edges. */
export function renderIconRGBA(size: number, opts: IconOptions = {}): Buffer {
  const SS = 4
  const buf = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = sample((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, opts, size)
          if (!c) continue
          r += c[0] * c[3]
          g += c[1] * c[3]
          b += c[2] * c[3]
          a += c[3]
        }
      }
      const o = (py * size + px) * 4
      if (a > 0) {
        buf[o] = Math.round(r / a)
        buf[o + 1] = Math.round(g / a)
        buf[o + 2] = Math.round(b / a)
      }
      buf[o + 3] = Math.round(a / (SS * SS))
    }
  }
  return buf
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}

/** Encode an RGBA buffer as PNG. */
export function encodePNG(rgba: Buffer, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

export function renderIconPNG(size: number, opts: IconOptions = {}): Buffer {
  return encodePNG(renderIconRGBA(size, opts), size, size)
}
