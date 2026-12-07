# Pretext 核心隐式不变量与形式化验证报告

本文档系统列出 Pretext 四维多面体流式排版引擎的全部核心隐式不变量（Implicit Invariants），对每条不变量给出数学证明或反例修复记录，并与 `src/utils/text-flow.test.ts` 中的 `fast-check` 属性测试一一对应。

---

## 不变量总览

| 编号 | 名称 | 核心约束 | 验证方式 |
| --- | --- | --- | --- |
| **I-1** | 文本守恒不变量 | 任意原文经分段、变宽断行后拼接，与标准化原文逐字符严格相等（零丢字、零重字） | 数学归纳 + `fast-check` (250 runs) + 3 篇精选短文 |
| **I-2** | 零侵入不变量 | 任意模式（排斥绕流 / 引力贴边）下，每行文字包围盒与多面体凸包内部交集严格为空 | 凸集线性极值定理证明 + `fast-check` (250 runs) |
| **I-3** | 凸包退化安全与有限性不变量 | 任意退化投影（共线、重合、`< 3` 顶点、`w >= d`、`NaN`/`Infinity`、`lineHeight <= 0`）下输出全有限、不除零、不死循环、不令全屏文字蒸发 | 边界反例修复 + `fast-check` (550 runs) |
| **I-4** | 4D 多面体拓扑与范数守恒不变量 | 8-cell (16v/32e)、16-cell (8v/24e)、24-cell (24v/96e) 顶点/边/度/外接球半径与 4D 正交旋转范数严格守恒 | 代数群证明 + 精确拓扑断言 + `fast-check` (200 runs) |
| **I-5** | 凸包严格凸性与包围性不变量 | 凸包无重复顶点、点数 `>= 3` 时严格逆时针凸转角（`cross > 0`），并包围全部输入点 | Andrew 单调链 + 浮点反例修复 + `fast-check` (300 runs) |
| **I-6** | 槽位有序性与宽度下界不变量 | 切分后的槽位严格位于容器内、互不相交、按左到右排序、宽度 `>= minSlotWidth` | 不变式归纳 + `fast-check` (250 runs) |
| **I-7** | 脏凸包跳过等价性不变量 | 顶点最大位移 `< 0.5px` 且输入状态未变时跳过重排；顶点数变化或含非有限数时位移为 `Infinity`（强制重排） | 单元测试 + 实时运行统计 |

---

## 逐条证明与反例修复记录

### I-1：文本守恒不变量（Text Conservation）

**形式化陈述**
设输入字符串为 $S$，经换行与软连字符标准化得 $S' = \text{normalizeSourceText}(S) = P_0 \mathbin{\Vert} \text{`\n`} \mathbin{\Vert} \dots \mathbin{\Vert} P_{m-1}$。对于任意非空正宽度序列 $W = (w_0, w_1, \dots, w_{k-1}) \in \mathbb{R}_{>0}^k$，令 $\mathcal{L} = \text{layoutEntireDocument}(\text{prepareDocument}(S, f), W)$，则：

$$\text{reconstructDocumentText}(\mathcal{L}) \equiv S'$$

**证明与实现保障**
1. `@chenglou/pretext` 在默认 `whiteSpace: 'normal'` 模式下会折叠连续空格并吞掉换行边界处的尾随空格，从而破坏逐字守恒。本引擎对每个段落显式传入 `{ whiteSpace: 'pre-wrap' }`，使普通空格映射为 `preserved-space`，永不在行边界被丢弃。
2. 段落按 `\n` 显式切分；空段落产生单条空文本行并标记 `paragraphEnd = true`，保证空行与多段落结构同样逐字可逆。
3. 游标推进函数 `stepDocumentLine` 在单段内严格按照 `layoutNextLine` 返回的半开区间 `[start, end)` 单调前进直至段尾，不跳过、不回退任何 grapheme。

---

### I-2：零侵入不变量（Zero-Intrusion）

**形式化陈述**
设 4D 多面体 2D 投影的凸包为闭凸集 $P = \text{conv}(V) \subset \mathbb{R}^2$。对于排版输出中的任意一行文本及其所在槽位矩形 $R_i = [x_i, x_i + w_i] \times [y_i, y_i + h]$（其中 $x_i \ge \text{slot.left},\; x_i + w_i \le \text{slot.right}$），均有：

$$\text{int}(R_i) \cap P = \emptyset$$

**数学证明**
1. 令水平条带 $B_i = \mathbb{R} \times [y_i - p_y,\; y_i + h + p_y]$（$p_y \ge 0$）。由于 $P$ 与 $B_i$ 均为闭凸集，其交集 $Q = P \cap B_i$ 为紧凸多边形（或线段、点、空集）。
2. 线性泛函 $f(x, y) = x$ 在紧凸集 $Q$ 上的极小值与极大值必在 $Q$ 的极点（顶点）处取得。而 $Q$ 的每个顶点仅可能来源于两处：
   - $P$ 本身落入 $B_i$ 内部的顶点；
   - $P$ 的边与水平边界 $y = y_i - p_y$ 或 $y = y_i + h + p_y$ 的交点。
3. `getPolygonIntervalForBand` 穷举上述全部候选项并取 $[x_{\min} - p_x,\; x_{\max} + p_x]$（$p_x \ge 0$），因此必然包含 $Q$ 在 $x$ 轴上的完整投影区间 $[\min_Q x,\; \max_Q x]$。
4. `carveTextLineSlots` 从基底区间中扣除该障碍区间，确保任意输出槽位与 $[\min_Q x,\; \max_Q x]$ 的开区间交集为空。
5. `resolveLineDrawX` 在「排斥绕流」与「引力贴边」（左槽右对齐、右槽左对齐、上下槽居中吸附）两种力学模式下，均将绘制坐标严格钳制在 `[slot.left, slot.right - clampedWidth]` 内，故 $\text{int}(R_i) \cap P = \emptyset$ 恒成立。

**基线版本发现的反例与修复**
- **反例 1（移动端文字穿模）**：旧版 `usePretextFlow.ts` 在障碍物占满列宽导致 `leftIntervals.length === 0` 时，执行了 `leftIntervals = [leftPageInterval]` 兜底回退，导致移动端文字直接叠压在超立方体正上方。**修复**：彻底删除该违规回退，并结合基于纵横比的自适应相机距离，确保任何视口下凸包内外严格零重叠。
- **反例 2（单点扫描线漏检）**：旧版 `getWireframeIntervalForBand` 仅采样行中点 `y = (bandTop + bandBottom) * 0.5`，当斜边或顶点侵入行带上半部或下半部时会产生文字切角穿模。**修复**：统一改用完整的闭带凸包相交 `getPolygonIntervalForBand(hull, y, y + lineHeight, padX, padY)`。
- **反例 3（后置 `driftX` 位移侵入）**：旧版 `OrbitTextLayer.vue` 在槽位切分之后对行施加 `translate3d(driftX, 0, 0)`，将行横向推入禁区。**修复**：移除后置偏移，所有水平定位统一在 `resolveLineDrawX` 的槽位安全边界内完成。

---

### I-3：凸包退化安全与有限性不变量（Degeneracy Safety & Finiteness）

**形式化陈述**
对于任意实数或非有限输入（`NaN`、`±Infinity`、全重合点集、全共线点集、少于 3 个顶点、$d_{4D} \le w$ 奇点、`lineHeight <= 0`），4D 投影、凸包构建、槽位切分与行生成流水线必须在有限步内终止，所有输出坐标严格满足 `Number.isFinite`，且非法障碍物不得抹除合法文本槽位。

**发现的反例与修复**
- **反例 1（4D 投影奇点引发全屏文字消失）**：旧版 `project4DTo3D` 直接计算 `distance4D / (distance4D - w)`；当 $w = d_{4D}$ 时产生 `Infinity` 并在后续运算中传播为 `NaN`；旧版 `carveTextLineSlots` 对 `NaN` 障碍物的三次比较全返回 `false`，直接清空全部槽位，导致整屏文字瞬间消失。**修复**：`rotateAndProject4DInto` 强制 `safeDist >= 1.8` 且 `denom = Math.max(safeDist - rw, 0.25)`；同时 `carveTextLineSlots` 显式跳过任何非有限或倒置障碍物。
- **反例 2（全重合点集产出重复顶点）**：旧版 `convexHull` 对全相同点返回长度为 2 的重复点数组。**修复**：排序后先去重，全重合点集严格返回单点 `[p]`。
- **反例 3（`lineHeight <= 0` 死循环）**：旧版 `buildFlowRows` 缺少 `lineHeight > 0` 守卫。**修复**：入口校验全部几何尺寸有限且严格为正。
- **反例 4（IEEE-754 次正规数下溢与共线 ULP 漂移 — 由 `fast-check` 实测发现）**：
  - 收缩反例 A：`[{x:0, y:-3.41e-222}, {x:0, y:-3.75e-222}, {x:7.24e-102, y:0}]`，叉积下溢至 `~1e-323` 导致其中一条边叉积舍入为精确 `0`，破坏严格凸性。
  - 收缩反例 B：参数方程共线点在 `dx * t` 处产生 1 ULP 舍入误差，使共线 3 点未被弹出。
  - 收缩反例 C（近垂直发卡针尖）：`[{x:0, y:-2e-21}, {x:5e-324, y:0}, {x:-2e-10, y:0}, {x:0, y:5000}]`，若在退化回退时简单按 `x` 排序取首尾，会丢失 `y = 5000` 端点；若在 Andrew 单调链内使用宽松容差，则会把 180° 尖端误判为共线弹出。
  - **修复**：单调链阶段保持精确 `cross <= 0`；后置清理仅弹出前向共线点（`dot(curr - prev, next - curr) >= 0`）；退化面积判定按主跨度轴（`spanX >= spanY` 选 X 极值，否则选 Y 极值）返回真实极端点 `degenerateEndpoints`。全部反例已写入回归锁定测试。

---

### I-4：4D 多面体拓扑与正交旋转范数守恒

**形式化陈述**
三种正四维多胞体均构造在半径 $R = \sqrt{2}$ 的三维球面 $S^3(\sqrt{2}) \subset \mathbb{R}^4$ 上：

| 多胞体 | Schläfli 符号 | 顶点数 $V$ | 边数 $E$ | 顶点度 $d$ | 等边长 $L$ | 外接球半径 $R$ | 渲染三角面数 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **8-Cell**（超立方体） | `{4, 3, 3}` | 16 | 32 | 4 | $\sqrt{2}$ | $\sqrt{2}$ | 24（内外双立方壳） |
| **16-Cell**（正十六胞体） | `{3, 3, 4}` | 8 | 24 | 6 | $2$ | $\sqrt{2}$ | 32 |
| **24-Cell**（正二十四胞体） | `{3, 4, 3}` | 24 | 96 | 8 | $\sqrt{2}$ | $\sqrt{2}$ | 96 |

**代数证明**
4D 旋转由两个正交平面旋转矩阵的直和构成：

$$R(\theta, \phi) = R_{XW}(\theta) \oplus R_{YZ}(\phi) \in SO(4)$$

由于 $R_{XW}(\theta)^\top R_{XW}(\theta) = I_2$ 且 $R_{YZ}(\phi)^\top R_{YZ}(\phi) = I_2$，对任意顶点 $v \in \mathbb{R}^4$ 有 $\|R(\theta, \phi) v\|_2^2 = \|v\|_2^2 = 2$，因此旋转后恒满足 $|w'| \le \sqrt{2} < 1.8 \le d_{4D}$，从代数层面彻底消除真实多胞体投影中的分母零点。

---

### I-5、I-6、I-7：凸包严格凸性、槽位有序性与脏凸包跳过

- **I-5**：经前向共线清理与主轴退化收口后，任何 `hull.length >= 3` 的输出均满足 `cross(h[i], h[i+1], h[i+2]) > 0`，无重复顶点，且全部输入点均落于凸包内部或边界（浮点误差 $\le 10^{-6} \cdot \text{scale}$）。
- **I-6**：`carveTextLineSlots` 对任意数量的合法/非法障碍区间，输出槽位均满足 `base.left <= s_0.left < s_0.right <= s_1.left < ... <= base.right` 且 `s_k.right - s_k.left >= minSlotWidth`。
- **I-7**：`maxHullDisplacement(prev, next)` 定义为逐顶点欧氏位移最大值 $\max_i \|p_i - q_i\|_2$（顶点数不同或出现非有限数时返回 $+\infty$）。当且仅当该值 `< 0.5px` 且文本/力学模式/交互权重/视口均未变化时跳过重排与 2D Canvas 重绘；当 `speed === 0` 且无惯性/过渡时，连同 WebGL 渲染一并进入零开销静止态。
