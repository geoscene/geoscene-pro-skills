# JS API 参考与示例索引

`quick-edit.md` 覆盖不到的，按这里找页面。**优先看示例（sample-code），比 API 文档直观**。

## 什么时候查哪个

| 你要做 | 查这里 |
|---|---|
| 改渲染器属性（符号、视觉变量、分类） | Renderer 系列 API |
| 换配色 / 色带 | colorRamps + color renderer |
| 改图例文本 | UniqueValueRenderer（valueExpressionTitle / label） |
| 加标注（地图上显示文字） | LabelClass —— **已实现在 quick-edit §9** |
| 出 PDF / 图片 | print 或 view.takeScreenshot |
| 坐标系统转换 | projection |
| 大要素量优化 | FeatureLayer 的 capabilities / 客户端 vs 服务端 |

## 渲染器

| 用途 | 链接 |
|---|---|
| UniqueValueRenderer（唯一值） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-renderers-UniqueValueRenderer.html |
| ClassBreaksRenderer（分级） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-renderers-ClassBreaksRenderer.html |
| SimpleRenderer | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-renderers-SimpleRenderer.html |
| **SizeVariable**（大小变量） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-renderers-visualVariables-SizeVariable.html |
| Renderer 基类（authoringInfo / legendOptions） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-renderers-Renderer.html |

## Smart Mapping

| 用途 | 链接 |
|---|---|
| **color 渲染器创建器**（createContinuousRenderer 的 theme / colorScheme 参数） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-renderers-color.html |
| **colorRamps**（521 个内置色带，byTag 筛选） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-symbology-support-colorRamps.html |
| **symbology/color**（getSchemes / getSchemeByName） | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-symbology-color.html |
| size 渲染器创建器 | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-renderers-size.html |
| type 渲染器创建器 | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-renderers-type.html |
| relationship 渲染器 | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-smartMapping-renderers-relationship.html |

## 图例

| 用途 | 链接 |
|---|---|
| Legend 组件 | https://doc.geoscene.cn/javascript/4.33/api-reference/geoscene-widgets-Legend.html |

## 示例（最有价值，先看这些）

| 主题 | 链接 |
|---|---|
| **更新图例文本**（关系图 + uniqueValueInfos.label） | https://doc.geoscene.cn/javascript/4.33/sample-code/legend-update/ |
| **连续颜色可视化**（theme: above-and-below 的用法） | https://doc.geoscene.cn/javascript/4.33/sample-code/visualization-sm-color/ |
| **数据驱动的连续颜色**（visualVariables stops + label） | https://doc.geoscene.cn/javascript/4.33/sample-code/visualization-vv-color/ |
| **size 视觉变量主题** | https://doc.geoscene.cn/javascript/4.33/sample-code/visualization-sm-size-themes/ |
| 数据驱动拉伸 | https://doc.geoscene.cn/javascript/4.33/sample-code/visualization-vv-extrusion/ |

## 当前 skill 未覆盖、需要现查的

| 需求 | 说明 |
|---|---|
| **标注 / 注记** | 已实现在 `quick-edit.md §9`（labelsVisible + labelingInfo + TextSymbol + halo） |
| 导出 PDF 的精细控制 | 现在用 jsPDF 前端合成（图廓、图例、比例尺都是自己画的），不是 SDK 的 PrintTask |
| 坐标系转换（CGCS2000 等） | 页面用 `projection` 模块做 3857 ↔ 4490，其他坐标系需查 projection 文档 |
| 大要素量（10 万+）性能 | 客户端 FeatureLayer 可能卡，考虑服务端或聚合 |

## 查文档的方法

1. **先看 sample-code**（示例地址规律：`https://doc.geoscene.cn/javascript/4.33/sample-code/<示例名>/`，把 `<示例名>` 换成上表里的短横线名字）
2. 再看 API 参考（`api-reference/geoscene-<模块>-<类>.html`）
3. 找不到就搜：`site:doc.geoscene.cn <关键词>`

**注意**：文档站是 GeoScene（易智瑞）的，API 与 ArcGIS Maps SDK for JavaScript 4.33 基本一致，但模块前缀是 `geoscene/` 而不是 `esri/`。搜 ArcGIS 的示例时要把 `esri` 换成 `geoscene`。
