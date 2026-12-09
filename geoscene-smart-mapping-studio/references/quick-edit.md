# 快速修改：符号 / 颜色 / 大小 / 色带

用户对效果不满意时，按这张表找对应改法。**标 ✓ 的是本项目实测过的**，标 ⚠ 的是按 API 语义推断、尚未逐个验证。

## 决策表

| 用户说 | 改哪里 | 见 |
|---|---|---|
| “换成红色 / 改成蓝色” | `renderer.symbol.color` 或 `visualVariables[].stops[].color` | §1 §2 |
| “点大一点 / 小一点” | `renderer.symbol.size` 或 `size` 变量的 `minSize/maxSize` | §1 §3 |
| “线粗一点” | `renderer.symbol.width` | §1 |
| “色带深一点 / 换配色” | `visualVariables[].stops` | §2 |
| “面不要边框 / 边框细一点” | `symbol.outline.width = 0` | §1 |
| “每一类换个颜色” | `uniqueValueInfos[].symbol` | §4 |
| “改成半透明” | `color` 的第四个值 alpha（0–255） | §1 |
| “图例不对 / 图例空了” | 先查 §5 的三个坑 | §5 |

---

## §0 铁律：改符号要落在「样式应用之后」 ✓

**症状**：按 §1 / §3 改了颜色或线宽，页面打开先看到新效果，一秒后弹回默认。

**根因**：生成页在数据就绪后才跑智能制图（`SM.location.createRenderer` 等）重算渲染器，
并整体替换 `layer.renderer`。提前改在默认渲染器上的 symbol 是同一个实例，替换那一刻就丢了。

**正确做法**：把改动写成片段，用 `--after-style` 挂到钩子上，等样式落地后执行。

```js
// patch-red.js —— 文件里直接用 ctx，不要再自己包一层函数
var r = typeof ctx.renderer.clone === "function" ? ctx.renderer.clone() : ctx.renderer;
function paint(sym) {
  if (!sym) return;
  if (sym.type === "simple-line")   { sym.color = [220, 40, 40, 255]; sym.width = 4; }
  if (sym.type === "simple-marker") { sym.color = [220, 40, 40, 255]; sym.size = 14; }
}
paint(r.symbol);
(r.classBreakInfos || []).forEach(function (b) { paint(b.symbol); });
ctx.layer.renderer = r;          // 必须赋回新实例，就地改不刷新图例（§5 坑 3）
```

```bash
node scripts/build.mjs --data 数据.zip --style simple --after-style patch-red.js
```

要点：

- `ctx = { layer, rec, renderer }`，`renderer` 是**样式算完之后**的那一个。
- 分级 / 唯一值样式只改 `renderer.symbol` 无效，要连 `classBreakInfos` / `uniqueValueInfos` 一起改。
- 钩子在「预设样式落地」和「工作台手动点样式卡片」之后都会执行，切换样式不会丢改动。
- 轻量页与工作台都支持；页面运行期也可以直接注册：`__app.afterStyle(fn)`。

---

## §1 改符号 ✓

> ⚠️ 下面的写法**只在样式已定的页面上**成立（工作台里手动点完样式后再改）。
> 用 `build.mjs` 生成页面时，改动必须走 `--after-style` 片段，否则样式应用那一刻会被覆盖——见 §0。

```js
// 点
layer.renderer.symbol = {
  type: "simple-marker", style: "circle",
  size: 12,                              // 像素
  color: [220, 40, 40, 255],             // R,G,B,A（A=255 不透明）
  outline: { color: [255, 255, 255, 255], width: 1 }
};

// 面
layer.renderer.symbol = {
  type: "simple-fill",
  color: [200, 220, 240, 180],           // A=180 半透明
  outline: { color: [90, 110, 140, 255], width: 1 }   // width:0 = 无边框
};

// 线
layer.renderer.symbol = {
  type: "simple-line",
  color: [40, 90, 160, 255],
  width: 2,                              // 像素
  style: "solid"                         // solid | dash | dot | dash-dot
};
```

**注意**：`renderer` 可能是 `SimpleRenderer`（有 `symbol`）或 `ClassBreaksRenderer` / `UniqueValueRenderer`（符号在 `classBreakInfos[]` / `uniqueValueInfos[]` 里，改顶层 `symbol` 无效）。

先判断：

```js
const j = layer.renderer.toJSON();
if (j.type === "simple") { /* 改 renderer.symbol */ }
else if (j.type === "class-breaks") { /* 改 renderer.visualVariables[].stops[].color */ }
else if (j.type === "unique-value") { /* 改 uniqueValueInfos[].symbol */ }
```

---

## §2 改色带 ✓

### 方式 A：`colorScheme` 参数（最干净，推荐）

生成渲染器时直接指定配色方案，**不用事后改 stops**：

```js
const load = (id) => new Promise((res, rej) => require([id], res, rej));
const symColor = await load("geoscene/smartMapping/symbology/color");

// 取配色方案集合（返回对象，不是数组）
const res = symColor.getSchemes({
  basemap: "light-gray-vector",
  geometryType: "polygon",        // point | polyline | polygon
  theme: "high-to-low"
});
// res = { primaryScheme, secondarySchemes[160], basemapId, basemapTheme }

const all = [res.primaryScheme, ...(res.secondarySchemes || [])];
const red = all.find(s => /red|orange|warm/i.test(s.name));   // 如 "Red 2"

// 生成时传 colorScheme（优先级高于 theme 的自动选色）
const r = await SM.color.createContinuousRenderer({
  layer, view, field: "pop2020", theme: "high-to-low", colorScheme: red
});
layer.renderer = r.renderer;
```

**实测**：默认 `Blue 3`（浅蓝→深蓝），传 `Red 2` 后变成浅黄→橙→深红。✓

可用方案名（`secondarySchemes` 部分实测样本）：`Cividis`、`Pink 1`、`Red 2`、`Purple 1`、`Blue 2`、`Green 5`、`Green 6`…

### 方式 B：`colorRamps` + 后置改 stops

要精确控制断点颜色（或渲染器已经生成、只想换色）：

```js
const cr = await load("geoscene/smartMapping/symbology/support/colorRamps");
const ramp = cr.byTag({ includedTags: ["sequential", "reds"] })[0];
// → { name: "Orange 1", tags: [...], colors: [[145,0,0,255], ...] }

const r = layer.renderer.clone();                 // 必须 clone，否则图例不刷新
const vv = r.visualVariables[0].clone();
const n = vv.stops.length, cols = ramp.colors;
vv.stops = vv.stops.map((s, i) => ({
  value: s.value,                                  // 断点保持不变
  color: cols[Math.round(i * (cols.length - 1) / (n - 1))]
}));
r.visualVariables = [vv];
layer.renderer = r;
```

**内置色带 521 个**，按标签筛选（`byTag`，多标签是「且」）：

| 标签 | 含义 | 数量 |
|---|---|---|
| `sequential` + `blues`/`reds`/`greens`/`purples`/`oranges`/`yellows` | 单向渐变 | blues 47 |
| `diverging` | 双向发散 | 213 |
| `categorical` | 分类配色（唯一值用） | 30 |
| `colorblind-friendly` | 色盲友好 | — |
| `light` / `dark` / `bright` / `subdued` | 明度饱和度倾向 | — |

### 方式 C：手写 stops（精确控制）

```js
renderer.visualVariables = [{
  type: "color", field: "pop2020",
  stops: [
    { value: 0,         color: [237, 248, 251, 255] },
    { value: 10000000,  color: [107, 174, 214, 255] },
    { value: 50000000,  color: [33, 113, 181, 255] },
    { value: 120000000, color: [8, 48, 107, 255] }
  ]
}];
```

### 三个必须知道的限制 ✓

1. **`colorRamp` 参数传进 `createContinuousRenderer` 会被静默忽略**（实测传橙色仍返回蓝色）。换色只有两条路：`colorScheme` 参数，或后置改 `stops`。
2. **`colorScheme` 优先于 `theme` 的自动选色**。
3. `stops` 至少 2 个、`value` 必须递增；改完要重新赋值整个 `visualVariables` 数组。

---

## §2b `theme` 的六个取值 ✓

| theme | 语义 | 适用 |
|---|---|---|
| `high-to-low` | 高值深/饱和、低值浅；均值±1σ 区间强调 | **默认首选**，通用的量级表达 |
| `above` | 只强调高值（最大=最强，均值=最弱） | 关心“超出平均多少” |
| `below` | 只强调低值（最小=最强，均值=最弱） | 关心“低于平均多少”如贫困率 |
| `above-and-below` | 双向发散：中间弱色，两端各走一套色相 | 正负对比、偏离均值 |
| `centered-on` | 弱化离群值，突出均值附近的中间段 | 数据有极端值时 |
| `extremes` | 突出两端尾部（均值±1σ 之外） | 找异常/极值 |

**实测**：`above-and-below` 生成 `红→浅红→白→浅蓝→蓝` 的经典发散色带 ✓

---

## §3 改大小 ✓

`SizeVariable` 的坡度**二选一**（官方定义，不能同时配）：

### 方式 A：连续坡度（默认）

```js
renderer.visualVariables = [{
  type: "size",
  field: "pop2020",
  minDataValue: 0, maxDataValue: 126000000,
  minSize: 4,  maxSize: 36
}];
```

- “点太小” → 提高 `minSize`
- “最大太大” → 降 `maxSize`
- “差距不明显” → 拉大 `minSize` 与 `maxSize` 的比

### 方式 B：分级大小（固定几档圆点）

```js
renderer.visualVariables = [{
  type: "size",
  field: "pop2020",
  stops: [                                    // 2–6 个
    { value: 10000000,  size: 6,  label: "< 1000 万" },
    { value: 50000000,  size: 14, label: "1000 万 – 5000 万" },
    { value: 120000000, size: 24, label: "> 5000 万" }
  ]
}];
```

**实测**：图例显示 3 个大小不同的圆点 + 自定义 label，地图按档位变化 ✓

### 两个必须知道的限制 ✓

1. **`stops` 与 `minSize/maxSize` 二选一** —— 同时配会出问题（实测先 clone 旧变量再设 stops，结果 `stops` 变空、图例空）。要切换模式，**用纯 JSON 重建整个 `visualVariables`**，不要在旧对象上改。
2. **没有 `numClasses` 参数** —— 档数由 `stops` 数量决定（3 档就写 3 个 stops）。

正确的切换写法：

```js
// ✓ 整个重建（推荐）
layer.renderer = layer.renderer.clone();
layer.renderer.visualVariables = [{ type: "size", field: F, stops: [...] }];

// ✗ 在旧的 size 变量上改 stops（会残留 minSize/maxSize，导致失效）
```

---

## §4 改唯一值配色 ✓

```js
// ✓ 直接改属性
renderer.uniqueValueInfos.forEach((info) => {
  info.symbol = { type: "simple-marker", size: 10, color: COLORS[info.value] };
});

// ✗ 不要这样（会丢 value/label，图例变空）
// renderer.uniqueValueInfos = infos.map(i => Object.assign({}, i, { symbol: ... }));
```

**坑的原理**：`uniqueValueInfos` 的项是 Collection 项，`value` / `label` 不在自有可枚举属性上，`Object.assign` 只拷自有属性 → 全变 `null` → Legend 出不了图例。

---

## §5 三个必查的坑 ✓

### 坑 1：图例变空 / `value` 为 null

**原因**：用了 `Object.assign({}, info, {...})` 重建对象。

**解法**：`info.xxx = ...` 直接改，或 `info.toJSON()` 后处理。

**验证**：

```js
layer.renderer.toJSON().uniqueValueInfos.map(i => i.label)   // 有 null 就是中招
```

### 坑 2：面图层用 marker，图例显示「无图例」

**原因**：`geometryType=polygon` + `symbol.type=esriSMS` 时，Legend 算不出 legendElements。

**解法**：加 `backgroundFillSymbol`：

```js
renderer.backgroundFillSymbol = {
  type: "simple-fill",
  color: [200, 200, 220, 60],
  outline: { color: [140, 140, 160, 120], width: 0.5 }
};
```

加了之后地图和图例都正常。

### 坑 3：改完 renderer，图例不刷新

**原因**：Legend 监听 `layer.renderer` 的**引用变化**，就地深改不触发。

**解法**：

```js
const r = renderer.clone();     // 先复制成新实例
r.xxx = ...;                    // 在副本上改
layer.renderer = r;             // 赋新引用
```

⚠ `clone()` 对某些改动仍不生效时的兜底是 `destroy()` + `new Legend({view})`，但重建后可能出现「无图例」（若渲染器本身有问题），慎用。

---

## §6 面图层的「填充 + 质心圆点大小」✓

面不能用 `esriSFS` 承载 size 变量（会被静默丢弃）。正确做法：

```js
// 1) 每个分类的符号换成 marker（保留原配色）
renderer.uniqueValueInfos.forEach((info) => {
  const c = info.symbol.color || [130, 130, 130, 255];
  info.symbol = { type: "simple-marker", style: "circle", color: c, size: 8, outline: { color: c, width: 1 } };
});

// 2) 多边形背景交给 backgroundFillSymbol
renderer.backgroundFillSymbol = {
  type: "simple-fill", color: [200, 200, 220, 60], outline: { color: [140, 140, 160, 120], width: 0.5 }
};

// 3) 挂 size 变量
renderer.visualVariables = [{ type: "size", field: "pop2020", minSize: 4, maxSize: 30 }];
```

---

## §7 图例文本与数值格式 ✓

> 轻量交付页没有面板，改不了：生成时加 `--legend-unit wan`（或 `yi`）即可，脚本会把图例各档换成
> 「7,336 万 / 2.19 亿」。下面是在工作台里手动改的写法。

### 连续色带：改每档文本 + 标题

```js
const r = layer.renderer.clone();
const vv = r.visualVariables[0].clone();

// 每档文本（连首尾的 ">" "<" 也能覆盖）
vv.stops = vv.stops.map((s, i) => {
  const c = s.clone ? s.clone() : Object.assign({}, s);
  const wan = Math.round(s.value / 10000);
  c.label = (i === 0 ? "< " : i === vv.stops.length - 1 ? "> " : "") + wan.toLocaleString() + " 万人";
  return c;
});

// 分组标题
vv.legendOptions = Object.assign({}, vv.legendOptions || {}, { title: "常住人口（万人）" });

r.visualVariables = [vv];
layer.renderer = r;
```

**实测**：图例从 `pop2020 > 73,362,191 41,464,080 < 9,565,969` 变成 `常住人口（万人） > 7,336 万人 5,741 万人 … < 957 万人` ✓

**常用格式化**：

| 需求 | 写法 |
|---|---|
| 加单位 | `+ " 人"` / `+ " 万元"` / `+ " km²"` |
| 缩写“万” | `Math.round(v / 10000).toLocaleString() + " 万"` |
| 缩写“亿” | `(v / 1e8).toFixed(1) + " 亿"` |
| 去千分位 | `Math.round(v).toString()` |
| 百分比 | `(v * 100).toFixed(1) + "%"` |

### 唯一值：改分类文本

```js
renderer.uniqueValueInfos.forEach((info) => {
  info.label = "自定义文本";     // ✓ 直接改
});
```

### 关系图：分组标题

```js
renderer.valueExpressionTitle = "pop2020 × pop2010";
```

### 说明

- **没有统一的 formatter 入口** —— 所有文本定制都靠预生成字符串（技术支持确认）
- `legendElements` 的深度自定义（彻底替换图例 DOM）**未找到公开 API**，不要尝试

---

## §8 天地图 / 审图规范的配色要求

**未找到权威条款**（技术支持回复：资料库未检索到专题图配色的具体规定）。

目前策略：用 GeoScene 内置色带，优先选 `colorblind-friendly` 标签的色带，避免大红大绿。

如果用户提出“要符合天地图规范”，**如实告知没有查到配色条款**，不要编造。

---

## §9 标注（图上的文字）✓

用户说“图上要显示地名 / 名称 / 数值”时用。

### 最小配置

```js
layer.labelsVisible = true;
layer.labelingInfo = [{
  labelExpressionInfo: { expression: "$feature.name" },   // Arcade 表达式
  labelPlacement: "always-horizontal",                    // 面的常用值
  symbol: {
    type: "text",
    color: [40, 50, 65, 255],
    font: { size: 10, family: "Microsoft YaHei", weight: "normal" },
    haloColor: [255, 255, 255, 255],                      // 白色光晕，压在深色面上也清楚
    haloSize: 1.2
  }
}];
```

**实测**：34 个省级面全部显示中文地名 + 白晕，位置在各面中心 ✓

配置后 SDK 会把 `labelPlacement` 转成枚举（`esriServerPolygonPlacementAlwaysHorizontal`），`symbol.type` 变 `esriTS` —— 这是正常的。

### 参数表

| 参数 | 说明 |
|---|---|
| `labelExpressionInfo.expression` | Arcade：`"$feature.name"`、`"$feature.name + '（' + $feature.pop + '人）'"` |
| `labelPlacement` | 面：`always-horizontal`（水平）；点：`above-center` / `center-center` 等 |
| `where` | 只标注符合条件的要素，如 `"pop2020 > 50000000"` |
| `minScale` / `maxScale` | 比例尺范围（0 = 不限）；**缩小时自动隐藏小要素标注靠这个** |
| `deconflictionStrategy` | 避让策略（`none` 关闭，密集时可减少叠字） |
| `symbol` | TextSymbol：`color` / `font{size,family,weight}` / `haloColor` / `haloSize` |

### 常见需求对应

| 用户说 | 怎么做 |
|---|---|
| “只标大城市” | 加 `where: "pop2020 > 50000000"`（**没有 Top N 参数**，只能按属性过滤） |
| “字大一点” | `symbol.font.size` 调大（面 10~12，点 9~11） |
| “白字看不清” | 加深色 halo：`haloColor: [0,0,0,255]`，或直接把 `color` 改白 |
| “缩小后太乱” | 设 `maxScale: 5000000`（超过这个比例尺就不标） |
| “不要标注” | `layer.labelsVisible = false` |

### 注意

- **`labelingInfo` 是数组**，可以配多个 LabelClass（如“大城市名 + 小城市名”两套，用 `minScale` 区分）
- 中文标注必须设 `haloColor`，否则压在色块上看不清
- 标注是画在 canvas 上的，所以 `takeScreenshot` 出图**包含**标注；但如果走服务端打印（ExportWebMap），要另配 `exportOptions`
