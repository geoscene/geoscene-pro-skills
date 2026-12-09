# 在预览面板里打开生成的页面

生成的 HTML 走 GeoScene JS API，**不能直接 `present_files` 丢给面板**——会白屏。这里说清为什么、以及怎么交付。

## 为什么直接打开会白屏

面板把 HTML 交给 `127.0.0.1:2906/static-html/<hash>/<file>` 托管，并在响应头注入严格 CSP：

```
default-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:;
script-src  'self' 'unsafe-inline' 'unsafe-eval' blob: data: https: …;
connect-src 'self' http://127.0.0.1:* https://*.map.qq.com https://mapapi.qq.com …;
img-src     'self' data: blob: https: …
```

两处致命：`style-src` 未声明 → 回落 `default-src`（不含 `https:`）→ `js.geoscene.cn` 的 main.css 被拦；
`connect-src` 白名单里没有 geoscene / 天地图域名 → 控件语言包、门户底图条目（`sharing/rest/content/items/…`）与瓦片全部 `Refused to connect`。

**同一份文件用 `file://` 打开完全正常**——是托管方式的 CSP，不是页面 bug。别去改页面代码绕它。

## 解法：`serve.mjs` 另起一个不下发 CSP 的服务

`node scripts/serve.mjs ./地图.html`（端口可不指定，默认 8777，被占自动往后找）→ 在 `127.0.0.1` 上起静态服务（不设 CSP），
抓打印出来的「打开：」行（含实际端口）交给 `present_files`，面板直接加载该 URL，不经过 2906。
多份备选页面可一次传入（须同目录）：`node scripts/serve.mjs 地图1.html 地图2.html`——每个入口各打印一行「打开：」，
全部同时在线，不用为切换备选重启服务。

**这也是默认交付方式。** 不要为绕 CSP 换 Leaflet 之类的库——渲染引擎会偏离 GeoScene，
智能制图模板、图例、PDF 导出全部丢失。

## 脚本已经做掉的，不用照做

| 事项 | 脚本行为 |
|---|---|
| 端口被占用 | 自动往后找空闲端口，启动后打印**真正可用**的 URL（以打印行为准，别猜端口） |
| 放行范围 | 默认白名单：入口文件（可多个）+ `vendor/`、`assets/`，同目录其他文件一律 403；`--all` 才整目录 |
| 缓存 | 全部响应 `Cache-Control: no-store`——覆盖重建后重新打开必是磁盘最新版 |
| CSP | 一律不下发，面板从 localhost 加载即可 |

所以不必再手写静态服务、也不必自己拼 URL。用错最坏结果是 403 或 404，不会把整个工作区敞开。

## 命令之外的注意事项

- 服务是**会话级常驻进程**：工具侧要 `run_in_background: true`，前台跑会一直阻塞；退出即失效。
  长期使用建议告诉用户「用 Chrome 直接打开本地文件」。
- 用户就在本机时，可以不起服务，`file://` 打开同样正常。
- `--all` 只为放行同目录的额外资源（如自建 `data/`），**别对着工作区根目录用**。

## 面板环境的限制

- **不要用 `window.open` / `alert` / `confirm`**——会被拦
- **下载可能被拦**：PDF/PNG 导出失败时，让用户用 Chrome 打开该文件
- **完整工作台的「导入」按钮可能点不动**——轻量页面已预置数据，不受影响

交付话术：

> “已生成并通过本地服务打开。要把 PDF 导出到磁盘，建议用 Chrome 打开本地文件（路径见上）。”

## 页面本身的约束（改模板时必须守住）

这些是 `assets/studio.html` 里的代码约束，脚本管不了，改样式前先读：

- **地图容器必须恒 ≥ 545px** —— view 宽度一旦 ≤544，JS API 挂上 `geoscene-view-width-xsmall`，底图整块被压暗
  （实测同视野 545px 平均亮度 223、544px 只剩 117，与瓦片层级/缩放级别无关）。
  右栏在窄屏改浮层就是为了把宽度还给地图。验收看「地图区暗像素占比 < 5%」。
- **窄宽度不能隐藏左栏和品牌区** —— IDE 侧边面板常见 780~1120px。断点按地图宽度反算：
  >1150px → `368 / 1fr / 20vw`；1100~1150px → `288 / 1fr / 248`（品牌区换短标题）；
  920~1100px → 右栏 `position:fixed` 浮层；≤920px → 左栏转抽屉，`☰` 切 `.drawer-open`。
  不要再用 `display:none` / `width:0` 去「适配窄屏」。
- **品牌区（logo + 标题）任何情况都不折叠** —— 包括轻量模式与「无数据」初始化态。
- **轻量页首帧由 CSS 定** —— `<body>` 开头的内联脚本给 `<html>` 加 `.light-mode`，首帧就生效；
  不要走「数据到了再收侧栏」那条路（会闪一下三栏全开）。
- **样式面板的隐藏要 `!important` + 早退** —— `.app.style-open .style-panel{display:flex}`
  优先级高于 UA 的 `[hidden]`；另外 `renderStylePanel()` 在轻量页要直接 return，否则空的 20vw 第三列会吃掉地图宽度。
- **加载态是中间一个小药丸，不是全屏遮罩** —— `#bootTip` + `html.booting`，`pointer-events:none` 不挡操作，
  数据就绪后 `__bootDone()` 淡出（340ms），20s 兜底。全屏遮罩会盖住已渲染的底图。
- **SDK 模块分两批 `require`** —— 核心 13 个（视图/图层/图例/比例尺/投影）先建视图并拉瓦片，
  smartMapping 10 个并行下载，套样式前 `await waitSM()`。合成一批会让底图白等 1s。
  新增渲染器模块加到 `SM_MODS`；`initMap` 里写 `if (smMods) SM = smMods`，别用 `||` 把第二批冲掉。
- **预置加载不要写死毫秒数** —— 用 `waitLayerReady(layer, 3000)` 等 `layer.when()`，别 `sleep(1200)`。
- **PDF 导出不受窄窗口影响** —— `captureFrame` 会临时把 `#viewDiv` 撑到纸张像素尺寸再截图还原。
