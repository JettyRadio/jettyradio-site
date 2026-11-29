/*!
 * tetrapod-ascii — a rotating 3D tetrapod rendered as ASCII art.
 *
 * Ported from the standalone `tetrapod-ascii.js` script so the output matches
 * it exactly: four truncated cones whose axes point at the corners of a
 * tetrahedron, ray marched and shaded into a character ramp.
 *
 * The component that uses this module is responsible for the animation loop,
 * visibility handling and reduced-motion support.
 */

/** Fixed X tilt so the tetrapod is seen from slightly above. */
export const DEFAULT_TILT_X = 0.5
export const DEFAULT_TILT_Y = 0.6
export const DEFAULT_SPEED_Y = 0.6
export const DEFAULT_COLS = 72
export const DEFAULT_ROWS = 36
export const DEFAULT_FPS = 30

// Rendering cost is `cols * rows` rays per frame, so keep both ends sane.
export const MIN_COLS = 8
export const MAX_COLS = 400
export const MIN_ROWS = 4
export const MAX_ROWS = 200
export const MIN_FPS = 1
export const MAX_FPS = 60

/** Clamps `value` into `[min, max]`, rounding to a whole number. */
export function clampInt(value: number, min: number, max: number): number {
  return Math.round(value < min ? min : value > max ? max : value)
}

type Vec3 = [number, number, number]

// ---- Geometry ---------------------------------------------------------
// Four truncated cones whose axes point to the corners of a tetrahedron.
// Each leg is thick where it joins the center and tapers to a flat end.
const S = 1 / Math.sqrt(3)
const AXES: Vec3[] = [
  [S, S, S],
  [S, -S, -S],
  [-S, S, -S],
  [-S, -S, S],
]
const H0 = -0.15 // leg starts slightly past center so the legs fuse
const H1 = 1.0 // leg length from center
const R_BASE = 0.36
const R_TIP = 0.2
const HALF = (H1 - H0) / 2
const MID = (H1 + H0) / 2

// Signed distance to a capped cone (radius R_BASE at -HALF, R_TIP at +HALF).
const K1X = R_TIP
const K1Y = HALF
const K2X = R_TIP - R_BASE
const K2Y = 2 * HALF
const K2DOT = K2X * K2X + K2Y * K2Y

function cone(q: number, y: number): number {
  const cax = q - Math.min(q, y < 0 ? R_BASE : R_TIP)
  const cay = Math.abs(y) - HALF
  let t = ((K1X - q) * K2X + (K1Y - y) * K2Y) / K2DOT
  t = t < 0 ? 0 : t > 1 ? 1 : t
  const cbx = q - K1X + K2X * t
  const cby = y - K1Y + K2Y * t
  const s = cbx < 0 && cay < 0 ? -1 : 1
  return (
    s * Math.sqrt(Math.min(cax * cax + cay * cay, cbx * cbx + cby * cby))
  )
}

function sdf(x: number, y: number, z: number): number {
  let d = 1e9
  for (let i = 0; i < 4; i++) {
    const a = AXES[i]
    const h = x * a[0] + y * a[1] + z * a[2]
    const rx = x - h * a[0]
    const ry = y - h * a[1]
    const rz = z - h * a[2]
    const di = cone(Math.sqrt(rx * rx + ry * ry + rz * rz), h - MID)
    if (di < d) d = di
  }
  return d
}

// ---- Rendering --------------------------------------------------------
const RAMP = ' .,:;-=+*#%@'
const CAM_Z = -4.2 // camera distance
const FOCAL = 2.6
const VIEW_H = 1.95 // world height covered by the viewport (smaller = bigger model)
const BOUND = 1.35 // bounding sphere radius

function norm3(x: number, y: number, z: number): Vec3 {
  const length = Math.sqrt(x * x + y * y + z * z)
  return [x / length, y / length, z / length]
}

const LIGHT = norm3(-0.5, 0.8, -0.6)

// Object -> world is Rz(az) * Rx(ax) * Ry(ay), so
// world -> object applies Rz(-az), then Rx(-ax), then Ry(-ay).
function makeInverseRotation(
  ax: number,
  ay: number,
  az: number,
): (v: Vec3) => Vec3 {
  const cx = Math.cos(-ax)
  const sx = Math.sin(-ax)
  const cy = Math.cos(-ay)
  const sy = Math.sin(-ay)
  const cz = Math.cos(-az)
  const sz = Math.sin(-az)
  return (v) => {
    // Rz
    const x = v[0] * cz - v[1] * sz
    const y = v[0] * sz + v[1] * cz
    const z = v[2]
    // Rx
    const y2 = y * cx - z * sx
    const z2 = y * sx + z * cx
    // Ry
    return [x * cy + z2 * sy, y2, -x * sy + z2 * cy]
  }
}

/**
 * Renders one frame of the tetrapod.
 *
 * `ax`, `ay`, `az` are rotation angles in radians around the X, Y and Z axes;
 * `cols` and `rows` are the character grid size. The result is `rows` lines
 * (each terminated by `\n`) of `cols` characters.
 */
export function renderFrame(
  ax: number,
  ay: number,
  az: number,
  cols: number,
  rows: number,
): string {
  const toObj = makeInverseRotation(ax, ay, az)
  const ro = toObj([0, 0, CAM_Z])
  const light = toObj(LIGHT)

  const step = VIEW_H / rows // world units per row
  const xStep = step / 2 // characters are about twice as tall as wide
  let out = ''
  const maxIdx = RAMP.length - 1

  // Distance from camera to the bounding sphere's center, used for quick rejection
  const camLen = Math.sqrt(ro[0] * ro[0] + ro[1] * ro[1] + ro[2] * ro[2])

  for (let j = 0; j < rows; j++) {
    const sy = (rows / 2 - j - 0.5) * step
    for (let i = 0; i < cols; i++) {
      const sx = (i - cols / 2 + 0.5) * xStep
      const rd = toObj(norm3(sx, sy, FOCAL))

      // Skip rays that miss the bounding sphere.
      const b = ro[0] * rd[0] + ro[1] * rd[1] + ro[2] * rd[2]
      const c = camLen * camLen - BOUND * BOUND
      if (b * b - c < 0) {
        out += ' '
        continue
      }

      let t = -b - Math.sqrt(b * b - c)
      if (t < 0) t = 0
      let hit = false
      let px = 0
      let py = 0
      let pz = 0
      for (let n = 0; n < 48; n++) {
        px = ro[0] + rd[0] * t
        py = ro[1] + rd[1] * t
        pz = ro[2] + rd[2] * t
        const d = sdf(px, py, pz)
        if (d < 0.003) {
          hit = true
          break
        }
        t += d
        if (t > camLen + BOUND) break
      }
      if (!hit) {
        out += ' '
        continue
      }

      // Surface normal from a 4-tap tetrahedral gradient.
      const e = 0.004
      const k0 = sdf(px + e, py - e, pz - e)
      const k1 = sdf(px - e, py - e, pz + e)
      const k2 = sdf(px - e, py + e, pz - e)
      const k3 = sdf(px + e, py + e, pz + e)
      let nx = k0 - k1 - k2 + k3
      let ny = -k0 - k1 + k2 + k3
      let nz = -k0 + k1 - k2 + k3
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
      nx /= nl
      ny /= nl
      nz /= nl

      let diff = nx * light[0] + ny * light[1] + nz * light[2]
      if (diff < 0) diff = 0
      const rim = 1 + (nx * rd[0] + ny * rd[1] + nz * rd[2]) // brighter at grazing angles
      let v = 0.1 + 0.8 * diff + 0.12 * rim * rim
      v = v < 0 ? 0 : v > 1 ? 1 : v
      out += RAMP.charAt(1 + Math.floor(v * (maxIdx - 1)))
    }
    out += '\n'
  }
  return out
}
