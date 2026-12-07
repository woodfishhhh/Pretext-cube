export interface CuratedArticle {
  id: string
  title: string
  subtitle: string
  content: string
}

export const CURATED_ARTICLES: readonly CuratedArticle[] = [
  {
    id: 'hypercube-zh',
    title: '超立方体与认知维度',
    subtitle: '中文哲学长文',
    content: `我们习惯把世界理解为可以被看见、可以被触摸、可以被命名的事物集合。桌子在这里，窗户在那里，光从东侧进来，影子朝西边倒下。经验告诉我们，空间是三维的，时间是单向的，秩序来自可重复的因果链。于是我们在熟悉中安顿，在确定中生活，误以为“看得见”就等于“理解了”。

超立方体像一枚悄无声息的裂缝，出现在这种安稳的认知中央。它并不粗暴地推翻我们的直觉，而是更温和也更危险地提示：你所依赖的直观，可能只是更大结构在低维中的一层投影。你看到它旋转，看到内外两层立方体互相牵引，看到线段在前后关系里不断交换位置；你以为那是错觉，但也许错觉不是错误，而是你和高维现实之间唯一诚实的翻译。

在二维世界里，居民无法真正理解立方体。他们能看见的只是线段的出现、延展、收缩与消失。对他们而言，那不是“一个物体经过”，而是一系列无从解释的几何事件。我们面对超立方体时，处境并无本质差别。我们同样处在低维的边界上，用有限的感官捕捉无限结构留下的波纹。所谓理解，往往不是抵达对象本身，而是学会在不完整中建立稳定判断。

这恰好触碰了哲学里最古老的焦虑：真理究竟是被揭示，还是被构造？我们在洞穴里看见影子，然后为影子命名，制定逻辑，建立学科，甚至用影子的变化预测未来。久而久之，我们几乎忘了“影子”这个词本身意味着缺席。超立方体提醒我们，理性并不是万能的钥匙，它更像一门手艺：在缺席的中心周围，耐心地搭建一圈又一圈可验证的脚手架。

因此，超立方体首先不是数学对象，而是一种认识论训练。它训练我们把“无法直观”从失败改写为方法。我们不再执着于一次看清全部，而是接受分片、切面、投影、重建。我们承认每一次观察都有坐标系，每一种坐标系都携带偏见。我们愿意在坐标变化中追踪不变量，把“变化”当作通往本质的路径，而不是本质的敌人。

从这个意义上说，超立方体并不遥远。它就在每一种复杂经验里：在人与人的误解里，在历史叙事的冲突里，在同一事实被不同立场解读的分歧里。我们常以为对方在“歪曲事实”，也许更准确的表述是：我们处在不同维度切片上，看见了同一结构的不同阴影。真正的对话，不是要求别人放弃阴影，而是一起寻找那些在多重阴影中仍然保持稳定的关系。

在这个页面里，文字围绕四维多面体流动，并非只是视觉装饰。它是一种论证：当中心结构改变，叙述路径必须随之重排。思想不是石头，思想更像流体。它会因边界改变而改变速度，因障碍出现而分流，因新维度介入而改写句法。能够随结构变化而重排的文字，才配得上讨论高维对象。

当你再次滚动、再次拖拽、再次看见文字因几何而改道时，请把它当作一场小型的思维练习。我们每一次对投影的重新排列，都是对“我以为我懂了”的一次温柔反驳。真正的成熟，不是结论越来越硬，而是模型越来越宽。超立方体就在这里，像一扇没有门把手的门：你无法直接穿过它，但你可以在它面前逐渐变成一个更高维的人。`,
  },
  {
    id: 'flatland-en',
    title: 'Shadows of Four Dimensions',
    subtitle: 'English Spatial Essay',
    content: `A line segment extruded perpendicular to itself becomes a square; a square lifted out of its plane becomes a cube; a cube translated along a fourth orthogonal axis W becomes an 8-cell tesseract. Sixteen vertices, thirty-two edges, twenty-four square faces, and eight cubic cells folded into a symmetry our retinas can only ever witness as shadows.

When a four-dimensional polytope rotates through the XW and YZ planes, edges do not actually stretch or shrink. Every edge of the tesseract, the dual 16-cell orthoplex, and the self-dual 24-cell keeps an invariant Euclidean length in R^4. What bends before your eyes is perspective: vertices approaching the 4D viewpoint swell outward, while distant vertices turn inside out and pass straight through the crystal core.

Typography usually lives in static rectangles, assuming margins are parallel walls that never breathe. Here, the convex hull of the projected polytope carves fresh horizontal intervals at every scanline. In Repel mode, prose parts respectfully around the crystal's aura; in Attract mode, every line leans inward toward the rotating facets, clinging to the silhouette like dust caught in a quiet orbital well.

Even the 24-cell has no three-dimensional analogue—a uniquely four-dimensional jewel of twenty-four vertices and ninety-six triangular faces. Watch how English words, hyphens, and punctuation redistribute across narrowing corridors without ever touching a single edge of the glass frame. The medium itself becomes a proof that layout is geometry in motion.`,
  },
  {
    id: 'bilingual-tech',
    title: '高维拓扑与流式排版笔记',
    subtitle: '中英混合技术短文',
    content: `四维正多胞体家族里最迷人的三位主角分别是 8-Cell（Tesseract，16v / 32e）、16-Cell（Orthoplex，8v / 24e）与独一无二的 24-Cell（Icositetrachoron，24v / 96e）✨。它们共同拥有等距外接球半径 R = √2，在正交旋转矩阵 R_XW(θ) · R_YZ(φ) 作用下严格保持欧氏范数不变。

传统 DOM 绕排每帧都会触发 RecalcStyle + Layout + Compositor 重建：60fps 下几十个带 filter: blur() 的 <div> 足以让主线程与 GPU 合成层不堪重负。借助 @chenglou/pretext 的双阶段测量模型——prepareWithSegments() 预计算字形宽度，layoutNextLine() 以纯算术推进游标——再配合单层 HiDPI <canvas> 渲染与 < 0.5px 脏凸包跳过机制，静态画面可降至接近 0 CPU 占用 ⚡。

更关键的是工程不变量（Invariants）：① 文本守恒——任意窗口宽度、任意中英/标点/Emoji 混排下，所有排版行拼接后必须与原文逐字相等，零丢字、零重字；② 零侵入——每一行文字包围盒与多面体凸包内部严格不相交；③ 退化安全——即便投影共线、重合或接近视点，绝不产生 NaN 或让整屏文字蒸发。

试着打开右上角控制胶囊，切换 16-Cell / 24-Cell，开启「引力贴边」模式，或者直接粘贴你自己的诗歌、论文摘录与代码注释——观察文字如何如流体般贴合四维边界，并一键导出 2× 高清 PNG 艺术帧 🎨。`,
  },
]
