export type PolytopeId = '8-cell' | '16-cell' | '24-cell'
export type Vec4 = readonly [number, number, number, number]

export interface PolytopeSpec {
  id: PolytopeId
  title: string
  label: string
  meta: string
  vertices: Float32Array
  vertexCount: number
  edges: Uint16Array
  edgeCount: number
  triangles: Uint16Array
}

export const MAX_POLYTOPE_VERTICES = 24
export const MAX_POLYTOPE_EDGES = 96
export const MAX_POLYTOPE_TRIANGLES = 96

const INV_SQRT2 = Math.SQRT1_2
const MAX_COORD = 1e6

function clampCoord(v: number): number {
  return Number.isFinite(v) ? Math.max(-MAX_COORD, Math.min(MAX_COORD, v)) : 0
}

function buildEdges(verts: Vec4[], targetDistSq: number): Uint16Array {
  const edges: number[] = []
  for (let i = 0; i < verts.length; i += 1) {
    const a = verts[i]!
    for (let j = i + 1; j < verts.length; j += 1) {
      const b = verts[j]!
      const d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2
      if (Math.abs(d2 - targetDistSq) <= 1e-4) edges.push(i, j)
    }
  }
  return new Uint16Array(edges)
}

function buildTriangles(vertexCount: number, edges: Uint16Array): Uint16Array {
  const adj = Array.from({ length: vertexCount }, () => new Set<number>())
  for (let i = 0; i < edges.length; i += 2) {
    adj[edges[i]!]!.add(edges[i + 1]!)
    adj[edges[i + 1]!]!.add(edges[i]!)
  }
  const tris: number[] = []
  for (let a = 0; a < vertexCount; a += 1) {
    for (const b of adj[a]!) {
      if (b <= a) continue
      for (const c of adj[b]!) {
        if (c > b && adj[a]!.has(c)) tris.push(a, b, c)
      }
    }
  }
  return new Uint16Array(tris)
}

function makeSpec(
  id: PolytopeId,
  title: string,
  label: string,
  meta: string,
  verts: Vec4[],
  edgeDistSq: number,
  customTris?: number[],
): PolytopeSpec {
  const edges = buildEdges(verts, edgeDistSq)
  const vertices = new Float32Array(verts.length * 4)
  verts.forEach((v, i) => vertices.set(v, i * 4))
  return {
    id,
    title,
    label,
    meta,
    vertices,
    vertexCount: verts.length,
    edges,
    edgeCount: edges.length / 2,
    triangles: customTris ? new Uint16Array(customTris) : buildTriangles(verts.length, edges),
  }
}

const cubeQuads = [
  [0, 2, 6, 4],
  [1, 5, 7, 3],
  [0, 4, 5, 1],
  [2, 3, 7, 6],
  [0, 1, 3, 2],
  [4, 6, 7, 5],
] as const

const verts8: Vec4[] = Array.from({ length: 16 }, (_, i) => [
  i & 1 ? INV_SQRT2 : -INV_SQRT2,
  i & 2 ? INV_SQRT2 : -INV_SQRT2,
  i & 4 ? INV_SQRT2 : -INV_SQRT2,
  i & 8 ? INV_SQRT2 : -INV_SQRT2,
])
const tris8 = [0, 8].flatMap((o) =>
  cubeQuads.flatMap(([a, b, c, d]) => [o + a, o + b, o + c, o + a, o + c, o + d]),
)

const verts16: Vec4[] = [0, 1, 2, 3].flatMap((axis) =>
  [-Math.SQRT2, Math.SQRT2].map((sign) => {
    const v: [number, number, number, number] = [0, 0, 0, 0]
    v[axis] = sign
    return v as Vec4
  }),
)

const verts24: Vec4[] = []
for (let i = 0; i < 4; i += 1) {
  for (let j = i + 1; j < 4; j += 1) {
    for (const si of [-1, 1]) {
      for (const sj of [-1, 1]) {
        const v: [number, number, number, number] = [0, 0, 0, 0]
        v[i] = si
        v[j] = sj
        verts24.push(v)
      }
    }
  }
}

export const POLYTOPES: Record<PolytopeId, PolytopeSpec> = {
  '8-cell': makeSpec(
    '8-cell',
    'HYPERCUBE',
    '8-Cell 超立方体',
    '16 顶点 / 32 边 / 24 面 / 8 胞体',
    verts8,
    2,
    tris8,
  ),
  '16-cell': makeSpec(
    '16-cell',
    '16-CELL',
    '16-Cell 正十六胞体',
    '8 顶点 / 24 边 / 32 面 / 16 胞体',
    verts16,
    4,
  ),
  '24-cell': makeSpec(
    '24-cell',
    '24-CELL',
    '24-Cell 正二十四胞体',
    '24 顶点 / 96 边 / 96 面 / 24 胞体',
    verts24,
    2,
  ),
}

export const POLYTOPE_LIST: readonly PolytopeSpec[] = [
  POLYTOPES['8-cell'],
  POLYTOPES['16-cell'],
  POLYTOPES['24-cell'],
]

export function rotate4DInto(
  src: Float32Array,
  vertexCount: number,
  angleXW: number,
  angleYZ: number,
  out4D: Float32Array,
): void {
  const safeXW = Number.isFinite(angleXW) ? angleXW : 0
  const safeYZ = Number.isFinite(angleYZ) ? angleYZ : 0
  const cxw = Math.cos(safeXW)
  const sxw = Math.sin(safeXW)
  const cyz = Math.cos(safeYZ)
  const syz = Math.sin(safeYZ)

  for (let i = 0; i < vertexCount; i += 1) {
    const b4 = i * 4
    const x0 = clampCoord(src[b4] ?? 0)
    const y0 = clampCoord(src[b4 + 1] ?? 0)
    const z0 = clampCoord(src[b4 + 2] ?? 0)
    const w0 = clampCoord(src[b4 + 3] ?? 0)
    out4D[b4] = x0 * cxw - w0 * sxw
    out4D[b4 + 1] = y0 * cyz - z0 * syz
    out4D[b4 + 2] = y0 * syz + z0 * cyz
    out4D[b4 + 3] = x0 * sxw + w0 * cxw
  }
}

const sharedRotated4D = new Float32Array(MAX_POLYTOPE_VERTICES * 4)

export function rotateAndProject4DInto(
  src: Float32Array,
  vertexCount: number,
  angleXW: number,
  angleYZ: number,
  distance4D: number,
  scale: number,
  out3D: Float32Array,
): void {
  const safeDist = Number.isFinite(distance4D) ? Math.max(distance4D, 1.8) : 3.1
  const safeScale = Number.isFinite(scale) ? Math.max(0.01, Math.min(100, scale)) : 1
  const rotBuf =
    vertexCount <= MAX_POLYTOPE_VERTICES ? sharedRotated4D : new Float32Array(vertexCount * 4)

  rotate4DInto(src, vertexCount, angleXW, angleYZ, rotBuf)

  for (let i = 0; i < vertexCount; i += 1) {
    const b4 = i * 4
    const rw = rotBuf[b4 + 3]!
    const factor = (safeDist / Math.max(safeDist - rw, 0.25)) * safeScale
    const b3 = i * 3
    out3D[b3] = rotBuf[b4]! * factor
    out3D[b3 + 1] = rotBuf[b4 + 1]! * factor
    out3D[b3 + 2] = rotBuf[b4 + 2]! * factor
  }
}

export function project4DPoint(v: Vec4, axw: number, ayz: number, dist: number, scale = 1) {
  const out = new Float32Array(3)
  rotateAndProject4DInto(new Float32Array(v), 1, axw, ayz, dist, scale, out)
  return { x: out[0]!, y: out[1]!, z: out[2]! }
}
