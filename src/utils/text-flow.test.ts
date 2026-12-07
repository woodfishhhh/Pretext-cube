import fc from 'fast-check'
import { beforeAll, describe, expect, it } from 'vitest'

import { CURATED_ARTICLES } from '../assets/articles'
import {
  POLYTOPE_LIST,
  POLYTOPES,
  project4DPoint,
  rotate4DInto,
  rotateAndProject4DInto,
} from './polytopes'
import {
  buildFlowRows,
  carveTextLineSlots,
  convexHull,
  getPolygonIntervalForBand,
  layoutEntireDocument,
  layoutVisibleLines,
  maxHullDisplacement,
  normalizeSourceText,
  orderFlowSlots,
  prepareDocument,
  reconstructDocumentText,
  resolveLineDrawX,
  type Point2D,
} from './text-flow'

// Deterministic lightweight OffscreenCanvas shim so @chenglou/pretext runs in Node Vitest.
beforeAll(() => {
  if (typeof globalThis.OffscreenCanvas === 'undefined') {
    class MockOffscreenCanvas {
      width: number
      height: number
      constructor(width = 1, height = 1) {
        this.width = width
        this.height = height
      }
      getContext() {
        return {
          font: '16px serif',
          measureText(text: string) {
            let width = 0
            for (const ch of text) {
              const code = ch.codePointAt(0) ?? 0
              width += code > 0x2e7f ? 16 : ch === ' ' ? 5 : 9
            }
            return { width }
          },
        }
      }
    }
    ;(globalThis as unknown as { OffscreenCanvas: typeof MockOffscreenCanvas }).OffscreenCanvas =
      MockOffscreenCanvas
  }
})

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function pointStrictlyInsideConvexPolygon(p: Point2D, poly: readonly Point2D[]): boolean {
  if (poly.length < 3) return false
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i]!
    const b = poly[(i + 1) % poly.length]!
    if (cross(a, b, p) <= 1e-6) return false
  }
  return true
}

function segmentCrossesInteriorOfRect(
  a: Point2D,
  b: Point2D,
  left: number,
  right: number,
  top: number,
  bottom: number,
): boolean {
  // Liang-Barsky against slightly shrunk open rect
  const eps = 1e-6
  const xMin = left + eps
  const xMax = right - eps
  const yMin = top + eps
  const yMax = bottom - eps
  if (xMin >= xMax || yMin >= yMax) return false

  let t0 = 0
  let t1 = 1
  const dx = b.x - a.x
  const dy = b.y - a.y
  const checks: [number, number][] = [
    [-dx, a.x - xMin],
    [dx, xMax - a.x],
    [-dy, a.y - yMin],
    [dy, yMax - a.y],
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-12) {
      if (q < 0) return false
    } else {
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
    }
  }
  return t0 <= t1
}

function rectIntersectsConvexHullInterior(
  left: number,
  right: number,
  top: number,
  bottom: number,
  hull: readonly Point2D[],
): boolean {
  if (hull.length === 0) return false
  // 1. Any hull vertex strictly inside the rect
  for (const v of hull) {
    if (v.x > left + 1e-6 && v.x < right - 1e-6 && v.y > top + 1e-6 && v.y < bottom - 1e-6) {
      return true
    }
  }
  // 2. Any rect corner strictly inside the hull
  if (hull.length >= 3) {
    const corners: Point2D[] = [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
      { x: (left + right) / 2, y: (top + bottom) / 2 },
    ]
    for (const c of corners) {
      if (pointStrictlyInsideConvexPolygon(c, hull)) return true
    }
  }
  // 3. Any hull edge crossing the open rect
  if (hull.length >= 2) {
    const edgeCount = hull.length === 2 ? 1 : hull.length
    for (let i = 0; i < edgeCount; i += 1) {
      const a = hull[i]!
      const b = hull[(i + 1) % hull.length]!
      if (segmentCrossesInteriorOfRect(a, b, left, right, top, bottom)) return true
    }
  }
  return false
}

const finiteCoord = fc.double({ min: -5000, max: 5000, noNaN: true, noDefaultInfinity: true })
const pointArb = fc.record({ x: finiteCoord, y: finiteCoord })

describe('Invariant 4: 4D Polytope Topology & Norm Conservation', () => {
  it('enforces exact vertex, edge, triangle counts, regular degrees, and equal circumradius sqrt(2)', () => {
    const expected = [
      { id: '8-cell', v: 16, e: 32, deg: 4, edgeDistSq: 2 },
      { id: '16-cell', v: 8, e: 24, deg: 6, edgeDistSq: 4 },
      { id: '24-cell', v: 24, e: 96, deg: 8, edgeDistSq: 2 },
    ] as const

    for (const exp of expected) {
      const spec = POLYTOPES[exp.id]
      expect(spec.vertexCount).toBe(exp.v)
      expect(spec.edgeCount).toBe(exp.e)
      expect(spec.vertices.length).toBe(exp.v * 4)
      expect(spec.edges.length).toBe(exp.e * 2)

      // Every vertex lies on the 3-sphere of radius sqrt(2)
      for (let i = 0; i < spec.vertexCount; i += 1) {
        const b = i * 4
        const r2 =
          spec.vertices[b]! ** 2 +
          spec.vertices[b + 1]! ** 2 +
          spec.vertices[b + 2]! ** 2 +
          spec.vertices[b + 3]! ** 2
        expect(r2).toBeCloseTo(2, 5)
      }

      // Every edge connects distinct valid vertices at identical Euclidean length, regular degree
      const degrees = new Array<number>(spec.vertexCount).fill(0)
      const edgeSet = new Set<string>()
      for (let i = 0; i < spec.edges.length; i += 2) {
        const a = spec.edges[i]!
        const b = spec.edges[i + 1]!
        expect(a).toBeLessThan(b)
        expect(b).toBeLessThan(spec.vertexCount)
        const key = `${a}-${b}`
        expect(edgeSet.has(key)).toBe(false)
        edgeSet.add(key)
        degrees[a]! += 1
        degrees[b]! += 1

        let d2 = 0
        for (let k = 0; k < 4; k += 1) {
          const diff = spec.vertices[a * 4 + k]! - spec.vertices[b * 4 + k]!
          d2 += diff * diff
        }
        expect(d2).toBeCloseTo(exp.edgeDistSq, 4)
      }
      expect(degrees.every((d) => d === exp.deg)).toBe(true)
    }
  })

  it('produces strictly finite 3D projections for arbitrary angles, depths (including <= w), and NaN/Inf inputs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...POLYTOPE_LIST),
        fc.double({ min: -1e4, max: 1e4, noNaN: false }),
        fc.double({ min: -1e4, max: 1e4, noNaN: false }),
        fc.double({ min: -10, max: 20, noNaN: false }),
        fc.double({ min: -5, max: 20, noNaN: false }),
        (spec, axw, ayz, dist4D, scale) => {
          const out = new Float32Array(spec.vertexCount * 3)
          rotateAndProject4DInto(spec.vertices, spec.vertexCount, axw, ayz, dist4D, scale, out)
          for (let i = 0; i < out.length; i += 1) {
            expect(Number.isFinite(out[i]!)).toBe(true)
          }
        },
      ),
      { numRuns: 300 },
    )
  })

  it('guards against w === distance4D singularity without NaN or Infinity', () => {
    const p = project4DPoint([1, 1, 1, 3.1], 0, 0, 3.1, 1)
    expect(Number.isFinite(p.x)).toBe(true)
    expect(Number.isFinite(p.y)).toBe(true)
    expect(Number.isFinite(p.z)).toBe(true)
  })

  it('preserves Euclidean norm under production rotate4DInto orthogonal rotation', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...POLYTOPE_LIST),
        fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
        (spec, axw, ayz) => {
          const rotated = new Float32Array(spec.vertexCount * 4)
          rotate4DInto(spec.vertices, spec.vertexCount, axw, ayz, rotated)
          for (let i = 0; i < spec.vertexCount; i += 1) {
            const b = i * 4
            const normSq =
              rotated[b]! ** 2 + rotated[b + 1]! ** 2 + rotated[b + 2]! ** 2 + rotated[b + 3]! ** 2
            expect(normSq).toBeCloseTo(2, 5)
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})

describe('Invariant 3 & 5: Convex Hull Strict Convexity & Degenerate Safety', () => {
  it('satisfies strict CCW convexity, minimality, and full enclosure for arbitrary point clouds', () => {
    fc.assert(
      fc.property(fc.array(pointArb, { minLength: 0, maxLength: 40 }), (points) => {
        const hull = convexHull(points)

        // All output finite & unique
        const seen = new Set<string>()
        for (const p of hull) {
          expect(Number.isFinite(p.x)).toBe(true)
          expect(Number.isFinite(p.y)).toBe(true)
          const key = `${p.x},${p.y}`
          expect(seen.has(key)).toBe(false)
          seen.add(key)
        }

        // Strict CCW turns when >= 3 vertices
        if (hull.length >= 3) {
          for (let i = 0; i < hull.length; i += 1) {
            const a = hull[i]!
            const b = hull[(i + 1) % hull.length]!
            const c = hull[(i + 2) % hull.length]!
            expect(cross(a, b, c)).toBeGreaterThan(0)
          }
          // Every input point lies inside or on the boundary
          for (const p of points) {
            for (let i = 0; i < hull.length; i += 1) {
              const a = hull[i]!
              const b = hull[(i + 1) % hull.length]!
              const edgeScale = Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(p.x - a.x, p.y - a.y)
              expect(cross(a, b, p)).toBeGreaterThanOrEqual(-1e-6 * Math.max(1, edgeScale))
            }
          }
        }
      }),
      { numRuns: 300 },
    )
  })

  it('locks down degenerate hulls: all coincident, all collinear, < 3 points, and NaN/Inf poison', () => {
    // 1. All identical points -> single unique point, never duplicate
    fc.assert(
      fc.property(pointArb, fc.integer({ min: 1, max: 20 }), (pt, count) => {
        const pts = Array.from({ length: count }, () => ({ x: pt.x, y: pt.y }))
        const hull = convexHull(pts)
        expect(hull).toEqual([pt])
      }),
      { numRuns: 100 },
    )

    // 2. All collinear points -> at most 2 endpoints, zero NaN, never wipes out screen slots
    fc.assert(
      fc.property(
        pointArb,
        fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true }),
        fc.array(fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true }), {
          minLength: 1,
          maxLength: 20,
        }),
        (origin, dx, dy, ts) => {
          const pts = ts.map((t) => ({ x: origin.x + dx * t, y: origin.y + dy * t }))
          const hull = convexHull(pts)
          expect(hull.length).toBeLessThanOrEqual(2)
          const rows = buildFlowRows({
            viewportWidth: 1200,
            viewportHeight: 800,
            topInset: 100,
            bottomInset: 80,
            lineHeight: 28,
            screenPadding: 60,
            objectPadding: 24,
            minSlotWidth: 80,
            hull,
          })
          expect(rows.length).toBeGreaterThan(0)
          for (const row of rows) {
            expect(Number.isFinite(row.y)).toBe(true)
            for (const slot of row.slots) {
              expect(Number.isFinite(slot.left)).toBe(true)
              expect(Number.isFinite(slot.right)).toBe(true)
              expect(slot.right - slot.left).toBeGreaterThanOrEqual(80)
            }
          }
        },
      ),
      { numRuns: 150 },
    )

    // 3. NaN / Infinity poisoned inputs never produce NaN or wipe out unaffected text rows
    const poisoned: Point2D[] = [
      { x: Number.NaN, y: 100 },
      { x: Number.POSITIVE_INFINITY, y: 200 },
      { x: 400, y: Number.NEGATIVE_INFINITY },
    ]
    expect(convexHull(poisoned)).toEqual([])
    expect(
      carveTextLineSlots({ left: 60, right: 1140 }, [{ left: Number.NaN, right: Number.NaN }], 80),
    ).toEqual([{ left: 60, right: 1140 }])
    // Zero/negative lineHeight terminates immediately instead of looping infinitely
    expect(
      buildFlowRows({
        viewportWidth: 1200,
        viewportHeight: 800,
        topInset: 100,
        bottomInset: 80,
        lineHeight: 0,
        screenPadding: 60,
        objectPadding: 24,
        minSlotWidth: 80,
        hull: [],
      }),
    ).toEqual([])

    // 4. Regression locks for real IEEE-754 counterexamples discovered by fast-check
    expect(
      convexHull([
        { x: 0, y: -3.4109845262021865e-222 },
        { x: 0, y: -3.7520829788224046e-222 },
        { x: 7.242273338474255e-102, y: 0 },
      ]).length,
    ).toBeLessThanOrEqual(2)

    const hairpinHull = convexHull([
      { x: 0, y: -2.000000000000001e-21 },
      { x: 5e-324, y: 0 },
      { x: -2.0000000000000006e-10, y: 0 },
      { x: 0, y: 4999.999999999999 },
    ])
    expect(hairpinHull.some((p) => p.y > 4999)).toBe(true)
  })

  it('carves arbitrary multi-obstacle intervals cleanly with disjointness and width bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 300 }),
        fc.integer({ min: 400, max: 1800 }),
        fc.integer({ min: 10, max: 120 }),
        fc.array(
          fc.record({
            left: fc.double({ min: -200, max: 2000, noNaN: false }),
            right: fc.double({ min: -200, max: 2000, noNaN: false }),
          }),
          { minLength: 0, maxLength: 8 },
        ),
        (left, right, minW, obstacles) => {
          const base = { left, right }
          const slots = carveTextLineSlots(base, obstacles, minW)
          let prev = left
          for (const slot of slots) {
            expect(slot.left).toBeGreaterThanOrEqual(prev - 1e-9)
            expect(slot.right).toBeLessThanOrEqual(right + 1e-9)
            expect(slot.right - slot.left).toBeGreaterThanOrEqual(minW - 1e-9)
            prev = slot.right
            for (const o of obstacles) {
              if (!Number.isFinite(o.left) || !Number.isFinite(o.right) || o.right <= o.left)
                continue
              const overlap = Math.min(slot.right, o.right) - Math.max(slot.left, o.left)
              expect(overlap).toBeLessThanOrEqual(1e-9)
            }
          }
        },
      ),
      { numRuns: 250 },
    )
  })
})

describe('Invariant 2 & 6: Zero-Intrusion & Slot Disjointness (Repel & Attract)', () => {
  it('never places any text slot overlapping the polytope convex hull interior', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 320, max: 1920 }),
        fc.integer({ min: 480, max: 1200 }),
        fc.constantFrom<'repel' | 'attract'>('repel', 'attract'),
        fc.array(
          fc.record({
            x: fc.double({ min: 50, max: 1800, noNaN: true, noDefaultInfinity: true }),
            y: fc.double({ min: 50, max: 1100, noNaN: true, noDefaultInfinity: true }),
          }),
          { minLength: 0, maxLength: 24 },
        ),
        (viewportWidth, viewportHeight, physicsMode, rawPoints) => {
          const lineHeight = 26
          const minSlotWidth = 72
          const screenPadding = 24
          const hull = convexHull(rawPoints)
          const rows = buildFlowRows({
            viewportWidth,
            viewportHeight,
            topInset: 100,
            bottomInset: 70,
            lineHeight,
            screenPadding,
            objectPadding: 32,
            minSlotWidth,
            hull,
            physicsMode,
          })

          for (const row of rows) {
            let prevRight = screenPadding
            for (const slot of row.slots) {
              expect(Number.isFinite(slot.left)).toBe(true)
              expect(Number.isFinite(slot.right)).toBe(true)
              expect(slot.left).toBeGreaterThanOrEqual(prevRight - 1e-6)
              expect(slot.right).toBeLessThanOrEqual(viewportWidth - screenPadding + 1e-6)
              expect(slot.right - slot.left).toBeGreaterThanOrEqual(minSlotWidth - 1e-6)
              prevRight = slot.right

              // Strict Zero-Intrusion Invariant against convex hull
              expect(
                rectIntersectsConvexHullInterior(
                  slot.left,
                  slot.right,
                  row.y,
                  row.y + lineHeight,
                  hull,
                ),
              ).toBe(false)
            }
          }

          // Ordering preserves slot count exactly and real layoutVisibleLines output stays inside slots & outside hull
          const ordered = orderFlowSlots(rows, viewportWidth * 0.5)
          const flatCount = rows.reduce((s, r) => s + r.slots.length, 0)
          expect(ordered.length).toBe(flatCount)
          const sampleDoc = prepareDocument(
            '超立方体投影   https://pretext.woodfish.site/4d-polytope/superlongsegment   Tesseract ✨',
            '500 16px serif',
          )
          const placed = layoutVisibleLines(
            sampleDoc,
            ordered,
            { paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 },
            viewportWidth * 0.5,
          )
          for (const line of placed) {
            expect(line.x).toBeGreaterThanOrEqual(line.slotLeft - 1e-6)
            expect(line.x + line.width).toBeLessThanOrEqual(line.slotRight + 1e-6)
            if (line.width > 0) {
              expect(
                rectIntersectsConvexHullInterior(
                  line.x,
                  line.x + line.width,
                  line.y,
                  line.y + lineHeight,
                  hull,
                ),
              ).toBe(false)
            }
          }
        },
      ),
      { numRuns: 250 },
    )
  })

  it('keeps right-aligned Attract lines flush against hull even with trailing spaces', () => {
    const hull = [
      { x: 500, y: 200 },
      { x: 700, y: 200 },
      { x: 700, y: 500 },
      { x: 500, y: 500 },
    ]
    const rows = buildFlowRows({
      viewportWidth: 1200,
      viewportHeight: 800,
      topInset: 220,
      bottomInset: 260,
      lineHeight: 28,
      screenPadding: 60,
      objectPadding: 32,
      minSlotWidth: 80,
      hull,
      physicsMode: 'attract',
    })
    const ordered = orderFlowSlots(rows, 600)
    const leftSlot = ordered.find((s) => s.align === 'right')!
    expect(leftSlot).toBeDefined()
    const doc = prepareDocument('超立方体        ', '500 16px serif')
    const [line] = layoutVisibleLines(
      doc,
      [leftSlot],
      { paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 },
      600,
    )
    expect(line).toBeDefined()
    expect(line!.x + line!.width).toBeCloseTo(leftSlot.right, 5)
    expect(resolveLineDrawX(leftSlot, line!.width, 600)).toBeCloseTo(line!.x, 5)
  })

  it('finds exact polygon band intervals and skips dirty hulls below 0.5px threshold', () => {
    const interval = getPolygonIntervalForBand(
      [
        { x: 300, y: 200 },
        { x: 500, y: 200 },
        { x: 500, y: 420 },
        { x: 300, y: 420 },
      ],
      260,
      300,
      24,
      12,
    )
    expect(interval).toEqual({ left: 276, right: 524 })

    const hullA = [
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 150, y: 200 },
    ]
    const hullB = [
      { x: 100.2, y: 100.2 },
      { x: 200.1, y: 99.9 },
      { x: 149.8, y: 200.1 },
    ]
    expect(maxHullDisplacement(hullA, hullB)).toBeLessThan(0.5)
    expect(maxHullDisplacement(hullA, hullA.slice(0, 2))).toBe(Number.POSITIVE_INFINITY)
  })
})

describe('Invariant 1: Text Conservation Across CJK, English, Punctuation & Emoji', () => {
  const tokenArb = fc.constantFrom(
    '超立方体',
    '四维空间',
    '投影',
    '，',
    '。',
    '“不变量”',
    'Tesseract',
    'polytope',
    '24-cell',
    'hello-world',
    ' ',
    '  ',
    '\n',
    '✨',
    '🚀',
    'Δx=0.5px',
    '(a+b)',
    '!',
    '?',
  )

  it('conserves every single character with zero loss and zero duplication under varying slot widths', () => {
    fc.assert(
      fc.property(
        fc.array(tokenArb, { minLength: 0, maxLength: 50 }).map((parts) => parts.join('')),
        fc.array(fc.integer({ min: 18, max: 420 }), { minLength: 1, maxLength: 12 }),
        (rawText, slotWidths) => {
          const doc = prepareDocument(rawText, '500 16px serif')
          const lines = layoutEntireDocument(doc, slotWidths)
          const reconstructed = reconstructDocumentText(lines)
          expect(reconstructed).toBe(normalizeSourceText(rawText))
        },
      ),
      { numRuns: 250 },
    )
  })

  it('handles CRLF normalization, empty text, whitespace-only text, and ultra-narrow columns', () => {
    for (const sample of [
      '',
      '   ',
      '\n\n',
      '你好\r\n世界\r测试 🚀✨',
      'supercalifragilisticexpialidocious',
    ]) {
      const doc = prepareDocument(sample, '500 16px serif')
      const lines = layoutEntireDocument(doc, [16, 24, 32])
      expect(reconstructDocumentText(lines)).toBe(normalizeSourceText(sample))
    }
  })

  it('conserves all 3 curated essays character-for-character under variable column widths', () => {
    const widths = [110, 145, 220, 340, 180, 96, 410]
    for (const article of CURATED_ARTICLES) {
      const doc = prepareDocument(article.content, '500 17px serif')
      const lines = layoutEntireDocument(doc, widths)
      expect(reconstructDocumentText(lines)).toBe(normalizeSourceText(article.content))
    }
  })
})
