// Decorative hero illustration: a satellite above three stacked map layers
// (imagery → NDMI → NDVI) in front of a mountain silhouette. Pure SVG, no image files.

const GRID = 6
const CELL = 34

// Fixed pseudo-random value per cell so the picture is the same on every render.
const cellValue = (layer: number, row: number, col: number) => {
  const x = Math.sin(layer * 97.1 + row * 12.9898 + col * 78.233) * 43758.5453
  return x - Math.floor(x)
}

const PALETTES = [
  ['#1f3d26', '#2d5233', '#4a5a32', '#6b5b3a', '#2a4a2c'], // imagery: fields and bare soil
  ['#2f8fb8', '#79bfd6', '#9aa5ac', '#d9a15a', '#5aa9c9'], // NDMI: moisture
  ['#3ddc84', '#8cc152', '#c5e88a', '#f4c430', '#e8590c'], // NDVI-style status
]

function Layer({ index, y }: { index: number; y: number }) {
  const cells = []
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const v = cellValue(index, row, col)
      // Mostly healthy colours, with a small "stressed" cluster on the top layer.
      const stressed = index === 2 && row >= 3 && col >= 3 && v > 0.35
      const palette = PALETTES[index]
      const color = stressed ? palette[3 + Math.round(v)] ?? palette[4] : palette[Math.floor(v * 3)]
      cells.push(<rect key={`${row}-${col}`} x={col * CELL} y={row * CELL} width={CELL - 3} height={CELL - 3} rx={3} fill={color} />)
    }
  }
  const size = GRID * CELL
  return (
    // Isometric projection: a square grid becomes a diamond.
    <g transform={`translate(300 ${y}) matrix(0.866 0.5 -0.866 0.5 0 0) translate(${-size / 2} ${-size / 2})`}>
      <rect x={-6} y={-6} width={size + 9} height={size + 9} rx={8} fill="rgba(11,31,46,0.85)" stroke="rgba(165,214,167,0.35)" />
      {cells}
    </g>
  )
}

export function HeroVisual() {
  return (
    <svg className="hero-visual" viewBox="0 0 600 500" role="img" aria-hidden>
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1f2e" stopOpacity="0" />
          <stop offset="1" stopColor="#0f5132" stopOpacity="0.35" />
        </linearGradient>
        {/* Fades the backdrop out towards the edges so it has no hard border. */}
        <radialGradient id="fade" cx="0.5" cy="0.55" r="0.55">
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id="fade-mask">
          <rect width="600" height="500" fill="url(#fade)" />
        </mask>
        <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3ddc84" stopOpacity="0.5" />
          <stop offset="1" stopColor="#3ddc84" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g mask="url(#fade-mask)">
        <rect width="600" height="500" fill="url(#sky)" />
        {/* Hisor range silhouette behind Shahrisabz */}
        <path d="M0 330 L70 270 L120 300 L190 220 L250 280 L310 205 L380 275 L440 235 L520 290 L600 250 L600 500 L0 500 Z" fill="#0e2a36" />
        <path d="M0 360 L90 315 L160 345 L240 300 L330 350 L420 310 L510 345 L600 320 L600 500 L0 500 Z" fill="#103240" />
      </g>

      {/* Beam from the satellite */}
      <path d="M455 70 L210 250 L390 250 Z" fill="url(#beam)" />

      <Layer index={0} y={360} />
      <Layer index={1} y={300} />
      <Layer index={2} y={240} />

      {/* Satellite */}
      <g transform="translate(455 70) rotate(-25)">
        <rect x="-46" y="-11" width="30" height="22" rx="2" fill="#2f8fb8" stroke="#7bb3e6" />
        <rect x="16" y="-11" width="30" height="22" rx="2" fill="#2f8fb8" stroke="#7bb3e6" />
        <line x1="-16" y1="0" x2="16" y2="0" stroke="#a5d6a7" strokeWidth="2" />
        <rect x="-10" y="-13" width="20" height="26" rx="4" fill="#ebdcc6" />
        <circle cx="0" cy="17" r="5" fill="#3ddc84" />
      </g>
      <circle cx="455" cy="70" r="40" fill="none" stroke="rgba(61,220,132,0.25)" strokeDasharray="3 6" />
    </svg>
  )
}
