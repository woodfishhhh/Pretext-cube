# PROJECT KNOWLEDGE BASE

## OVERVIEW

4D polytope typography exhibit built with Vue 3, TypeScript, Vite 8, Three.js, and `@chenglou/pretext`. Renders 8-cell, 16-cell, and 24-cell 4D polytopes in WebGL alongside a single-layer HiDPI 2D `<canvas>` text-flow engine with zero-allocation frame loop and `< 0.5px` dirty-hull skip.

## STRUCTURE

```
src/
├── assets/articles.ts      # 3 curated Chinese / English / bilingual essays
├── engine/stage.ts         # Unified zero-alloc WebGL + HiDPI Canvas text engine + PNG export
├── utils/polytopes.ts      # 8-cell / 16-cell / 24-cell exact 4D geometry & guarded projection
├── utils/text-flow.ts      # Convex hull, scanline interval carving, physics layout, pretext wrapper
├── utils/text-flow.test.ts # Vitest + fast-check property tests & invariant verification
├── App.vue                 # Exhibit shell, restrained floating dock, custom text drawer, ?embed=1
├── main.ts                 # Vue entry
└── style.css               # Global theme tokens & base styles
docs/
├── invariants.md           # Formal proofs, counterexamples & fixes for all core invariants
└── how-to-use-pretext.md   # @chenglou/pretext usage notes
```

## CONVENTIONS

- Strict TypeScript (`strict: true`, `noUnusedLocals: true`, `erasableSyntaxOnly: true`), zero `any` / `@ts-ignore`.
- Prettier formatting enforced via `npm run format` / `npm run format:check` (`.prettierrc`).
- Zero per-frame WebGL buffer allocations in `src/engine/stage.ts` hot loop; dirty-hull `< 0.5px` skip and stationary idle sleep.
- All mathematical & typography invariants in `docs/invariants.md` are verified by `fast-check` in `src/utils/text-flow.test.ts`.

## COMMANDS

```bash
npm run dev          # Vite dev server
npm run test         # Vitest + fast-check property tests
npm run format:check # Prettier check
npm run build        # vue-tsc -b && vite build
npm run build:pages  # GitHub Pages build
```
