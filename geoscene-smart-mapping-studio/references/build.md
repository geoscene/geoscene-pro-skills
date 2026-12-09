# 生成与微调全解（build.mjs）

第 3 步的完整细节：命令示例、构建期拒绝表、微调参数表。SKILL.md 工作流程③路由到这里。

## 命令示例

```bash
# 轻量页面（默认，绝大多数情况用这条——不写 --light，也不写 --studio）
node scripts/build.mjs --data 用户文件.zip --name "图层名" --fields pop2020 --style color --out ./地图.html

# 数值是人口/产值这类七八位数：加 --legend-unit 把图例换成「万 / 亿」（73,362,191 → 7,336 万）
node scripts/build.mjs --data 用户文件.zip --name "图层名" --fields pop2020 --style color --legend-unit wan --out ./地图.html

# 完整工作台（仅当用户明确要自己切换渲染器/调参数时）
node scripts/build.mjs --data 用户文件.zip --name "图层名" --fields pop2020,pop2010 --style colorsize --studio --out ./工作台.html

# 微调：一条命令把效果定死，用户打开就是改后的样子
node scripts/build.mjs --data 用户文件.zip --name "图层名" --fields pop2020 --style color \
  --ramp yellow-red --symbol-size 6-20 --opacity 0.85 --label NAME --basemap imagery --out ./地图.html
```

`--legend-unit` 只在生成时定（轻量页没有面板可改），单位由你按字段判断，脚本不猜。

## 交付文件命名（多方案批量出 HTML 时）

一次生成多份不同样式的页面时，文件名用 `数据名-样式名.html`，**样式名取 `assets/studio.html` 里 STYLE_META 的 `title`**（位置 / 计数和数量(颜色) / 计数和数量(大小) / 颜色和大小 / 比较 A 与 B / 主要类别 / 主要类别和大小 / 图表 / 图表和大小 / 关系 / 关系和大小 / 类型(唯一值符号) / 类型和大小 / 点密度 / 热点图）。允许按几何把「大小」适配成线数据的「线宽」，但不要自造「地图」「高径比」这类泛称——曾因此命名不一致被打回。

## 构建期直接拒绝的输入（exit 1，不写文件）

遇到这些不要去绕（塞假字段、换扩展名都行不通），按提示修数据或改参数：

| 情况 | 报错关键词 | 处理 |
|---|---|---|
| 0 字节文件 | `空的（0 字节）` | 换真实数据 |
| CSV 只有表头 / 缺经纬度列 | `只有表头` / `没有经纬度列` | 补数据行 / 补经纬度列 |
| GeoJSON `features` 为空 | `没有要素` | 回头处理数据 |
| KML 没有 `<Placemark>` | `没有任何 <Placemark>` | 换含要素的文件 |
| `--fields` / `--label` 字段不存在 | `指定的字段不存在：X` + `可用字段：…` | 抄 `inspect` 输出的字段名（区分大小写） |
| Excel（`.xlsx/.xls/.xlsm`） | `Excel 文件不能直接上图` | 先另存 CSV（UTF-8） |
| 样式与几何不匹配（线/面配 `heatmap`、线配 `pieChart`、点配 `density`） | `样式与几何不匹配` | 换该几何能用的样式（报错里列全） |

`.zip`（shapefile）与 KML/KMZ 的字段名构建期**不校验**（浏览器端才知道），会打印「构建期未校验 --fields」——
字段名必须从 `inspect.mjs` 或页面字段面板核对。`--coerce` 写错不拦，只警告。

## 体量与导出的边界（如实告知用户，不要硬扛）

| 情况 | 口径 |
|---|---|
| 投影坐标（米制 6~8 位） | 有 `.prj` 页面自动转；无 `.prj` 构建即报 error——告知先转 WGS84/CGCS2000，**不要在页面里修**（详见 `crs.md`） |
| 北京54 / 西安80 高精度转换 | 纯前端做不了（需格网文件），如实说明（详见 `crs.md`） |
| 要素太多 | 实测 2 万点约 0.7 s、7.7 万线约 8 s，再往上会卡，没做聚合——建议先抽稀/裁剪 |
| 10 万点级的内存 | 客户端数据统一走 `GeoJSONLayer(blob)`：实测 10.6 万点常驻约 0.2 KB/要素，页面堆内存约 20 MB 增量；旧的 `FeatureLayer({source})` 是 7 KB/要素（同上数据约 800 MB）。两者同一屏幕内要素数，交互（点选/弹窗）一致 |
| 内嵌数据过大（zip 数十 MB） | 页面 +33% 变慢；走 `?zip=` 外部入口（工作台 + `serve.mjs`）或先抽稀/裁剪 |
| PDF 导出 | 当前是截图合成（位图），放大有锯齿；矢量 PDF 没有 |
| 两套标注 / 按比例尺分级标注 | 页面暂无 UI，走 `quick-edit.md §9`；单字段标注用 `--label` 直接重建 |

## 微调参数（一等公民，优先用这些）

用户说「换色带 / 点大一点 / 线细 / 半透明 / 标地名 / 换底图」时**直接加参数重建**，不要手写
`--after-style` 片段（容易漏改 `classBreakInfos` / `uniqueValueInfos`，做出「只变一半」的图）。

| 参数 | 取值 | 说明 |
|---|---|---|
| `--ramp` | `yellow-red` \| `"#FFEE82,#FFB028,#EB501E,#A81212"` | 命名色带：`yellow-red`/`red-yellow`/`blue-red`/`green-red`/`gray-red`，或 2+ 个 `#RRGGBB`。构建期离线，**不走官方 schemes**（浏览器才能调）；给了就按给的用，不给则由页面按官方 `symbology/color.getSchemes()` 选 |
| `--symbol-color` | `#D32F2F` | 符号主色，**仅单色样式有效**（要单色配 `--style simple`/`size`） |
| `--symbol-size` | `7` \| `6-20` | 单值＝固定；范围＝大小变量上下限（整个重建，不留空图例） |
| `--line-width` | `2` | 线宽（线改 `symbol.width`，面改描边宽） |
| `--opacity` | `0.8`（或 `80`） | 同时作用于符号与色带 stops |
| `--label` | 字段名 | 配 `--label-size`（默认 10）/`--label-color`/`--label-where`（如 `"pop > 1000000"`） |
| `--basemap` | `vector`/`imagery`/`terrain`，可加 `4490`；认短名 `vec`/`img`/`ter` 与中文 | 预置底图，切换赶在撤加载遮罩之前，不会先出默认底图 |
| `--heat-max` | `50` | **仅热点图**：密度上限 `maxDensity`。**通常不用传**——页面先用估算值保证首帧不出空图层，图层就绪后自动按 SDK 统计重算（实测 10.6 万点+权重字段 → 45.4）。只有觉得自动结果不对时才传：值越小越快饱和成纯色，越大越淡。背景：启动阶段统计未就绪时 createRenderer 返回 `maxDensity=null`，没有它首帧整层不画（图例正常） |
| `--heat-switch` | 自动 | **仅热点图**：放大到该比例尺（分母）以内自动换回原始点符号，缩回去又是热力——即官方「热力图的缩放」做法（`reactiveUtils.watch(view.scale)`）。不传按数据自动估：平均点间距在屏幕上约 14px 时切换（treePoint 10.6 万点算出来约 1:7000）。热力不锁 `referenceScale`：密度随缩放实时变化，放大时自然变淡（官方 heatmap-scale 示例口径） |

参数由 `scripts/tweak-runtime.js` 在**样式落地之后**统一执行（按单符号/分级/唯一值三种结构分别改到实际
生效的符号位）；`--after-style` 片段在参数之后执行，需要覆盖参数效果时用片段收尾。

## 改样式还查哪里

参数覆盖不到的改动（改图例位置、分级区间数值、特殊符号结构）→ `references/quick-edit.md`
（实测代码与三个坑）；再不够 → `references/api-links.md`。改完用 quick-edit.md 末尾的 toJSON 验证。
