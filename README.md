# Pretext · 4D Polytope Typography

围绕四维正多胞体实时流式排版的沉浸式 WebGL + Canvas 展陈页，基于 Vue 3、TypeScript、Three.js 与 [`@chenglou/pretext`](https://github.com/chenglou/pretext)。

## 核心特性

- **4D 多面体家族平滑切换**：支持 **8-Cell（超立方体 Tesseract）**、**16-Cell（正十六胞体 Orthoplex）**、**24-Cell（正二十四胞体 Icositetrachoron）**，严格等外接球半径 $R = \sqrt{2}$ 与零分配缓冲池切换。
- **双排版力学模式**：支持 **排斥绕流（Repel）** 与 **引力贴边（Attract）** 实时切换，文字在两种模式下均严格保持零侵入凸包边界。
- **精选短文 & 自由贴字**：内置 3 篇中/英/中英混排精选短文，并可在控制面板中直接粘贴或编辑任意中英文段落实时绕排。
- **一键导出 2× 高清 PNG**：客户端纯本地将背景光晕、WebGL 四维几何体与 HiDPI 文本层合成为 2× 艺术排版帧 PNG。
- **纯净嵌入模式（`?embed=1`）**：隐藏外围标题、控制条与辅助提示，支持 `?embed=1&polytope=24-cell&mode=attract` 参数直嵌博客或展陈卡片。
- **高性能渲染引擎**：单层 HiDPI `<canvas>` 文本流渲染 + 零分配 WebGL 帧循环 + `< 0.5px` 脏凸包跳过与静止态零开销休眠。

## 交互说明

| 操作 | 桌面端 | 移动端 |
| --- | --- | --- |
| 旋转 4D 多面体 | 鼠标拖拽（带惯性） | 单指横向 / 斜向拖动 |
| 翻页滚动文章 | 鼠标滚轮 | 单指纵向滑动 |
| 缩放视角 | `Ctrl` / `Alt` + 滚轮，或面板滑块 | 双指捏合缩放 |
| 调节 4D 投影深度 | `Shift` + 滚轮，或面板滑块 | 面板滑块 |

## 本地开发与验证

```bash
npm install
npm run dev          # 启动本地开发服务
npm run test         # 运行 Vitest 单元测试与 fast-check 属性测试
npm run format:check # Prettier 标准格式校验
npm run build        # vue-tsc 类型检查 + 生产构建
npm run build:pages  # GitHub Pages 路径构建
```

## 工程文档

- 隐式不变量形式化证明与反例修复记录：[docs/invariants.md](docs/invariants.md)
- `@chenglou/pretext` 接入说明：[docs/how-to-use-pretext.md](docs/how-to-use-pretext.md)
