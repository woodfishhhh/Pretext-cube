import {
  layoutNextLine,
  prepareWithSegments,
  type PreparedTextWithSegments,
} from '@chenglou/pretext'

export interface Point2D {
  x: number
  y: number
}

export interface Interval {
  left: number
  right: number
}

export type PhysicsMode = 'repel' | 'attract'
export type SlotAlign = 'left' | 'right' | 'center'

export interface FlowSlot extends Interval {
  kind: 'primary' | 'ambient'
  align: SlotAlign
}

export interface FlowRow {
  y: number
  slots: FlowSlot[]
  split: boolean
}

export interface OrderedSlot extends FlowSlot {
  y: number
}

export interface BuildFlowRowsOptions {
  viewportWidth: number
  viewportHeight: number
  topInset: number
  bottomInset: number
  lineHeight: number
  screenPadding: number
  objectPadding: number
  minSlotWidth: number
  hull: readonly Point2D[]
  physicsMode?: PhysicsMode
}

export interface PreparedDocument {
  normalizedText: string
  paragraphs: PreparedTextWithSegments[]
  totalSegments: number
}

export interface DocCursor {
  paragraphIndex: number
  segmentIndex: number
  graphemeIndex: number
}

export interface PlacedLine {
  text: string
  width: number
  x: number
  y: number
  slotLeft: number
  slotRight: number
  kind: 'primary' | 'ambient'
}

const SUBNORMAL_FLOOR = 1e-300

function cross(o: Point2D, a: Point2D, b: Point2D): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
}

function isFinitePt(p: Point2D): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y)
}

function doubleArea(poly: readonly Point2D[]): number {
  let area2 = 0
  for (let i = 1; i + 1 < poly.length; i += 1) area2 += cross(poly[0]!, poly[i]!, poly[i + 1]!)
  return area2
}

function degenerateEndpoints(unique: readonly Point2D[], spanX: number, spanY: number): Point2D[] {
  if (spanX >= spanY) {
    const a = unique[0]!
    const b = unique[unique.length - 1]!
    return a.x === b.x && a.y === b.y ? [a] : [a, b]
  }
  let minP = unique[0]!
  let maxP = unique[0]!
  for (const p of unique) {
    if (p.y < minP.y || (p.y === minP.y && p.x < minP.x)) minP = p
    if (p.y > maxP.y || (p.y === maxP.y && p.x > maxP.x)) maxP = p
  }
  return minP.x === maxP.x && minP.y === maxP.y ? [minP] : [minP, maxP]
}

export function convexHull(points: readonly Point2D[]): Point2D[] {
  const finite = points.filter(isFinitePt)
  if (finite.length === 0) return []

  const sorted = [...finite].sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const unique: Point2D[] = [sorted[0]!]
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = unique[unique.length - 1]!
    const curr = sorted[i]!
    if (curr.x !== prev.x || curr.y !== prev.y) unique.push(curr)
  }
  if (unique.length <= 2) return unique

  const lower: Point2D[] = []
  for (const p of unique) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }

  const upper: Point2D[] = []
  for (let i = unique.length - 1; i >= 0; i -= 1) {
    const p = unique[i]!
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }

  lower.pop()
  upper.pop()
  const hull = [...lower, ...upper]

  let minX = unique[0]!.x
  let maxX = minX
  let minY = unique[0]!.y
  let maxY = minY
  for (const p of unique) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  const spanX = maxX - minX
  const spanY = maxY - minY
  const diagSq = spanX * spanX + spanY * spanY
  const areaTol = Number.isFinite(diagSq)
    ? Math.max(SUBNORMAL_FLOOR, diagSq * 1e-11)
    : SUBNORMAL_FLOOR

  // Drop only forward-collinear vertices; preserve sharp outer spikes.
  let changed = true
  while (changed && hull.length >= 3) {
    changed = false
    for (let i = 0; i < hull.length; i += 1) {
      const prev = hull[(i - 1 + hull.length) % hull.length]!
      const curr = hull[i]!
      const next = hull[(i + 1) % hull.length]!
      const c = cross(prev, curr, next)
      const dot = (curr.x - prev.x) * (next.x - curr.x) + (curr.y - prev.y) * (next.y - curr.y)
      const scale =
        Math.hypot(curr.x - prev.x, curr.y - prev.y) * Math.hypot(next.x - curr.x, next.y - curr.y)
      if (c <= 0 || (dot >= 0 && c <= Math.max(SUBNORMAL_FLOOR, scale * 1e-11))) {
        hull.splice(i, 1)
        changed = true
        break
      }
    }
  }

  if (hull.length < 3 || doubleArea(hull) <= areaTol) {
    return degenerateEndpoints(unique, spanX, spanY)
  }
  return hull
}

function intersectSegHorizontal(a: Point2D, b: Point2D, y: number, out: number[]): void {
  if (y < Math.min(a.y, b.y) || y > Math.max(a.y, b.y)) return
  const dy = b.y - a.y
  if (Math.abs(dy) <= 1e-9) {
    out.push(a.x, b.x)
    return
  }
  const x = a.x + ((b.x - a.x) * (y - a.y)) / dy
  if (Number.isFinite(x)) out.push(x)
}

export function getPolygonIntervalForBand(
  points: readonly Point2D[],
  bandTop: number,
  bandBottom: number,
  horizontalPadding = 0,
  verticalPadding = 0,
): Interval | null {
  if (!Number.isFinite(bandTop) || !Number.isFinite(bandBottom)) return null
  const finite = points.filter(isFinitePt)
  if (finite.length === 0) return null

  const padX = Number.isFinite(horizontalPadding) ? Math.max(0, horizontalPadding) : 0
  const padY = Number.isFinite(verticalPadding) ? Math.max(0, verticalPadding) : 0
  const top = Math.min(bandTop, bandBottom) - padY
  const bottom = Math.max(bandTop, bandBottom) + padY

  const xs: number[] = []
  for (const p of finite) {
    if (p.y >= top && p.y <= bottom) xs.push(p.x)
  }
  const edgeCount = finite.length === 2 ? 1 : finite.length >= 3 ? finite.length : 0
  for (let i = 0; i < edgeCount; i += 1) {
    const a = finite[i]!
    const b = finite[(i + 1) % finite.length]!
    intersectSegHorizontal(a, b, top, xs)
    intersectSegHorizontal(a, b, bottom, xs)
  }
  if (xs.length === 0) return null

  const left = Math.min(...xs) - padX
  const right = Math.max(...xs) + padX
  return Number.isFinite(left) && Number.isFinite(right) ? { left, right } : null
}

export function carveTextLineSlots(
  base: Interval,
  blocked: readonly Interval[],
  minSlotWidth: number,
): Interval[] {
  if (!Number.isFinite(base.left) || !Number.isFinite(base.right) || base.right <= base.left) {
    return []
  }
  const minW = Number.isFinite(minSlotWidth) ? Math.max(1, minSlotWidth) : 1
  let slots: Interval[] = [{ left: base.left, right: base.right }]

  for (const o of blocked) {
    if (!Number.isFinite(o.left) || !Number.isFinite(o.right) || o.right <= o.left) continue
    const next: Interval[] = []
    for (const s of slots) {
      if (o.right <= s.left || o.left >= s.right) {
        next.push(s)
        continue
      }
      if (o.left > s.left) next.push({ left: s.left, right: o.left })
      if (o.right < s.right) next.push({ left: o.right, right: s.right })
    }
    slots = next
  }

  return slots.filter((s) => s.right - s.left >= minW)
}

export function buildFlowRows(opts: BuildFlowRowsOptions): FlowRow[] {
  const { viewportWidth: vw, viewportHeight: vh, lineHeight: lh } = opts
  if (
    !Number.isFinite(vw) ||
    !Number.isFinite(vh) ||
    !Number.isFinite(lh) ||
    vw <= 0 ||
    vh <= 0 ||
    lh <= 0
  ) {
    return []
  }
  const top = Number.isFinite(opts.topInset) ? Math.max(0, opts.topInset) : 0
  const bottom = Number.isFinite(opts.bottomInset)
    ? Math.min(vh, vh - Math.max(0, opts.bottomInset))
    : vh
  const padScreen = Number.isFinite(opts.screenPadding) ? Math.max(0, opts.screenPadding) : 0
  const base: Interval = { left: padScreen, right: vw - padScreen }
  if (base.right <= base.left) return []

  const mode = opts.physicsMode ?? 'repel'
  const hull = convexHull(opts.hull)
  const focusY = hull.length > 0 ? hull.reduce((s, p) => s + p.y, 0) / hull.length : vh * 0.5
  const padX =
    mode === 'attract' ? Math.max(8, opts.objectPadding * 0.28) : Math.max(0, opts.objectPadding)
  const padY = mode === 'attract' ? Math.max(4, padX * 0.3) : Math.max(6, padX * 0.28)
  const rows: FlowRow[] = []

  for (let y = top; y + lh <= bottom; y += lh) {
    const obstacle = getPolygonIntervalForBand(hull, y, y + lh, padX, padY)
    const intervals = obstacle ? carveTextLineSlots(base, [obstacle], opts.minSlotWidth) : [base]
    if (intervals.length === 0) continue

    rows.push({
      y,
      split: obstacle !== null,
      slots: intervals.map((s) => ({
        left: s.left,
        right: s.right,
        kind:
          Math.abs(y - focusY) <= vh * 0.24 && s.right - s.left >= opts.minSlotWidth * 1.6
            ? 'primary'
            : 'ambient',
        align:
          mode !== 'attract'
            ? 'left'
            : obstacle === null
              ? 'center'
              : s.right <= obstacle.left + 1
                ? 'right'
                : 'left',
      })),
    })
  }
  return rows
}

export function orderFlowSlots(rows: readonly FlowRow[], centerX: number): OrderedSlot[] {
  const top: OrderedSlot[] = []
  const leftCol: OrderedSlot[] = []
  const rightCol: OrderedSlot[] = []
  const bottom: OrderedSlot[] = []
  let seenSplit = false

  for (const row of rows) {
    if (!row.split) {
      const target = seenSplit ? bottom : top
      for (const s of row.slots) target.push({ ...s, y: row.y })
      continue
    }
    seenSplit = true
    for (const s of row.slots) {
      ;((s.left + s.right) * 0.5 < centerX ? leftCol : rightCol).push({ ...s, y: row.y })
    }
  }
  return [...top, ...leftCol, ...rightCol, ...bottom]
}

export function maxHullDisplacement(prev: readonly Point2D[], next: readonly Point2D[]): number {
  if (prev.length !== next.length) return Number.POSITIVE_INFINITY
  let maxDist = 0
  for (let i = 0; i < prev.length; i += 1) {
    const d = Math.hypot(next[i]!.x - prev[i]!.x, next[i]!.y - prev[i]!.y)
    if (!Number.isFinite(d)) return Number.POSITIVE_INFINITY
    if (d > maxDist) maxDist = d
  }
  return maxDist
}

export function normalizeSourceText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replace(/\u00AD/g, '')
}

export function prepareDocument(rawText: string, font: string): PreparedDocument {
  const normalizedText = normalizeSourceText(rawText)
  const paragraphs = normalizedText
    .split('\n')
    .map((p) => prepareWithSegments(p, font, { whiteSpace: 'pre-wrap' }))
  const totalSegments = paragraphs.reduce((sum, p) => sum + Math.max(1, p.segments.length), 0)
  return { normalizedText, paragraphs, totalSegments }
}

export function resolveLineDrawX(slot: OrderedSlot, lineWidth: number, centerX: number): number {
  const w = Math.min(lineWidth, slot.right - slot.left)
  if (slot.align === 'right') return Math.max(slot.left, slot.right - w)
  if (slot.align === 'center')
    return Math.max(slot.left, Math.min(slot.right - w, centerX - w * 0.5))
  return slot.left
}

function computeInkWidth(
  para: PreparedTextWithSegments,
  startSeg: number,
  endSeg: number,
  endGrapheme: number,
  rawWidth: number,
): number {
  let width = rawWidth
  if (endGrapheme === 0) {
    for (let i = endSeg - 1; i >= startSeg; i -= 1) {
      const seg = para.segments[i]
      if (seg === undefined || seg.trim().length > 0) break
      width -= para.widths[i] ?? 0
    }
  }
  return Math.max(0, width)
}

export function stepDocumentLine(
  doc: PreparedDocument,
  cursor: DocCursor,
  maxWidth: number,
): {
  text: string
  width: number
  inkWidth: number
  paragraphEnd: boolean
  next: DocCursor
} | null {
  const { paragraphIndex, segmentIndex, graphemeIndex } = cursor
  if (paragraphIndex >= doc.paragraphs.length) return null
  const para = doc.paragraphs[paragraphIndex]!
  if (para.segments.length === 0) {
    return {
      text: '',
      width: 0,
      inkWidth: 0,
      paragraphEnd: true,
      next: { paragraphIndex: paragraphIndex + 1, segmentIndex: 0, graphemeIndex: 0 },
    }
  }

  const safeW = Number.isFinite(maxWidth) ? Math.max(1, maxWidth) : 1
  const line = layoutNextLine(para, { segmentIndex, graphemeIndex }, safeW)
  if (line === null) {
    return stepDocumentLine(
      doc,
      { paragraphIndex: paragraphIndex + 1, segmentIndex: 0, graphemeIndex: 0 },
      safeW,
    )
  }

  const atEnd =
    line.end.segmentIndex >= para.segments.length ||
    (line.end.segmentIndex === para.segments.length - 1 &&
      line.end.graphemeIndex === 0 &&
      layoutNextLine(para, line.end, safeW) === null)

  const inkWidth = computeInkWidth(
    para,
    line.start.segmentIndex,
    line.end.segmentIndex,
    line.end.graphemeIndex,
    line.width,
  )

  return {
    text: line.text,
    width: line.width,
    inkWidth,
    paragraphEnd: atEnd,
    next: atEnd
      ? { paragraphIndex: paragraphIndex + 1, segmentIndex: 0, graphemeIndex: 0 }
      : {
          paragraphIndex,
          segmentIndex: line.end.segmentIndex,
          graphemeIndex: line.end.graphemeIndex,
        },
  }
}

export function layoutVisibleLines(
  doc: PreparedDocument,
  slots: readonly OrderedSlot[],
  startCursor: DocCursor,
  hullCenterX: number,
): PlacedLine[] {
  const lines: PlacedLine[] = []
  let cursor = startCursor
  for (const slot of slots) {
    const slotW = slot.right - slot.left
    const stepped = stepDocumentLine(doc, cursor, slotW)
    if (stepped === null) break
    cursor = stepped.next
    const clampedWidth = Math.min(stepped.inkWidth, slotW)
    lines.push({
      text: stepped.text,
      width: clampedWidth,
      x: resolveLineDrawX(slot, clampedWidth, hullCenterX),
      y: slot.y,
      slotLeft: slot.left,
      slotRight: slot.right,
      kind: slot.kind,
    })
  }
  return lines
}

export function layoutEntireDocument(
  doc: PreparedDocument,
  slotWidths: readonly number[],
): Array<{ text: string; paragraphEnd: boolean }> {
  if (slotWidths.length === 0) return []
  const out: Array<{ text: string; paragraphEnd: boolean }> = []
  let cursor: DocCursor = { paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 }
  const limit = Math.max(10_000, doc.normalizedText.length * 4 + 16)
  for (let i = 0; i < limit; i += 1) {
    const stepped = stepDocumentLine(doc, cursor, slotWidths[i % slotWidths.length]!)
    if (stepped === null) break
    cursor = stepped.next
    out.push({ text: stepped.text, paragraphEnd: stepped.paragraphEnd })
  }
  return out
}

export function reconstructDocumentText(
  lines: readonly { text: string; paragraphEnd: boolean }[],
): string {
  return lines
    .map((l, i) => (l.paragraphEnd && i < lines.length - 1 ? `${l.text}\n` : l.text))
    .join('')
}
