---
name: gis-map-export
description: GIS地图导出工具，基于GeoScene PrintingTools GP服务。支持六种数据源：(1) 用户提供Web Map
  URL，自动下载并出图；(2) 用户上传CSV数据（含XY坐标），自动解析并出图；(3) 用户上传SHP数据，自动解析并出图；(4)
  用户上传KML/KMZ数据，自动解析并出图；(5) 用户上传GeoJSON数据，自动解析并出图；(6)
  用户上传GeoPackage(GPKG)数据，自动解析并出图。**默认带高德矢量底图**，可通过 --preset-basemap
  参数切换。输出格式支持JPG/PNG/PDF/SVG/TIFF，可配置布局模板（A4/A3/MAP_ONLY等）、标题、图例、指北针等元素。
language: zh-CN
agent_created: true
disable-model-invocation: true
---

# GIS 地图出图（Geo Scene PrintingTools）

## 概述

通过 Geo Scene Online PrintingTools GP 服务，将 Web Map JSON 规范导出为栅格图片（JPG/PNG/PDF）。

**支持六种数据源：**
1. **Web Map URL** — 从 GeoScene Online 分享的地图 URL 获取配置
2. **CSV 数据** — 上传包含 X/Y 坐标的 CSV 文件，自动解析并渲染
3. **SHP 数据** — 上传 Shapefile（.shp/.dbf/.shx），自动解析并渲染
4. **KML/KMZ 数据** — 上传 KML 或 KMZ 文件（支持 Point/LineString/Polygon/MultiGeometry），自动解析并渲染
5. **GeoJSON 数据** — 上传 GeoJSON 文件（支持 Point/LineString/Polygon/MultiPolygon），自动解析并渲染
6. **GeoPackage 数据** — 上传 GPKG 文件（.gpkg），自动解析并渲染，支持唯一值渲染和几何简化

---

## ⚠️ 执行流程（严格按顺序）

**重要：根据数据源类型选择对应流程，不要自行创建新脚本！**

---

## 场景 A：用户提供 Web Map URL（原有功能）

### 第一步：从 URL 提取参数

```
给定 URL: https://www.geosceneonline.cn/geoscene/webapps/item?id=8ba4ba6297f24428837b563ac26a6bc1

提取规则：
- 域名 = www.geosceneonline.cn
- wa（Web Adaptor路径）= geoscene
- itemId = 8ba4ba6297f24428837b563ac26a6bc1
```

### 第二步：下载 Web Map JSON

```bash
# URL 构造规则
https://{域名}/{wa}/sharing/rest/content/items/{itemId}/data?f=pjson

# 实际示例
curl "https://www.geosceneonline.cn/geoscene/sharing/rest/content/items/8ba4ba6297f24428837b563ac26a6bc1/data?f=pjson" > webmap.json
```

**保存为文件：** `webmap.json`

### 第三步：补全必需参数（使用脚本）

⚠️ **原始 `data?f=pjson` 返回的数据通常缺少打印服务必需参数，必须补全！**

```bash
python scripts/prepare_webmap.py webmap.json --title "地图标题" --layout "A4 Landscape" --dpi 96
```

**输出文件：** `webmap_prepared.json`

### 第四步：导出地图

```bash
python scripts/export_webmap.py webmap_prepared.json --format JPG --layout "A4 Landscape" -o output.jpg
```

---

## 场景 B：用户上传 CSV 数据（新功能）

### 适用场景
- 用户有包含地理坐标的 CSV 文件（如 POI 点、采样点等）
- CSV 包含 X/Y 坐标列（支持自动识别：x/lon/longitude/经度 和 y/lat/latitude/纬度）
- 需要根据某字段进行分级渲染或简单渲染

### 第一步：接收 CSV 文件

**要求用户提供：**
- CSV 文件路径
- 坐标字段名（可选，默认自动识别）
- 地图标题（可选）
- 分级渲染字段（可选）

### 第二步：使用 csv_to_webmap.py 生成 Web Map JSON

```bash
# 基本用法（自动检测坐标字段）
python scripts/csv_to_webmap.py data.csv -o webmap.json -t "我的地图"

# 指定坐标字段
python scripts/csv_to_webmap.py data.csv -o webmap.json -x lon -y lat -t "城市分布图"

# 使用分级渲染（按某字段）
python scripts/csv_to_webmap.py data.csv -o webmap.json --class-field price --class-breaks 5 -t "价格分布图"

# 完整参数
python scripts/csv_to_webmap.py data.csv \
  -o webmap.json \
  -t "地图标题" \
  -a "作者名" \
  -c "版权信息" \
  -d "2026/6/10" \
  --dpi 150 \
  --class-field price \
  --class-breaks 5
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `input` | ✅ | 输入 CSV 文件路径 | `data.csv` |
| `-o/--output` | ❌ | 输出 JSON 文件路径（默认 webmap.json） | `output.json` |
| `-t/--title` | ❌ | 地图标题 | `"我的地图"` |
| `-a/--author` | ❌ | 作者信息 | `"张三"` |
| `-c/--copyright` | ❌ | 版权信息 | `"版权所有"` |
| `-d/--date` | ❌ | 日期（自定义文本元素） | `"2026/6/10"` |
| `--dpi` | ❌ | 输出 DPI（默认 150） | `300` |
| `--x-field` | ❌ | X 坐标字段名（默认自动检测） | `lon` |
| `--y-field` | ❌ | Y 坐标字段名（默认自动检测） | `lat` |
| `--wkid` | ❌ | 空间参考 WKID（默认 4326） | `3857` |
| `--class-field` | ❌ | 分级渲染字段名 | `price` |
| `--class-breaks` | ❌ | 分级数量（默认 5） | `5` |
| `--layout` | ❌ | 布局模板（默认 A4 Landscape） | `"A3 Portrait"` |
| `--no-basemap` | ❌ | 不添加底图（默认带高德底图） | `--no-basemap` |

**输出文件：** `webmap.json`

### 第三步：导出地图

```bash
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o output.jpg
```

---

## 场景 C：用户上传 SHP 数据（新功能）

### 适用场景
- 用户有 Shapefile 数据（.shp/.dbf/.shx 需在同一目录）
- 需要渲染面数据（如行政区划）、线数据（如道路）或点数据
- 需要根据某字段进行唯一值渲染或简单渲染

### 第一步：接收 SHP 文件

**要求用户提供：**
- SHP 文件路径（不需要扩展名，程序会自动查找同名 .dbf/.shx）
- 地图标题（可选）
- 唯一值渲染字段（可选，适用于分类显示）

⚠️ **注意：** Shapefile 实际上是一组文件（.shp、.dbf、.shx、.prj 等），确保这些文件在同一目录。

### 第二步：使用 shp_to_webmap.py 生成 Web Map JSON

```bash
# 基本用法
python scripts/shp_to_webmap.py beijing.shp -o webmap.json -t "北京数据"

# 使用唯一值渲染（按某字段分类）
python scripts/shp_to_webmap.py beijing.shp -o webmap.json --unique-field NAME -t "北京行政区划"

# 完整参数
python scripts/shp_to_webmap.py data.shp \
  -o webmap.json \
  -t "地图标题" \
  -a "作者名" \
  -c "版权信息" \
  -d "2026/6/10" \
  --dpi 150 \
  --unique-field NAME \
  --layout "A3 Landscape"
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `input` | ✅ | 输入 SHP 文件路径（不需要扩展名） | `beijing` 或 `beijing.shp` |
| `-o/--output` | ❌ | 输出 JSON 文件路径（默认 webmap.json） | `output.json` |
| `-t/--title` | ❌ | 地图标题 | `"北京数据"` |
| `-a/--author` | ❌ | 作者信息 | `"张三"` |
| `-c/--copyright` | ❌ | 版权信息 | `"版权所有"` |
| `-d/--date` | ❌ | 日期（自定义文本元素） | `"2026/6/10"` |
| `--dpi` | ❌ | 输出 DPI（默认 150） | `300` |
| `--unique-field` | ❌ | 唯一值渲染字段名（分类显示） | `NAME` |
| `--layout` | ❌ | 布局模板（默认 A4 Landscape） | `"A3 Portrait"` |
| `--encoding` | ❌ | DBF 文件编码（如 gb18030、gbk、utf-8），默认自动检测 | `gb18030` |
| `--no-basemap` | ❌ | 不添加底图（默认带高德底图） | `--no-basemap` |

**输出文件：** `webmap.json`

**依赖安装：**
```bash
pip install pyshp
```

### 第三步：导出地图

```bash
python scripts/export_webmap.py webmap.json --format PNG --layout "MAP_ONLY" -o output.png
```

---

## 场景 D：用户提供现有 JSON 文件

直接使用该文件，跳到导出步骤。

---

## 场景 E：用户上传 KML/KMZ 数据（新功能）

### 适用场景
- 用户有 KML 或 KMZ 文件（如 Google Earth 导出的数据、OpenStreetMap 导出数据等）
- KML 支持 Point、LineString、Polygon、MultiGeometry 等几何类型
- KMZ 会自动解压并读取其中的 KML 文件
- 支持从 KML 描述表格中提取属性信息

### 第一步：接收 KML/KMZ 文件

**要求用户提供：**
- KML/KMZ 文件路径
- 地图标题（可选）
- 底图类型（可选，默认高德矢量底图）

### 第二步：使用 kml_to_webmap.py 生成 Web Map JSON

```bash
# 基本用法（KML 文件，默认高德矢量底图）
python scripts/kml_to_webmap.py data.kml -o webmap.json -t "KML 数据地图"

# KMZ 文件（自动解压）
python scripts/kml_to_webmap.py data.kmz -o webmap.json -t "KMZ 数据地图"

# 使用暗色底图
python scripts/kml_to_webmap.py data.kml -o webmap.json -t "暗色地图" --preset-basemap amap_dark

# 不使用底图
python scripts/kml_to_webmap.py data.kml -o webmap.json -t "无底图" --preset-basemap none

# 完整参数
python scripts/kml_to_webmap.py data.kml \
  -o webmap.json \
  -t "地图标题" \
  -a "作者名" \
  -c "版权信息" \
  -d "2026/6/10" \
  --dpi 300 \
  --preset-basemap amap_vector
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `input` | ✅ | 输入 KML 或 KMZ 文件路径 | `data.kml`, `data.kmz` |
| `-o/--output` | ❌ | 输出 JSON 文件路径（默认 webmap.json） | `output.json` |
| `-t/--title` | ❌ | 地图标题 | `"KML 数据地图"` |
| `-a/--author` | ❌ | 作者信息 | `"张三"` |
| `-c/--copyright` | ❌ | 版权信息 | `"版权所有"` |
| `-d/--date` | ❌ | 日期 | `"2026/6/10"` |
| `--dpi` | ❌ | 输出 DPI（默认 300） | `150`, `300` |
| `--preset-basemap` | ❌ | 预置底图（amap_vector/amap_dark/none，默认 amap_vector） | `amap_dark` |

**输出文件：** `webmap.json`

### 第三步：导出地图

```bash
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o output.jpg
```

---

## 场景 F：用户上传 GeoJSON 数据（新功能）

### 适用场景
- 用户有 GeoJSON 文件（如 Web GIS 导出数据、在线地图服务数据等）
- 支持 Point、MultiPoint、LineString、MultiLineString、Polygon、MultiPolygon 等几何类型
- 自动读取属性字段，保留完整要素信息

### 第一步：接收 GeoJSON 文件

**要求用户提供：**
- GeoJSON 文件路径
- 地图标题（可选）
- 底图类型（可选，默认高德矢量底图）

### 第二步：使用 geojson_to_webmap.py 生成 Web Map JSON

```bash
# 基本用法（自动检测几何类型）
python scripts/geojson_to_webmap.py data.geojson -o webmap.json -t "GeoJSON 数据地图"

# 使用暗色底图
python scripts/geojson_to_webmap.py data.geojson -o webmap.json -t "暗色地图" --preset-basemap amap_dark

# 不使用底图
python scripts/geojson_to_webmap.py data.geojson -o webmap.json -t "无底图" --preset-basemap none

# 强制指定几何类型
python scripts/geojson_to_webmap.py data.geojson -o webmap.json -t "地图" --geom-type Polygon

# 完整参数
python scripts/geojson_to_webmap.py data.geojson \
  -o webmap.json \
  -t "地图标题" \
  -a "作者名" \
  -c "版权信息" \
  -d "2026/6/10" \
  --dpi 300 \
  --preset-basemap amap_vector
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `input` | ✅ | 输入 GeoJSON 文件路径 | `data.geojson` |
| `-o/--output` | ❌ | 输出 JSON 文件路径（默认 webmap.json） | `output.json` |
| `-t/--title` | ❌ | 地图标题 | `"GeoJSON 数据地图"` |
| `-a/--author` | ❌ | 作者信息 | `"张三"` |
| `-c/--copyright` | ❌ | 版权信息 | `"版权所有"` |
| `-d/--date` | ❌ | 日期 | `"2026/6/10"` |
| `--dpi` | ❌ | 输出 DPI（默认 300） | `150`, `300` |
| `--preset-basemap` | ❌ | 预置底图（amap_vector/amap_dark/none，默认 amap_vector） | `amap_dark` |
| `--geom-type` | ❌ | 强制指定几何类型（自动检测） | `Polygon`, `LineString` |

**输出文件：** `webmap.json`

**依赖安装：**
```bash
# 无需额外依赖，使用 Python 标准库
```

### 第三步：导出地图

```bash
python scripts/export_webmap.py webmap.json --format PNG --layout "A4 Landscape" -o output.png
```

---

## 场景 G：用户上传 GeoPackage 数据（新功能）

### 适用场景
- 用户有 GeoPackage 文件（.gpkg，如 QGIS 导出数据、移动 GIS 数据采集等）
- 支持 Point、LineString、Polygon、MultiPolygon 等几何类型
- 支持唯一值渲染（按字段分类显示）
- 支持几何简化（适用于大数据量场景）
- 支持 OSM 全球底图（适用于中国以外区域）

### 第一步：接收 GeoPackage 文件

**要求用户提供：**
- GPKG 文件路径
- 地图标题（可选）
- 唯一值渲染字段（可选，适用于分类显示）
- 图层名称（可选，默认读取第一个图层）

### 第二步：使用 gpkg_to_webmap.py 生成 Web Map JSON

```bash
# 基本用法（默认高德矢量底图）
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json -t "GeoPackage 数据地图"

# 使用唯一值渲染（按某字段分类）
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --unique-field NAME -t "行政区划图"

# 指定图层名
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --layer beijing -t "北京数据"

# 使用 OSM 全球底图（适用于中国以外区域）
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap osm -t "Global Map"

# 使用暗色底图
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap amap_dark -t "暗色地图"

# 不使用底图
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap none -t "无底图"

# 几何简化（适用于大数据量，减少文件大小）
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --simplify 0.01 -t "简化地图"

# 使用自定义底图 JSON 文件
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --basemap-file my_basemap.json -t "自定义底图"

# 完整参数
python scripts/gpkg_to_webmap.py data.gpkg \
  -o webmap.json \
  -t "地图标题" \
  -a "作者名" \
  -c "版权信息" \
  -d "2026/6/10" \
  --dpi 300 \
  --layer beijing \
  --unique-field NAME \
  --simplify 0.01 \
  --preset-basemap amap_vector
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `input` | ✅ | 输入 GeoPackage 文件路径 | `data.gpkg` |
| `-o/--output` | ❌ | 输出 JSON 文件路径（默认 webmap.json） | `output.json` |
| `-t/--title` | ❌ | 地图标题 | `"GeoPackage 数据地图"` |
| `-a/--author` | ❌ | 作者信息 | `"张三"` |
| `-c/--copyright` | ❌ | 版权信息 | `"版权所有"` |
| `-d/--date` | ❌ | 日期 | `"2026/6/10"` |
| `--dpi` | ❌ | 输出 DPI（默认 300） | `150`, `300` |
| `--layer` | ❌ | 指定图层名称（默认读取第一个图层） | `beijing` |
| `--unique-field` | ❌ | 唯一值渲染字段名（分类显示） | `NAME`, `TYPE` |
| `--simplify` | ❌ | 几何简化容差（度），适用于大数据量 | `0.01` |
| `--basemap-file` | ❌ | 自定义底图 JSON 文件路径 | `my_basemap.json` |
| `--preset-basemap` | ❌ | 预置底图（amap_vector/amap_dark/osm/none，默认 amap_vector） | `osm` |

**输出文件：** `webmap.json`

**依赖安装：**
```bash
pip install geopandas
```

### 第三步：导出地图

```bash
python scripts/export_webmap.py webmap.json --format PDF --layout "A3 Landscape" -o output.pdf
```

---

## 最终导出步骤（所有场景通用）

### 使用 export_webmap.py 导出

```bash
python scripts/export_webmap.py <输入JSON文件> --format <格式> --layout <布局> -o <输出文件>
```

**实际示例：**

```bash
# 示例 1：导出为 JPG，A4 横版
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o 地图.jpg

# 示例 2：导出为 PNG，无布局（仅地图）
python scripts/export_webmap.py webmap.json --format PNG --layout "MAP_ONLY" -o output.png

# 示例 3：导出为 PDF，A3 竖版
python scripts/export_webmap.py webmap.json --format PDF --layout "A3 Portrait" -o output.pdf
```

**参数说明：**

| 参数 | 必需 | 说明 | 示例 |
|------|------|------|------|
| `webmap_json` | ✅ | 输入 JSON 文件路径 | `webmap.json` |
| `--format` | ❌ | 输出格式（默认 JPG） | `JPG`, `PNG`, `PDF`, `SVG`, `TIFF` |
| `--layout` | ❌ | 布局模板（默认 A4 Landscape） | `A4 Landscape`, `MAP_ONLY` |
| `-o/--output` | ❌ | 输出文件路径 | `地图.jpg` |

### 验证输出

1. ✅ 检查脚本输出的成功消息
2. ✅ 验证输出文件已生成且大小合理（通常 > 10KB）
3. ✅ 打开文件确认地图内容正确

---

## 完整工作流程示例

### 示例 1：从 CSV 导出（新功能）

**用户请求：**
> 我有一个 CSV 文件，包含北京市餐厅的经纬度和价格信息，帮我生成一张价格分布图

**执行步骤：**

```bash
# 1. 使用 csv_to_webmap.py 生成 Web Map JSON（按价格分级渲染）
python scripts/csv_to_webmap.py restaurants.csv \
  -o webmap.json \
  -t "北京餐厅价格分布图" \
  -a "GIS分析" \
  --class-field price \
  --class-breaks 5

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o 北京餐厅价格分布图.jpg

# 3. 验证输出
ls -lh 北京餐厅价格分布图.jpg
```

---

### 示例 2：从 SHP 导出（新功能）

**用户请求：**
> 上传了一个北京市行政区划的 Shapefile，帮我生成一张带分类显示的地图

**执行步骤：**

```bash
# 1. 使用 shp_to_webmap.py 生成 Web Map JSON（按行政区名唯一值渲染）
python scripts/shp_to_webmap.py beijing_districts.shp \
  -o webmap.json \
  -t "北京市行政区划图" \
  -a "GIS分析" \
  --unique-field NAME

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format PNG --layout "A4 Landscape" -o 北京市行政区划图.png

# 3. 验证输出
ls -lh 北京市行政区划图.png
```

---

### 示例 3：从 Web Map URL 导出（原有功能）

**用户请求：**
> 导出 https://www.geosceneonline.cn/geoscene/webapps/item?id=8ba4ba6297f24428837b563ac26a6bc1 为 JPG，A4 横版，标题为"世界城市地图"

**执行步骤：**

```bash
# 1. 从 URL 提取参数
ITEM_ID="8ba4ba6297f24428837b563ac26a6bc1"
SERVER="https://www.geosceneonline.cn"
WA="geoscene"

# 2. 下载 Web Map JSON
curl "${SERVER}/${WA}/sharing/rest/content/items/${ITEM_ID}/data?f=pjson" > webmap.json

# 3. 补全必需参数（使用 prepare_webmap.py）
python scripts/prepare_webmap.py webmap.json --title "世界城市地图" --layout "A4 Landscape" --dpi 96

# 4. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap_prepared.json --format JPG --layout "A4 Landscape" -o 世界城市地图.jpg

# 5. 验证输出
ls -lh 世界城市地图.jpg
```

---

### 示例 4：从 KML/KMZ 导出（新功能）

**用户请求：**
> 我有一个 KML 文件，包含北京市朝阳区的边界数据，帮我生成一张地图

**执行步骤：**

```bash
# 1. 使用 kml_to_webmap.py 生成 Web Map JSON
python scripts/kml_to_webmap.py chaoyang.kml \
  -o webmap.json \
  -t "北京市朝阳区地图" \
  -a "GIS分析" \
  --dpi 300

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o 北京市朝阳区地图.jpg

# 3. 验证输出
ls -lh 北京市朝阳区地图.jpg
```

**KMZ 文件示例：**

```bash
# 1. 使用 kml_to_webmap.py 生成 Web Map JSON（自动解压 KMZ）
python scripts/kml_to_webmap.py data.kmz \
  -o webmap.json \
  -t "KMZ 数据地图" \
  -a "GIS分析"

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format PNG --layout "A4 Landscape" -o KMZ数据地图.png
```

---

### 示例 5：从 GeoJSON 导出（新功能）

**用户请求：**
> 我有一个 GeoJSON 文件，包含北京市的 POI 点数据，帮我生成一张地图

**执行步骤：**

```bash
# 1. 使用 geojson_to_webmap.py 生成 Web Map JSON（自动检测几何类型）
python scripts/geojson_to_webmap.py beijing_poi.geojson \
  -o webmap.json \
  -t "北京 POI 分布图" \
  -a "GIS分析" \
  --dpi 300

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format PNG --layout "A4 Landscape" -o 北京POI分布图.png

# 3. 验证输出
ls -lh 北京POI分布图.png
```

**使用暗色底图示例：**

```bash
# 1. 使用 geojson_to_webmap.py 生成 Web Map JSON（暗色底图）
python scripts/geojson_to_webmap.py data.geojson \
  -o webmap.json \
  -t "暗色地图" \
  --preset-basemap amap_dark

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o 暗色地图.jpg
```

---

### 示例 6：从 GeoPackage 导出（新功能）

**用户请求：**
> 我有一个 GeoPackage 文件，包含全国行政区划数据，帮我生成一张按省份分类的地图

**执行步骤：**

```bash
# 1. 使用 gpkg_to_webmap.py 生成 Web Map JSON（按省份唯一值渲染）
python scripts/gpkg_to_webmap.py china.gpkg \
  -o webmap.json \
  -t "全国行政区划图" \
  -a "GIS分析" \
  --unique-field province

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format PDF --layout "A3 Landscape" -o 全国行政区划图.pdf

# 3. 验证输出
ls -lh 全国行政区划图.pdf
```

**使用 OSM 底图示例（适用于中国以外区域）：**

```bash
# 1. 使用 gpkg_to_webmap.py 生成 Web Map JSON（OSM 底图）
python scripts/gpkg_to_webmap.py global_data.gpkg \
  -o webmap.json \
  -t "Global Map" \
  -a "GIS Analysis" \
  --preset-basemap osm

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format JPG --layout "A4 Landscape" -o global_map.jpg
```

**大数据量简化示例：**

```bash
# 1. 使用 gpkg_to_webmap.py 生成 Web Map JSON（几何简化）
python scripts/gpkg_to_webmap.py large_data.gpkg \
  -o webmap.json \
  -t "简化地图" \
  --simplify 0.01

# 2. 使用 export_webmap.py 导出
python scripts/export_webmap.py webmap.json --format JPG --layout "MAP_ONLY" -o 简化地图.jpg
```

---

## 常见布局模板

| 模板名称 | 说明 |
|---------|------|
| `A4 Landscape` | A4 横版（常用） |
| `A4 Portrait` | A4 竖版 |
| `A3 Landscape` | A3 横版 |
| `A3 Portrait` | A3 竖版 |
| `MAP_ONLY` | 仅地图，无布局元素 |

---

## 支持的输出格式

| 格式 | 说明 |
|------|------|
| `JPG` | JPEG 图片（常用） |
| `PNG` | PNG 图片（支持透明） |
| `PDF` | PDF 文档（矢量） |
| `SVG` | SVG 矢量图 |
| `TIFF` | TIFF 图片 |

---

## CSV 文件要求（场景 B）

### 必须包含的字段

- **X 坐标字段：** 支持自动识别字段名（`x`, `lon`, `longitude`, `经度`, `lng`）
- **Y 坐标字段：** 支持自动识别字段名（`y`, `lat`, `latitude`, `纬度`）

### 可选字段

- 任何额外字段都会自动添加到要素属性中
- 可用于渲染（分级渲染或唯一值渲染）

### 示例 CSV 格式

```csv
name,lon,lat,price,type
餐厅A,116.397,39.908,25000,中餐
餐厅B,116.403,39.912,38000,西餐
餐厅C,116.391,39.905,18000,快餐
```

---

## Shapefile 要求（场景 C）

### 必须文件

- `.shp` — 几何数据
- `.dbf` — 属性数据
- `.shx` — 索引文件

### 可选文件

- `.prj` — 坐标系定义（建议提供）
- `.cpg` — 编码定义（中文属性建议提供）

### 支持的几何类型

- **点（Point）** — shapeType = 1
- **线（Polyline）** — shapeType = 3
- **面（Polygon）** — shapeType = 5

---

## KML/KMZ 文件要求（场景 E）

### 支持的几何类型

- **Point** — 点要素
- **LineString** — 线要素
- **Polygon** — 面要素
- **MultiGeometry** — 复合几何（自动合并多个 Polygon）

### 属性提取

- 支持从 KML 的 `<description>` HTML 表格中提取属性信息
- 自动识别 `<td>Key</td><td>Value</td>` 格式的属性对

### KMZ 支持

- 自动解压 KMZ 文件（ZIP 格式）
- 自动查找并读取其中的 KML 文件

---

## GeoJSON 文件要求（场景 F）

### 支持的几何类型

- **Point** — 点要素
- **MultiPoint** — 多点要素
- **LineString** — 线要素
- **MultiLineString** — 多线要素
- **Polygon** — 面要素
- **MultiPolygon** — 多面要素

### 属性字段

- 自动读取并保留所有 `properties` 字段
- 自动分配 `FID` 字段

### 坐标系统

- 默认使用 WGS84 坐标系（WKID: 4326）
- 自动计算地图范围（extent）

---

## GeoPackage 文件要求（场景 G）

### 支持的几何类型

- **Point** — 点要素
- **MultiPoint** — 多点要素
- **LineString** — 线要素
- **MultiLineString** — 多线要素
- **Polygon** — 面要素
- **MultiPolygon** — 多面要素
- **GeometryCollection** — 复合几何（提取其中的 Polygon/MultiPolygon）

### 依赖库

```bash
pip install geopandas
```

### 大数据量处理

- 使用 `--simplify` 参数简化几何（适用于大数据量场景）
- 自动检测并提示文件大小（> 50MB 时建议简化）

### 图层选择

- 使用 `--layer` 参数指定图层名称
- 默认读取第一个图层

---

## 常见错误与解决方案

### 错误 1：CSV 坐标字段无法识别

**错误信息：**
```
无法自动识别坐标字段。请使用 --x-field 和 --y-field 指定坐标列。
```

**解决方法：**
```bash
python scripts/csv_to_webmap.py data.csv --x-field 经度 --y-field 纬度 -o webmap.json
```

### 错误 2：Shapefile 读取失败

**错误信息：**
```
错误: 缺少 pyshp 库。请运行: pip install pyshp
```

**解决方法：**
```bash
pip install pyshp
```

### 错误 3：mapOptions 缺失（场景 A）

**错误信息：**
```json
{
  "code": 400,
  "message": "Unable to complete operation.",
  "details": [
    "Error executing tool. Export Web Map Task : Required 'mapOptions' property missing from web map JSON."
  ]
}
```

**原因：** 原始 `data?f=pjson` 返回的 Web Map JSON 不包含 `mapOptions` 字段。

**解决方法：** 使用 `prepare_webmap.py` 脚本自动补全（参见场景 A 第三步）。

### 错误 4：Token 处理问题

**错误信息：**
```
Failed to create layer from service at ...
```

**原因：** PrintingTools GP 服务无法可靠地传递 token。

**解决方法：**
1. 先直接测试 FeatureServer URL：`GET {url}?f=json`
2. 如果服务是公开的（无需 token 即可返回数据），移除所有 token 引用
3. 如果服务需要认证，将 `?token=...` 附加到图层 `url` 字段

### 错误 5：KML 文件解析失败

**错误信息：**
```
错误: 无法解析 KML 文件
```

**解决方法：**
```bash
# 检查 KML 文件格式是否正确
# 确保 KML 文件包含 Placemark 元素
# 检查坐标格式是否正确（lon,lat 或 lon,lat,alt）
```

### 错误 6：GeoJSON 文件读取失败

**错误信息：**
```
错误: 输入文件不存在: data.geojson
```

**解决方法：**
```bash
# 检查文件路径是否正确
# 确保文件是有效的 GeoJSON 格式（可以使用 geojson.io 验证）
```

### 错误 7：GeoPackage 读取失败

**错误信息：**
```
错误: 缺少 geopandas 库。请运行: pip install geopandas
```

**解决方法：**
```bash
pip install geopandas
```

### 错误 8：GeoPackage 文件过大

**错误信息：**
```
⚠️ 文件较大，建议使用 --simplify 参数简化几何
```

**解决方法：**
```bash
# 使用 --simplify 参数简化几何
python scripts/gpkg_to_webmap.py data.gpkg -o webmap.json --simplify 0.01 -t "简化地图"
```

---

## 核心原则：最小改动，原样保留 + 必需补全

**`Web_Map_as_JSON` 应直接使用 `data?f=pjson` 返回的原始 Web Map JSON（场景 A），只追加打印服务必需的参数，不删除任何原始字段。**

对于场景 B 和 C，直接生成符合规范的 Web Map JSON，包含所有必需字段。

### 改动规则

| 操作 | 字段 | 说明 |
|------|------|------|
| **保留不变** | `operationalLayers` | 原样保留，含完整 renderer、popupInfo、layerDefinition |
| **保留不变** | `baseMap` | 原样保留，含所有 baseMapLayers |
| **保留不变** | `initialState` | 原样保留（含 viewpoint 等） |
| **保留不变** | `spatialReference` | 原样保留 |
| **保留不变** | `version` / `authoringApp` / `timeZone` | 原样保留元信息 |
| **必须追加（若无）** | `mapOptions` | ⚠️ **所有模式均必需！** 含 extent、spatialReference、showAttribution |
| **必须追加（若无）** | `exportOptions` | 打印服务必需：dpi、outputSize |
| **必须追加（布局模式）** | `layoutOptions` | 使用布局模板（非 MAP_ONLY）时必须：titleText、authorText、copyrightText、legendOptions 等 |

---

## 配套资源

- `scripts/csv_to_webmap.py` — CSV 转 Web Map JSON 工具
- `scripts/shp_to_webmap.py` — SHP 转 Web Map JSON 工具
- `scripts/kml_to_webmap.py` — KML/KMZ 转 Web Map JSON 工具（**新增**，支持 Point/LineString/Polygon/MultiGeometry）
- `scripts/geojson_to_webmap.py` — GeoJSON 转 Web Map JSON 工具（**新增**，支持 Point/LineString/Polygon/MultiPolygon）
- `scripts/gpkg_to_webmap.py` — GeoPackage 转 Web Map JSON 工具（**新增**，支持唯一值渲染和几何简化）
- `scripts/prepare_webmap.py` — Web Map JSON 必需参数补全工具（场景 A 使用）
- `scripts/export_webmap.py` — 通过 JSON 文件执行导出的独立 Python 脚本（**所有场景最后一步**）
- `references/gp_service_api.md` — GP 服务完整 API 参考

---

## 版本历史

- **2026-06-12**：新增支持 KML/KMZ、GeoJSON、GeoPackage 格式直接出图；新增 `--preset-basemap` 参数（支持 amap_vector/amap_dark/osm/none）；更新文档添加场景 E/F/G
- **2026-06-11**：默认添加高德矢量底图；新增 --no-basemap 参数可关闭底图；修复 Shapefile 编码自动检测（gb18030→gbk→utf-8）和 Polyline/Polygon 解析错误；extent 自动从 4326 转换到 3857
- **2026-06-10**：新增支持 CSV 和 SHP 数据上传并出图功能
- **2026-06-09**：重构文档，明确执行流程（必须先使用 `prepare_webmap.py`，再使用 `export_webmap.py`）
- **2026-06-09**：新增 `prepare_webmap.py` 脚本，自动补全必需参数
- **早期版本**：初始创建

---

## 必补参数详细 Schema

### 1. `mapOptions` — 所有模式均强制要求

```json
{
  "mapOptions": {
    "extent": {
      "xmin": 12790341.454818923,
      "ymin": 4807373.67471607,
      "xmax": 13123339.867880646,
      "ymax": 4998343.946183745,
      "spatialReference": {
        "latestWkid": 3857,
        "wkid": 102100
      }
    },
    "spatialReference": {
      "latestWkid": 3857,
      "wkid": 102100
    },
    "showAttribution": true
  }
}
```

**获取方式：**
- 场景 A：从原始 Web Map JSON 的 `initialState.viewpoint.targetGeometry` 提取 extent 坐标和空间参考（`prepare_webmap.py` 脚本会自动完成此操作）
- 场景 B/C/E/F/G：从数据中自动计算 extent（`csv_to_webmap.py` / `shp_to_webmap.py` / `kml_to_webmap.py` / `geojson_to_webmap.py` / `gpkg_to_webmap.py` 会自动完成此操作）

### 2. `exportOptions` — 控制输出分辨率和尺寸

```json
{
  "exportOptions": {
    "dpi": 150,
    "outputSize": [800, 600]
  }
}
```

| 字段 | 类型 | 默认值/说明 |
|------|------|-------------|
| `dpi` | int | 输出分辨率（DPI），常用值：96、150、200、300 |
| `outputSize` | `[width, height]` | 像素尺寸，仅在非布局模板模式下生效 |

### 3. `layoutOptions` — 布局模板元素配置（使用布局模板时必填）

```json
{
  "layoutOptions": {
    "titleText": "地图标题",
    "authorText": "作者信息",
    "copyrightText": "版权声明",
    "customTextElements": [
      { "date": "2026/6/9" }
    ],
    "elementOverrides": {
      "North Arrow": { "visible": true }
    },
    "legendOptions": {
      "operationalLayers": [
        { "id": "图层ID" }
      ]
    }
  }
}
```

| 字段 | 类型 | 说明 |
|------|------|------|
| `titleText` | string | 地图标题文本，显示在布局顶部 |
| `authorText` | string | 作者署名，显示在布局底部 |
| `copyrightText` | string | 版权声明 |
| `customTextElements` | array | 自定义文本元素数组，如日期等 |
| `elementOverrides` | object | 元素覆盖控制（如指北针显隐） |
| `legendOptions.operationalLayers` | array | 需要在图例中显示的图层 ID 列表 |
