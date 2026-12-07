import * as THREE from 'three'

import {
  MAX_POLYTOPE_EDGES,
  MAX_POLYTOPE_TRIANGLES,
  MAX_POLYTOPE_VERTICES,
  POLYTOPES,
  rotateAndProject4DInto,
  type PolytopeId,
} from '../utils/polytopes'
import {
  buildFlowRows,
  convexHull,
  layoutVisibleLines,
  maxHullDisplacement,
  orderFlowSlots,
  prepareDocument,
  stepDocumentLine,
  type DocCursor,
  type OrderedSlot,
  type PhysicsMode,
  type Point2D,
  type PreparedDocument,
} from '../utils/text-flow'

export interface StageConfig {
  polytope: PolytopeId
  physicsMode: PhysicsMode
  speed: number
  depth4D: number
  zoom: number
  text: string
  embed: boolean
}

export interface StageCallbacks {
  onProgress: (progress: number) => void
  onZoomChange: (zoom: number) => void
  onDepthChange: (depth4D: number) => void
}

export interface StageStats {
  frames: number
  webglRenders: number
  textLayouts: number
  textSkipped: number
  idleFrames: number
  visibleLines: number
}

export interface StageController {
  updateConfig: (patch: Partial<StageConfig>) => void
  exportPng: () => string
  getStats: () => StageStats
  dispose: () => void
}

const FONT_FAMILY =
  '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Iowan Old Style", serif'

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

function getTypography(w: number, embed: boolean) {
  const mobile = w <= 640
  const tablet = w <= 1080
  return {
    font: `500 ${mobile ? 14 : tablet ? 16 : 17}px ${FONT_FAMILY}`,
    lineHeight: mobile ? 23 : tablet ? 26 : 29,
    topInset: Math.round((mobile ? 112 : tablet ? 140 : 154) * (embed ? 0.25 : 1)),
    bottomInset: Math.round((mobile ? 70 : tablet ? 82 : 90) * (embed ? 0.35 : 1)),
    screenPadding: mobile ? 20 : tablet ? 38 : 64,
    objectPadding: mobile ? 22 : tablet ? 32 : 40,
    minSlotWidth: mobile ? 72 : tablet ? 108 : 132,
  }
}

export function createStageEngine(
  host: HTMLElement,
  textCanvas: HTMLCanvasElement,
  initial: StageConfig,
  callbacks: StageCallbacks,
): StageController {
  const ctx = textCanvas.getContext('2d')!
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let config: StageConfig = { ...initial }
  let width = 1
  let height = 1
  let dpr = 1
  let typography = getTypography(window.innerWidth, initial.embed)
  let fadeGradient: CanvasGradient | null = null

  // Pre-allocated WebGL scene and typed-array pools (zero per-frame heap allocation)
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100)
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;'
  host.appendChild(renderer.domElement)

  const key = new THREE.DirectionalLight(0xffffff, 2.0)
  key.position.set(3.2, 3.8, 5.4)
  const rim = new THREE.PointLight(0x57b8ff, 30, 20, 2)
  rim.position.set(-2.6, -1.3, 4.6)
  const back = new THREE.PointLight(0x9f8cff, 20, 22, 2)
  back.position.set(2.4, 1.4, -4.8)
  scene.add(new THREE.AmbientLight(0xbce6ff, 1.5), key, rim, back)

  const surfaceIndex = new Uint16Array(MAX_POLYTOPE_TRIANGLES * 3)
  const surfacePos = new Float32Array(MAX_POLYTOPE_VERTICES * 3)
  const linePos = new Float32Array(MAX_POLYTOPE_EDGES * 2 * 3)
  const pointPos = new Float32Array(MAX_POLYTOPE_VERTICES * 3)
  const projected3D = new Float32Array(MAX_POLYTOPE_VERTICES * 3)

  const surfaceGeo = new THREE.BufferGeometry()
  surfaceGeo.setAttribute('position', new THREE.BufferAttribute(surfacePos, 3))
  surfaceGeo.setIndex(new THREE.BufferAttribute(surfaceIndex, 1))
  const surfaceMat = new THREE.MeshPhysicalMaterial({
    color: 0xaadfff,
    emissive: 0x163960,
    emissiveIntensity: 0.45,
    transparent: true,
    opacity: 0.14,
    metalness: 0.12,
    roughness: 0.14,
    clearcoat: 1,
    side: THREE.DoubleSide,
    depthWrite: false,
  })

  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3))
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x9ed9ff,
    transparent: true,
    opacity: 0.68,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })

  const pointGeo = new THREE.BufferGeometry()
  pointGeo.setAttribute('position', new THREE.BufferAttribute(pointPos, 3))
  const pointMat = new THREE.PointsMaterial({
    color: 0xf4fbff,
    size: 0.095,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })

  scene.add(
    new THREE.Mesh(surfaceGeo, surfaceMat),
    new THREE.LineSegments(lineGeo, lineMat),
    new THREE.Points(pointGeo, pointMat),
  )

  const screenPool: Point2D[] = Array.from({ length: MAX_POLYTOPE_VERTICES }, () => ({
    x: 0,
    y: 0,
  }))
  const activePts: Point2D[] = []
  const displayEuler = new THREE.Euler()
  const tmpVec = new THREE.Vector3()
  const pointers = new Map<number, Point2D>()

  let rotXW = -0.45
  let rotYZ = 0.72
  let inertiaXW = 0
  let inertiaYZ = 0
  let animTime = 0
  let prevTs = 0
  let morph = 1
  let curZoom = initial.zoom
  let curDepth = initial.depth4D
  let interactMix = 0
  let dragging = false
  let lastPinch = 0
  let lastTouchY = 0
  let touchCarry = 0
  let wheelCarry = 0

  let doc: PreparedDocument | null = null
  let history: DocCursor[] = [{ paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 }]
  let scrollIdx = 0
  let lastProgress = -1
  let lastHull: Point2D[] = []
  let lastSlots: OrderedSlot[] = []
  let sceneDirty = true
  let textDirty = true
  let disposed = false
  let rafId = 0

  const stats: StageStats = {
    frames: 0,
    webglRenders: 0,
    textLayouts: 0,
    textSkipped: 0,
    idleFrames: 0,
    visibleLines: 0,
  }

  function applyTopology(id: PolytopeId) {
    const spec = POLYTOPES[id]
    surfaceIndex.set(spec.triangles)
    surfaceGeo.getIndex()!.needsUpdate = true
    surfaceGeo.setDrawRange(0, spec.triangles.length)
    lineGeo.setDrawRange(0, spec.edges.length)
    pointGeo.setDrawRange(0, spec.vertexCount)
  }

  function updateCameraZ() {
    const aspect = Math.max(0.35, width / Math.max(1, height))
    camera.position.set(0, 0.06, (aspect < 1 ? 10.6 / Math.pow(aspect, 0.56) : 11.4) / curZoom)
  }

  function emitProgress() {
    if (!doc || doc.totalSegments <= 0) {
      if (lastProgress !== 0) callbacks.onProgress((lastProgress = 0))
      return
    }
    const cur = history[scrollIdx] ?? { paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 }
    let consumed = cur.segmentIndex
    for (let i = 0; i < cur.paragraphIndex; i += 1) {
      consumed += Math.max(1, doc.paragraphs[i]!.segments.length)
    }
    const progress = clamp(consumed / doc.totalSegments, 0, 1)
    if (Math.abs(progress - lastProgress) >= 0.004 || progress === 0 || progress === 1) {
      callbacks.onProgress((lastProgress = progress))
    }
  }

  function prepareText() {
    try {
      doc = prepareDocument(config.text, typography.font)
    } catch {
      doc = null
    }
    history = [{ paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 }]
    scrollIdx = 0
    lastHull = []
    textDirty = true
    emitProgress()
  }

  function resize() {
    width = Math.max(1, window.innerWidth)
    height = Math.max(1, window.innerHeight)
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    const prevFont = typography.font
    typography = getTypography(width, config.embed)

    camera.aspect = width / height
    updateCameraZ()
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, height)

    textCanvas.width = Math.round(width * dpr)
    textCanvas.height = Math.round(height * dpr)
    fadeGradient = ctx.createLinearGradient(0, 0, 0, height)
    fadeGradient.addColorStop(0, 'rgba(0,0,0,0)')
    fadeGradient.addColorStop(0.12, 'rgba(0,0,0,1)')
    fadeGradient.addColorStop(0.88, 'rgba(0,0,0,1)')
    fadeGradient.addColorStop(1, 'rgba(0,0,0,0)')

    if (prevFont !== typography.font) prepareText()
    else {
      lastHull = []
      textDirty = true
    }
    sceneDirty = true
  }

  function drawText(hull: readonly Point2D[]) {
    stats.textLayouts += 1
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)
    if (!doc) return

    const centerX = hull.length > 0 ? hull.reduce((s, p) => s + p.x, 0) / hull.length : width * 0.5
    const rows = buildFlowRows({
      viewportWidth: width,
      viewportHeight: height,
      ...typography,
      hull,
      physicsMode: config.physicsMode,
    })
    lastSlots = orderFlowSlots(rows, centerX)
    const start = history[scrollIdx] ?? { paragraphIndex: 0, segmentIndex: 0, graphemeIndex: 0 }
    const lines = layoutVisibleLines(doc, lastSlots, start, centerX)
    stats.visibleLines = lines.length
    if (lines.length === 0) return

    if (config.physicsMode === 'attract' && hull.length >= 3) {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(hull[0]!.x, hull[0]!.y)
      for (let i = 1; i < hull.length; i += 1) ctx.lineTo(hull[i]!.x, hull[i]!.y)
      ctx.closePath()
      ctx.strokeStyle = `rgba(131, 213, 255, ${(0.14 + interactMix * 0.14).toFixed(2)})`
      ctx.setLineDash([4, 6])
      ctx.stroke()
      ctx.restore()
    }

    ctx.font = typography.font
    ctx.textBaseline = 'top'
    const centerY = height * 0.52
    const invSpan = 1 / Math.max(1, height * 0.44)
    const primaryBase = 0.72 + interactMix * 0.24
    const ambientBase = 0.28 + interactMix * 0.26

    for (const line of lines) {
      if (!line.text) continue
      const dist = Math.min(1, Math.abs(line.y - centerY) * invSpan)
      const alpha =
        line.kind === 'primary'
          ? Math.max(0.42, primaryBase - dist * 0.2)
          : Math.max(0.14, ambientBase - dist * 0.1)
      ctx.fillStyle =
        line.kind === 'primary'
          ? `rgba(244, 249, 255, ${alpha.toFixed(3)})`
          : `rgba(162, 196, 224, ${alpha.toFixed(3)})`
      ctx.fillText(line.text, Math.round(line.x), Math.round(line.y))
    }

    if (fadeGradient) {
      ctx.save()
      ctx.globalCompositeOperation = 'destination-in'
      ctx.fillStyle = fadeGradient
      ctx.fillRect(0, 0, width, height)
      ctx.restore()
    }
  }

  function renderFrame(dt: number, force: boolean, snapshotOnly = false) {
    if (reducedMotion.matches) {
      inertiaXW = 0
      inertiaYZ = 0
    }
    const rotating = !reducedMotion.matches && config.speed > 0 && !dragging
    const hasInertia = Math.abs(inertiaXW) >= 1e-4 || Math.abs(inertiaYZ) >= 1e-4
    const zoomDelta = config.zoom - curZoom
    const depthDelta = config.depth4D - curDepth
    const interactDelta = (dragging ? 1 : 0) - interactMix
    const moving =
      force ||
      sceneDirty ||
      rotating ||
      hasInertia ||
      morph < 1 ||
      Math.abs(zoomDelta) > 0.001 ||
      Math.abs(depthDelta) > 0.001

    if (!moving && !textDirty && Math.abs(interactDelta) < 0.004) {
      stats.idleFrames += 1
      return
    }

    if (!snapshotOnly) {
      if (Math.abs(zoomDelta) > 0.001) {
        curZoom += zoomDelta * Math.min(1, dt * 12)
        updateCameraZ()
      } else curZoom = config.zoom

      curDepth =
        Math.abs(depthDelta) > 0.001 ? curDepth + depthDelta * Math.min(1, dt * 12) : config.depth4D
      if (Math.abs(interactDelta) >= 0.004) {
        interactMix += interactDelta * Math.min(1, dt * 10)
        textDirty = true
      } else interactMix = dragging ? 1 : 0
      if (morph < 1) morph = Math.min(1, morph + dt * 3.2)
    }

    if (moving) {
      if (!snapshotOnly && !dragging && !reducedMotion.matches) {
        animTime += dt * config.speed
        rotXW += dt * 0.34 * config.speed + inertiaXW
        rotYZ += dt * 0.21 * config.speed + inertiaYZ
        inertiaXW = Math.abs(inertiaXW) < 1e-4 ? 0 : inertiaXW * 0.935
        inertiaYZ = Math.abs(inertiaYZ) < 1e-4 ? 0 : inertiaYZ * 0.93
      }

      const spec = POLYTOPES[config.polytope]
      const ease = 1 - (1 - morph) ** 3
      surfaceMat.opacity = (spec.id === '24-cell' ? 0.09 : 0.14) * (0.4 + 0.6 * ease)
      lineMat.opacity = (spec.id === '24-cell' ? 0.52 : 0.68) * (0.5 + 0.5 * ease)
      displayEuler.set(
        0.52 + Math.sin(animTime * 0.38) * 0.08 + inertiaYZ * 5,
        -0.46 + Math.cos(animTime * 0.29) * 0.09 + inertiaXW * 6,
        Math.sin(animTime * 0.22) * 0.14,
      )

      rotateAndProject4DInto(
        spec.vertices,
        spec.vertexCount,
        rotXW,
        rotYZ,
        curDepth,
        (0.82 + 0.18 * ease) * 1.38,
        projected3D,
      )

      const halfW = width * 0.5
      const halfH = height * 0.5
      activePts.length = spec.vertexCount
      for (let i = 0; i < spec.vertexCount; i += 1) {
        const b3 = i * 3
        tmpVec
          .set(projected3D[b3]!, projected3D[b3 + 1]!, projected3D[b3 + 2]!)
          .applyEuler(displayEuler)
        pointPos[b3] = surfacePos[b3] = tmpVec.x
        pointPos[b3 + 1] = surfacePos[b3 + 1] = tmpVec.y
        pointPos[b3 + 2] = surfacePos[b3 + 2] = tmpVec.z
        tmpVec.project(camera)
        const pt = screenPool[i]!
        pt.x = tmpVec.x * halfW + halfW
        pt.y = -tmpVec.y * halfH + halfH
        activePts[i] = pt
      }

      for (let e = 0, c = 0; e < spec.edges.length; e += 2) {
        const a3 = spec.edges[e]! * 3
        const b3 = spec.edges[e + 1]! * 3
        linePos[c++] = pointPos[a3]!
        linePos[c++] = pointPos[a3 + 1]!
        linePos[c++] = pointPos[a3 + 2]!
        linePos[c++] = pointPos[b3]!
        linePos[c++] = pointPos[b3 + 1]!
        linePos[c++] = pointPos[b3 + 2]!
      }

      pointGeo.attributes.position!.needsUpdate = true
      lineGeo.attributes.position!.needsUpdate = true
      surfaceGeo.attributes.position!.needsUpdate = true
      surfaceGeo.computeVertexNormals()
      renderer.render(scene, camera)
      stats.webglRenders += 1
      sceneDirty = false
    }

    const hull = convexHull(activePts)
    if (!force && !textDirty && maxHullDisplacement(lastHull, hull) < 0.5) {
      stats.textSkipped += 1
      return
    }
    lastHull = hull.map((p) => ({ x: p.x, y: p.y }))
    textDirty = false
    drawText(hull)
  }

  function scrollLines(delta: number) {
    if (!delta || !doc) return
    if (delta < 0) {
      const next = Math.max(0, scrollIdx + delta)
      if (next !== scrollIdx) {
        scrollIdx = next
        textDirty = true
        emitProgress()
      }
      return
    }
    let moved = false
    const fallbackW = Math.max(120, width * 0.36)
    for (let s = 0; s < delta; s += 1) {
      const slot = lastSlots[scrollIdx % Math.max(1, lastSlots.length)]
      const step = stepDocumentLine(
        doc,
        history[scrollIdx]!,
        slot ? slot.right - slot.left : fallbackW,
      )
      if (!step || step.next.paragraphIndex >= doc.paragraphs.length) break
      history[++scrollIdx] = step.next
      moved = true
    }
    if (moved) {
      textDirty = true
      emitProgress()
    }
  }

  const isUi = (t: EventTarget | null) =>
    t instanceof Element && t.closest('[data-ui-control]') !== null

  function onPointerDown(e: PointerEvent) {
    if (isUi(e.target)) return
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      lastPinch = Math.hypot(b!.x - a!.x, b!.y - a!.y)
      dragging = false
      return
    }
    dragging = true
    lastTouchY = e.clientY
    touchCarry = 0
    textDirty = true
  }

  function onPointerMove(e: PointerEvent) {
    const prev = pointers.get(e.pointerId)
    if (!prev) return
    const dx = e.clientX - prev.x
    const dy = e.clientY - prev.y
    prev.x = e.clientX
    prev.y = e.clientY

    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      const dist = Math.hypot(b!.x - a!.x, b!.y - a!.y)
      if (lastPinch > 10 && dist > 10) {
        config.zoom = clamp(config.zoom * (dist / lastPinch), 0.65, 1.45)
        callbacks.onZoomChange(Number(config.zoom.toFixed(2)))
        sceneDirty = true
      }
      lastPinch = dist
      return
    }
    if (!dragging) return

    if (e.pointerType === 'touch' && Math.abs(dy) > Math.abs(dx) * 1.35) {
      touchCarry += lastTouchY - e.clientY
      lastTouchY = e.clientY
      const stepPx = typography.lineHeight * 0.6
      if (Math.abs(touchCarry) >= stepPx) {
        const steps = Math.trunc(touchCarry / stepPx)
        touchCarry -= steps * stepPx
        scrollLines(steps * 2)
      }
      return
    }
    lastTouchY = e.clientY
    rotXW += dx * 0.0085
    rotYZ += dy * 0.0065
    if (reducedMotion.matches) {
      inertiaXW = 0
      inertiaYZ = 0
    } else {
      inertiaXW = dx * 0.00058
      inertiaYZ = dy * 0.00042
    }
    sceneDirty = true
  }

  function onPointerUp(e: PointerEvent) {
    pointers.delete(e.pointerId)
    if (pointers.size < 2) lastPinch = 0
    if (pointers.size === 0 && dragging) {
      dragging = false
      textDirty = true
    }
  }

  function onWheel(e: WheelEvent) {
    if (isUi(e.target)) return
    e.preventDefault()
    if (e.ctrlKey || e.altKey) {
      config.zoom = clamp(config.zoom * Math.exp(-e.deltaY * 0.0018), 0.65, 1.45)
      callbacks.onZoomChange(Number(config.zoom.toFixed(2)))
      sceneDirty = true
      return
    }
    if (e.shiftKey) {
      config.depth4D = clamp(config.depth4D + e.deltaY * 0.0025, 2.2, 5.5)
      callbacks.onDepthChange(Number(config.depth4D.toFixed(2)))
      sceneDirty = true
      return
    }
    const delta =
      e.deltaMode === 1
        ? e.deltaY * typography.lineHeight
        : e.deltaMode === 2
          ? e.deltaY * height
          : e.deltaY
    wheelCarry += delta
    const unit = reducedMotion.matches ? 48 : 34
    const steps = Math.trunc(wheelCarry / unit)
    if (steps !== 0) {
      wheelCarry -= steps * unit
      scrollLines(steps * 3)
    } else if (Math.abs(delta) >= 0.5) {
      scrollLines(delta > 0 ? 1 : -1)
    }
  }

  function tick(ts: number) {
    if (prevTs === 0) prevTs = ts
    const dt = Math.min((ts - prevTs) / 1000, 0.04)
    prevTs = ts
    stats.frames += 1
    renderFrame(dt, false)
    rafId = requestAnimationFrame(tick)
  }

  applyTopology(initial.polytope)
  resize()
  prepareText()
  window.addEventListener('resize', resize)
  window.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('wheel', onWheel, { passive: false })
  if ('fonts' in document) {
    void document.fonts.ready.then(() => {
      if (!disposed) prepareText()
    })
  }
  rafId = requestAnimationFrame(tick)

  return {
    getStats: () => ({ ...stats }),
    updateConfig(patch) {
      const prev = config
      config = { ...prev, ...patch }
      if (patch.polytope && patch.polytope !== prev.polytope) {
        applyTopology(patch.polytope)
        morph = reducedMotion.matches ? 1 : 0
        if (!reducedMotion.matches) inertiaXW += 0.025
        sceneDirty = textDirty = true
      }
      if (patch.physicsMode && patch.physicsMode !== prev.physicsMode) textDirty = true
      if (patch.text !== undefined && patch.text !== prev.text) prepareText()
      if (patch.embed !== undefined && patch.embed !== prev.embed) resize()
      if (patch.speed !== undefined || patch.depth4D !== undefined || patch.zoom !== undefined) {
        sceneDirty = true
      }
    },
    exportPng() {
      const scale = 2
      const prevDpr = dpr
      if (prevDpr < scale) {
        dpr = scale
        renderer.setPixelRatio(scale)
        textCanvas.width = Math.round(width * scale)
        textCanvas.height = Math.round(height * scale)
      }
      renderFrame(0, true, true)
      const exp = document.createElement('canvas')
      exp.width = Math.max(1, Math.round(width * scale))
      exp.height = Math.max(1, Math.round(height * scale))
      const g = exp.getContext('2d')!
      g.scale(scale, scale)
      const bg = g.createLinearGradient(0, 0, 0, height)
      bg.addColorStop(0, '#07111d')
      bg.addColorStop(0.55, '#02050c')
      bg.addColorStop(1, '#010208')
      g.fillStyle = bg
      g.fillRect(0, 0, width, height)
      g.drawImage(renderer.domElement, 0, 0, width, height)
      g.drawImage(textCanvas, 0, 0, width, height)
      g.font = '500 11px Inter, system-ui, sans-serif'
      g.fillStyle = 'rgba(188, 213, 236, 0.58)'
      g.fillText(
        `PRETEXT · ${POLYTOPES[config.polytope].title} · ${config.physicsMode.toUpperCase()}`,
        28,
        height - 20,
      )
      const url = exp.toDataURL('image/png')
      if (prevDpr < scale) {
        dpr = prevDpr
        renderer.setPixelRatio(prevDpr)
        textCanvas.width = Math.round(width * prevDpr)
        textCanvas.height = Math.round(height * prevDpr)
        renderFrame(0, true, true)
      }
      return url
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerUp)
      window.removeEventListener('wheel', onWheel)
      surfaceGeo.dispose()
      surfaceMat.dispose()
      lineGeo.dispose()
      lineMat.dispose()
      pointGeo.dispose()
      pointMat.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
