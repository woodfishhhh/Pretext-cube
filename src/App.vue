<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, useTemplateRef, watch } from 'vue'

import { CURATED_ARTICLES } from './assets/articles'
import { createStageEngine, type StageController } from './engine/stage'
import { POLYTOPE_LIST, POLYTOPES, type PolytopeId } from './utils/polytopes'
import type { PhysicsMode } from './utils/text-flow'

const query = new URLSearchParams(window.location.search)
const isEmbed = query.get('embed') === '1'
const qPoly = query.get('polytope')

const stageHost = useTemplateRef<HTMLDivElement>('stageHost')
const textCanvas = useTemplateRef<HTMLCanvasElement>('textCanvas')

const polytope = ref<PolytopeId>(qPoly === '16-cell' || qPoly === '24-cell' ? qPoly : '8-cell')
const physicsMode = ref<PhysicsMode>(query.get('mode') === 'attract' ? 'attract' : 'repel')
const articleId = ref(CURATED_ARTICLES[0]!.id)
const customText = ref(CURATED_ARTICLES[0]!.content)
const isCustom = ref(false)
const speed = ref(0.1)
const depth4D = ref(3.1)
const zoom = ref(1)
const scrollProgress = ref(0)
const panelOpen = ref(false)
const exportNotice = ref(false)

let engine: StageController | null = null
let noticeTimer = 0
const activeSpec = computed(() => POLYTOPES[polytope.value])

function selectArticle(id: string) {
  const found = CURATED_ARTICLES.find((a) => a.id === id)
  if (!found) return
  articleId.value = found.id
  customText.value = found.content
  isCustom.value = false
}

function handleExportPng() {
  if (!engine) return
  const link = document.createElement('a')
  link.href = engine.exportPng()
  link.download = `pretext-${polytope.value}-${physicsMode.value}.png`
  link.click()
  exportNotice.value = true
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => (exportNotice.value = false), 1600)
}

watch([polytope, physicsMode, speed, depth4D, zoom, customText], () => {
  engine?.updateConfig({
    polytope: polytope.value,
    physicsMode: physicsMode.value,
    speed: speed.value,
    depth4D: depth4D.value,
    zoom: zoom.value,
    text: customText.value,
  })
})

onMounted(() => {
  if (!stageHost.value || !textCanvas.value) return
  engine = createStageEngine(
    stageHost.value,
    textCanvas.value,
    {
      polytope: polytope.value,
      physicsMode: physicsMode.value,
      speed: speed.value,
      depth4D: depth4D.value,
      zoom: zoom.value,
      text: customText.value,
      embed: isEmbed,
    },
    {
      onProgress: (p) => (scrollProgress.value = p),
      onZoomChange: (z) => (zoom.value = z),
      onDepthChange: (d) => (depth4D.value = d),
    },
  )
  ;(window as unknown as { __PRETEXT_ENGINE__?: StageController }).__PRETEXT_ENGINE__ = engine
})

onUnmounted(() => {
  window.clearTimeout(noticeTimer)
  engine?.dispose()
  engine = null
  delete (window as unknown as { __PRETEXT_ENGINE__?: StageController }).__PRETEXT_ENGINE__
})
</script>

<template>
  <main class="shell">
    <div class="atmosphere" aria-hidden="true"></div>
    <div ref="stageHost" class="layer stage-webgl"></div>
    <canvas ref="textCanvas" class="layer stage-text" aria-label="四维流式排版画布"></canvas>

    <template v-if="!isEmbed">
      <header class="hud header">
        <p class="kicker">PRETEXT · 4D TYPOGRAPHY</p>
        <h1 class="title">{{ activeSpec.title }}</h1>
      </header>

      <div class="dock" data-ui-control>
        <div class="capsule">
          <span class="badge"
            >{{ polytope.toUpperCase() }} · {{ physicsMode === 'repel' ? '排斥' : '引力' }}</span
          >
          <button
            type="button"
            class="btn btn--accent"
            data-action="toggle-panel"
            :aria-expanded="panelOpen"
            @click="panelOpen = !panelOpen"
          >
            {{ panelOpen ? '收起' : '控制台' }}
          </button>
        </div>

        <section v-if="panelOpen" class="drawer" aria-label="排版与四维控制面板">
          <div class="group">
            <span class="kicker">4D 多面体家族</span>
            <div class="row">
              <button
                v-for="item in POLYTOPE_LIST"
                :key="item.id"
                type="button"
                class="btn"
                :class="{ active: polytope === item.id }"
                :data-polytope="item.id"
                @click="polytope = item.id"
              >
                {{ item.label }}
              </button>
            </div>
          </div>

          <div class="group">
            <span class="kicker">排版力学模式</span>
            <div class="row">
              <button
                type="button"
                class="btn"
                :class="{ active: physicsMode === 'repel' }"
                data-mode="repel"
                @click="physicsMode = 'repel'"
              >
                排斥绕流
              </button>
              <button
                type="button"
                class="btn"
                :class="{ active: physicsMode === 'attract' }"
                data-mode="attract"
                @click="physicsMode = 'attract'"
              >
                引力贴边
              </button>
            </div>
          </div>

          <div class="group">
            <span class="kicker">精选短文 / 自由贴字</span>
            <div class="row">
              <button
                v-for="art in CURATED_ARTICLES"
                :key="art.id"
                type="button"
                class="btn"
                :class="{ active: !isCustom && articleId === art.id }"
                :data-article="art.id"
                @click="selectArticle(art.id)"
              >
                {{ art.title }}
              </button>
            </div>
            <textarea
              class="editor"
              rows="4"
              :value="customText"
              placeholder="直接粘贴或编辑任意中英文段落，实时绕 4D 多面体流式排版…"
              data-testid="custom-text"
              @input="
                (e) => {
                  customText = (e.target as HTMLTextAreaElement).value
                  isCustom = true
                }
              "
            ></textarea>
          </div>

          <div class="group">
            <label class="slider"
              ><span>运动速度 {{ speed.toFixed(1) }}</span
              ><input
                id="speed-slider"
                v-model.number="speed"
                type="range"
                min="0"
                max="3"
                step="0.1"
            /></label>
            <label class="slider"
              ><span>4D 深度 {{ depth4D.toFixed(1) }}</span
              ><input v-model.number="depth4D" type="range" min="2.2" max="5.5" step="0.1"
            /></label>
            <label class="slider"
              ><span>视图缩放 {{ zoom.toFixed(2) }}×</span
              ><input v-model.number="zoom" type="range" min="0.65" max="1.45" step="0.05"
            /></label>
          </div>

          <button
            type="button"
            class="btn btn--export"
            data-action="export-png"
            @click="handleExportPng"
          >
            {{ exportNotice ? '已导出高清 PNG' : '导出 2× 高清排版帧 PNG' }}
          </button>
        </section>
      </div>

      <aside class="hud meta-left">
        <p class="kicker">几何不变量</p>
        <p class="copy">{{ activeSpec.meta }}</p>
      </aside>
      <aside class="hud meta-right">
        <p class="kicker">交互方式</p>
        <p class="copy">拖拽旋转 · 滚轮翻页 · Alt/双指缩放 · Shift+滚轮调 4D 深度</p>
      </aside>
      <div class="scrollbar" aria-hidden="true">
        <div class="thumb" :style="{ top: `${scrollProgress * 85}%` }"></div>
      </div>
    </template>
  </main>
</template>

<style scoped>
.shell {
  position: relative;
  width: 100vw;
  height: 100svh;
  overflow: hidden;
  isolation: isolate;
}
.layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.atmosphere {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(circle at 50% 50%, rgba(79, 149, 255, 0.16), transparent 26%),
    radial-gradient(circle at 26% 24%, rgba(128, 108, 255, 0.14), transparent 34%);
}
.stage-webgl {
  z-index: 4;
  cursor: grab;
}
.stage-webgl:active {
  cursor: grabbing;
}
.stage-text {
  z-index: 6;
  pointer-events: none;
}
.hud {
  position: absolute;
  z-index: 8;
  pointer-events: none;
}
.header {
  top: 1.6rem;
  left: 2rem;
}
.kicker {
  color: rgba(164, 194, 222, 0.72);
  font-size: 0.68rem;
  letter-spacing: 0.24em;
}
.title {
  color: rgba(247, 251, 255, 0.96);
  font-size: clamp(1.85rem, 5vw, 4.4rem);
  font-weight: 500;
  letter-spacing: -0.05em;
  line-height: 0.94;
  margin-top: 0.35rem;
}
.dock {
  position: absolute;
  top: 1.6rem;
  right: 2rem;
  z-index: 12;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.6rem;
}
.capsule {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.3rem 0.35rem 0.3rem 0.75rem;
  border-radius: 999px;
  background: var(--panel);
  border: 1px solid var(--border);
  backdrop-filter: blur(12px);
}
.badge {
  font-size: 0.7rem;
  letter-spacing: 0.08em;
  color: rgba(206, 226, 246, 0.8);
}
.drawer {
  width: min(350px, calc(100vw - 2rem));
  max-height: calc(100svh - 4.8rem);
  overflow-y: auto;
  touch-action: pan-y;
  padding: 0.9rem;
  border-radius: 14px;
  background: rgba(5, 13, 24, 0.9);
  border: 1px solid var(--border);
  backdrop-filter: blur(16px);
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
}
.group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}
.btn {
  border: 1px solid rgba(131, 213, 255, 0.16);
  background: transparent;
  color: rgba(214, 232, 248, 0.86);
  font-size: 0.74rem;
  padding: 0.32rem 0.62rem;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background 140ms ease,
    border-color 140ms ease;
}
.btn:hover {
  background: rgba(131, 213, 255, 0.14);
  color: #fff;
}
.btn.active {
  background: rgba(131, 213, 255, 0.24);
  border-color: rgba(131, 213, 255, 0.5);
  color: #fff;
}
.btn--accent {
  border-radius: 999px;
  color: var(--accent);
  border-color: transparent;
}
.btn--export {
  width: 100%;
  padding: 0.46rem;
  background: rgba(131, 213, 255, 0.14);
  border-color: rgba(131, 213, 255, 0.34);
}
.editor {
  width: 100%;
  resize: vertical;
  min-height: 72px;
  padding: 0.5rem 0.6rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: rgba(2, 7, 15, 0.74);
  font-size: 0.8rem;
  line-height: 1.48;
  outline: none;
}
.editor:focus {
  border-color: var(--accent);
}
.slider {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.74rem;
  color: rgba(196, 218, 240, 0.86);
}
.slider input {
  width: 148px;
  accent-color: var(--accent);
  cursor: pointer;
}
.meta-left {
  bottom: 1.5rem;
  left: 2rem;
}
.meta-right {
  bottom: 1.5rem;
  right: 2rem;
  text-align: right;
  max-width: 24rem;
}
.copy {
  margin-top: 0.25rem;
  color: rgba(224, 235, 245, 0.8);
  font-size: 0.8rem;
}
.scrollbar {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 5px;
  z-index: 10;
  background: rgba(255, 255, 255, 0.03);
}
.thumb {
  position: absolute;
  left: 0;
  width: 100%;
  height: 15%;
  border-radius: 3px;
  background: rgba(131, 213, 255, 0.45);
  transition: top 90ms linear;
}
@media (max-width: 720px) {
  .header {
    top: 0.9rem;
    left: 1rem;
  }
  .dock {
    top: 0.9rem;
    right: 1rem;
  }
  .badge,
  .meta-right {
    display: none;
  }
  .capsule {
    padding: 0.22rem;
  }
  .meta-left {
    bottom: 0.9rem;
    left: 1rem;
  }
}
</style>
