// Draws the app icons (the logo: a leaf inside a satellite orbit) as PNG files, with no
// image library: each pixel is computed from simple shapes, then saved with Node's zlib.
//
//   node tools/icons/make-icons.mjs
//
// Writes apps/web/public/icons/*.png and apps/web/public/favicon.svg.
// The shapes match the BrandMark component (apps/web/src/components/Bits.tsx), on a 32×32 grid.

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'apps', 'web', 'public')
const NAVY = [11, 31, 46]
const DEEP_GREEN = [15, 81, 50]
const SAGE = [165, 214, 167]
const ACCENT = [61, 220, 132]
const SKY = [123, 179, 230]

// ---------- the logo as shape tests on a 32×32 grid ----------
const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r

function onOrbit(x, y) {
  // Ellipse rx=13, ry=5.5 around (16,16), rotated −30°, drawn as a ring 1.4 wide.
  const a = (30 * Math.PI) / 180
  const dx = x - 16
  const dy = y - 16
  const u = dx * Math.cos(a) - dy * Math.sin(a)
  const v = dx * Math.sin(a) + dy * Math.cos(a)
  const f = (u / 13) ** 2 + (v / 5.5) ** 2 - 1
  const gradient = Math.hypot((2 * u) / 169, (2 * v) / 30.25)
  return Math.abs(f) / gradient <= 0.7
}

// The leaf: the overlap of two circles (a "vesica") between its tip and stem.
const inLeaf = (x, y) => inCircle(x, y, 21.37, 20.37, 10.39) && inCircle(x, y, 11.63, 10.63, 10.39)

function onVein(x, y) {
  // Segment from (11,21) to (17,15), 1.4 wide.
  const t = Math.max(0, Math.min(1, ((x - 11) * 6 + (y - 21) * -6) / 72))
  return Math.hypot(x - (11 + 6 * t), y - (21 - 6 * t)) <= 0.7
}

/** Colour of one point of the logo, or null outside it (later shapes paint over earlier ones). */
function logoColor(x, y) {
  if (!inCircle(x, y, 16, 16, 15)) return null
  let color = DEEP_GREEN
  if (onOrbit(x, y)) color = SAGE
  if (inLeaf(x, y)) color = ACCENT
  if (inLeaf(x, y) && onVein(x, y)) color = DEEP_GREEN
  if (inCircle(x, y, 26.5, 9.5, 2)) color = SKY
  return color
}

// ---------- rasterise with 4×4 supersampling (smooth edges) ----------
function render(size, { background = null, scale = 1 }) {
  const pixels = Buffer.alloc(size * size * 4)
  const SS = 4
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          // Map the sample to the 32-unit grid, scaled around the centre.
          const x = 16 + (((px + (sx + 0.5) / SS) / size) * 32 - 16) / scale
          const y = 16 + (((py + (sy + 0.5) / SS) / size) * 32 - 16) / scale
          const c = logoColor(x, y) ?? background
          if (c) {
            r += c[0]
            g += c[1]
            b += c[2]
            a += 1
          }
        }
      }
      const i = (py * size + px) * 4
      const n = SS * SS
      pixels[i] = a ? Math.round(r / a) : 0
      pixels[i + 1] = a ? Math.round(g / a) : 0
      pixels[i + 2] = a ? Math.round(b / a) : 0
      pixels[i + 3] = Math.round((a / n) * 255)
    }
  }
  return encodePng(size, size, pixels)
}

// ---------- minimal PNG encoder ----------
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buffer) {
  let c = 0xffffffff
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, crc])
}
function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 6 // colour type: RGBA
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------- write the files ----------
mkdirSync(join(PUBLIC_DIR, 'icons'), { recursive: true })
const files = {
  'icons/icon-192.png': render(192, {}),
  'icons/icon-512.png': render(512, {}),
  // Maskable: full-bleed background, logo inside the central "safe zone".
  'icons/maskable-512.png': render(512, { background: NAVY, scale: 0.72 }),
  'icons/apple-touch-icon.png': render(180, { background: NAVY, scale: 0.84 }),
}
for (const [name, png] of Object.entries(files)) writeFileSync(join(PUBLIC_DIR, name), png)

writeFileSync(
  join(PUBLIC_DIR, 'favicon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="15" fill="#0F5132"/>
  <ellipse cx="16" cy="16" rx="13" ry="5.5" fill="none" stroke="#A5D6A7" stroke-width="1.4" transform="rotate(-30 16 16)"/>
  <path d="M11 21c0-6 4-10 11-11-1 7-5 11-11 11z" fill="#3DDC84"/>
  <path d="M11 21l6-6" stroke="#0F5132" stroke-width="1.4" stroke-linecap="round"/>
  <circle cx="26.5" cy="9.5" r="2" fill="#7BB3E6"/>
</svg>
`,
)
console.log(`Wrote ${Object.keys(files).join(', ')} and favicon.svg to ${PUBLIC_DIR}`)
