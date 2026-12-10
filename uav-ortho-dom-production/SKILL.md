---
version: v1.1.0
agent_created: true
name: "uav-ortho-dom-production"
license: "Apache-2.0"
description: "桌面端 GeoScene Pro 无人机影像产品生产 Skill：支持 DOM / DSM / DTM，区分快速与精确两种模式。当用户要求"无人机影像生产"、"生成正射影像/DOM"、"出 DSM/DTM"、"UAV 空三/平差"、"做接缝线与匀色"，或提供带 EXIF GPS的无人机照片要求产出影像产品时使用。只做 DOM 时仅插值 DTM、不生成 DSM。六阶段 14 步：建库装载→相机模型（报告按需）→立体模型/点云/DTM（DSM 按需）→应用 DTM 正射→候选/金字塔/匀色/接缝线→导出。含核对表、逐步参数、质量门限、踩坑与断点续跑。"
security-level: 0
---

# 无人机影像产品生产（DOM / DSM / DTM）

阶段链：建库装载 → 相机模型与平差 → 立体模型/点云/DTM（DSM 按需）→ 应用 DTM 正射 → 候选/金字塔/匀色/接缝线 → 导出

## 1　产品与格式

| 产品 | 生成阶段 | 交付格式 | 未交付时 |
|---|---|---|---|
| **DOM** | 阶段 6 导出 | `.tif` | 不产出 |
| **DSM** | 阶段 3，**仅客户要求时** | `.tif` | **不生成** |
| **DTM** | 阶段 3，**只要 DOM 就必生** | `.tif` | `.crf`（仅正射用） |

**格式规则**
1. DOM：`CopyRaster` 的 `format` 选 `TIFF` 
2. DTM：交付 → `.tif`；仅作正射高程源 → `.crf`
3. DSM：只在客户明确要求时生成；只要 DOM 时不生成
4. 每种产品只出一种格式，不并行产出、不事后互转

**组合关系**
- **只做 DOM（最常见）** → 精确模式；阶段 3 只做步 8（DTM），跳过步 7
- 只要 DSM 和/或 DTM → 必须精确模式，止于阶段 3
- DOM + DSM → 步 7、步 8 都执行
- 快速模式 → 跳过阶段 3、4，不生成任何高程

**必须先问清三件事**：① 产品清单（含 DSM/DTM 是否交付）② 是否需要平差报告 ③ 生产模式

**交付边界**：只交选定产品；中间数据（镶嵌数据集、控制点/解决方案表、点云、已用 DTM、接缝线）留档不计交付；不做专题图、不导出图片/PDF。

## 2　两种模式

| 维度 | 快速 | 精确 |
|---|---|---|
| 执行阶段 | 1→2→5→6（跳过 3、4） | 1→2→3→4→5→6 |
| `refine` | `NO_REFINE` | `REFINE` |
| `initial_tiepoint_resolution` | 16 | 8 |
| 高程源 | 无，沿用影像自身高程 | DTM（`ApplyBlockAdjustment.DEM`） |
| 高程产出 | 不生成 | DTM 必生；DSM 按需 |
| 接缝线 | `VORONOI` | `DISPARITY` |
| 匀色 | 可选（默认做） | `DODGING` + 一阶 |
| 相对耗时 | 约 1/3 | 基准（28 张 6 cm：平差≈4 min + 点云/DTM 若干 min） |
| 精度风险 | 地形起伏 Δh → 约 0.75×Δh 平面位移；建筑边缘拉伸明显 | 地形位移基本消除，接缝更贴合建筑 |

## 3　输入 / 输出核对表

> Plan 阶段把这两张表原样回传用户核对，确认后才执行。

**输入**

| 变量 | 必填 | 说明 |
|---|---|---|
| 影像文件夹 | 是 | 全部影像所在目录；`NO_SUBFOLDERS` |
| 工作空间 | 是 | .gdb；默认工程默认 gdb |
| 镶嵌数据集名 `{MD}` | 是 | 不得与 gdb 内已有同名 |
| 坐标系 | 是 | 由中心经纬度推算 UTM 带；GP 传 **WKID 字符串**（如 `"32648"`） |
| 产品清单 | 是 | DOM/DSM/DTM ＋ 是否需要平差报告 |
| 生产模式 | 是 | 快速 / 精确 |
| DOM 输出路径 | 视产品 | 如 `...\DOM\X_DOM.tif`（目录需先建） |
| 像元大小 | 否 | 默认继承数据集（约 1×GSD） |
| 接缝线算法 | 是 | 快速 VORONOI / 精确 DISPARITY |
| 匀色 | 是 | 默认开（DODGING + 一阶） |
| 地面高程 | 否 | `AbsoluteAltitude − RelativeAltitude` 推算；**仅作记录与精度评估，不参与运算** |
| `zoffset` | 精确 | 垂直基准差，核实后填 |
| GPU / 并行 | 否 | `environments.gpuId`；并行按每核 2 GB 内存约束 |

**输出**

| 产物 | 命名 | 归属 | 计入交付 |
|---|---|---|---|
| 镶嵌数据集 | `{MD}` | 中间 | 否 |
| 连接点表 / 解决方案表 / 解决方案点 / 飞行路径 | `{MD}_TiePoints` / `{MD}_Solution` / `{MD}_SolutionPoints` / `{MD}_FlightPath` | 中间 | 否 |
| 点云 | `{MD}_Cloud`（LAS） | 中间（精确） | 否 |
| **DTM** | `{MD}_DTM` | 必需中间 `.crf`；交付时 `.tif` | 要求交付时 |
| **DSM** | `{MD}_DSM` | 仅客户要求时生成 `.tif` | 要求时 |
| 接缝线 | 内部 `AMD_{MD}_SML` | 中间 | 否 |
| DOM | 用户指定 | 产品 | **是** |
| 平差报告 | `{MD}_rpt.html`（可自定义） | 仅客户要求时生成 | 要求时 |

按需规则：只做 DOM → DOM + DTM（`.crf`），**无 DSM**；要 DSM → 执行步 7；要 DTM 交付 → `.tif`（仍用于正射）；要报告 → 执行步 4。

## 4　执行前校验（任一不满足即报告并停止）

1. `project.get_info`：确认工程、默认 gdb、地图；输出 gdb 可写、数据集名不冲突
2. **全部影像 EXIF 含 GPS 经纬度**；记录 XMP（DJI `drone-dji:*`）的标定焦距、主点、云台角；缺 GPS 指出文件名
3. 相机：`Make/Model`、宽高、焦距、像元大小
4. **许可必须 Advanced**（正射映射需 Advanced）
5. 重叠：最小 60/30，建筑区 80/60

## 5　执行流程（14 步）

> **工具统一使用 `management.*`（数据管理工具箱）版本**；`rm.*` 为同名副本（参数一致），本流程不再使用。
> 调用前先 `client_tool_get_detail`，**不得臆造参数名**。
> 入参命名不统一：步 2、3、5、6、9、10、12、13 用 `in_mosaic_dataset`；**步 4 用 `input_mosaic_dataset`**；**步 11 用 `in_workspace`**；**步 7/8 用 `in_container`**。
> 快速模式跳过步 5–9、步 13 用 VORONOI；精确模式步 7 仅客户要求 DSM 时执行，步 8 必做。

### 阶段 1　建库装载

**步 1　`management.CreateMosaicDataset`**

| 参数 | 值 |
|---|---|
| `in_workspace` / `in_mosaicdataset_name` | 目标 .gdb / `{MD}` |
| `coordinate_system` | WKID 字符串（如 `"32648"`），**不可用名称** |
| `num_bands` / `pixel_type` | 留空 |
| `product_definition` | `NONE` |
| `addToMap` | `false` |

判据：返回数据集路径；gdb 出现 `{MD}` 与 `AMD_{MD}_*`。

**步 2　`management.AddRastersToMosaicDataset`**

`in_mosaic_dataset`=`{MD}`；`raster_type`=`UAV/UAS`；`input_path`=[影像文件夹]；`sub_folder`=`NO_SUBFOLDERS`；`update_cellsize_ranges`=`UPDATE_CELL_SIZES`；`update_boundary`=`UPDATE_BOUNDARY`；`update_overviews`=`NO_OVERVIEWS`；`build_pyramids`=`BUILD_PYRAMIDS`；`calculate_statistics`=`CALCULATE_STATISTICS`；`duplicate_items_action`=`EXCLUDE_DUPLICATES`；`addToMap`=`false`。

判据：日志"N 个数据源项／N 个镶嵌项"，N＝影像数；"已完成边界构建"。

### 阶段 2　相机模型与平差报告

**步 3　`management.ComputeCameraModel`**（**内含连接点计算，勿再单跑 `management.ComputeTiePoints`**）

| 参数 | 快速 | 精确 | 备注 |
|---|---|---|---|
| `in_mosaic_dataset` | `{MD}` | `{MD}` | 必填 |
| `gps_accuracy` | `HIGH` | `HIGH` | 0–10 m |
| `estimate` | `ESTIMATE` | `ESTIMATE` | 8 倍分辨率估计 |
| `refine` | `NO_REFINE` | `REFINE` | 精确模式源分辨率细化 |
| `apply_adjustment` | `APPLY` | `APPLY` | **必须 APPLY**，否则步 5/6 无法跑 |
| `maximum_residual` | 5 | 5 | 容许最大残差 |
| `initial_tiepoint_resolution` | 16 | 8 | 值越大越粗、越快 |
| `out_dsm` | 不填 | 不填 | DSM 按需由步 7 生成 |
| `out_control_points` / `out_solution_table` | `{MD}_TiePoints` / `{MD}_Solution` | 同 | 后者步 4、步 9 必填 |
| `out_solution_point_table` / `out_flight_path` | `{MD}_SolutionPoints` / `{MD}_FlightPath` | 同 | 前者步 4 必填 |
| `environments` | `{"gpuId":"0"}` | 同 | 可选 GPU |

判据：`NumAdjustedImage`＝影像数、`NumRemovedImage`=0、`MeanReprojectionError`<1 px、`AverageGSD`、`RMSEGPS`。实测基线（28 张/6 cm）：0.248 px、GSD 0.0609 m、≈4 min。

**步 4　`management.GenerateBlockAdjustmentReport`（可选，仅客户要求时）**

| 参数 | 值 |
|---|---|
| `input_mosaic_dataset` | `{MD}`（**必填，注意是 input_ 前缀**） |
| `input_solution_table` | `{MD}_Solution`（必填） |
| `input_solution_point` | `{MD}_SolutionPoints`（必填，点要素类） |
| `output_report` | `{MD}_rpt.html`（含扩展名，可自定义） |
| `report_format` | `HTML`（默认；可选 `PDF` / `JSON` / `BRIEF JSON`） |
| `input_control_point_for_adjustment` | `{MD}_TiePoints`（可选） |

未要求则跳过本步；平差质量以步 3 日志为准。

### 阶段 3　立体模型 → 点云 → DTM（+ DSM 按需）

> 步 5/6 **前置：步 3 已 APPLY 完成区域网平差**（工具硬性要求，否则报错）。

- **步 5　`management.BuildStereoModel`**：`in_mosaic_dataset`=`{MD}`；`minimum_angle`=5、`maximum_angle`=90、`minimum_overlap`=0.5（默认），`same_flight` 默认 `NO_SAMEFLIGHT`。判据：日志报"已构建 N 个立体模型"（实测 28 张影像 → 70 个）
- **步 6　`management.GeneratePointCloud`**：`in_mosaic_dataset`=`{MD}`（已平差且有立体模型）；**`matching_method`=`ETM`（必填，另有 SGM/MVM）**；`out_folder`=点云 LAS 目录；`out_base_name`=`{MD}`；`ground_spacing` 默认 5×GSD；`minimum_pairs`=8。判据：LAS 覆盖影像块（实测 28 张 → 4 个 LAS、共 7.36 MB、≈3.3 min）
- **步 7　`management.InterpolateFromPointCloud`（可选，仅客户要求 DSM 时）**：**`in_container`=步 6 的 LAS 文件夹**（也接受 LAS 数据集或解决方案点表，**不是镶嵌数据集**）；`out_raster`=`{MD}_DSM.tif`；**`cell_size`≈5×GSD（必填）**；**`surface_type`=`DSM`**；`interpolation_method`=`TRIANGULATION`（默认）；`smooth_method`=`GAUSS5x5`（默认）。**只要 DOM 时跳过本步**
- **步 8　`management.InterpolateFromPointCloud`（只要出 DOM 就必做）**：`in_container`=步 6 的 LAS 文件夹；`out_raster`=`{MD}_DTM.crf`（交付时改 `.tif`，CRF/TIFF/IMG 均支持）；`cell_size` 同上；**`surface_type`=`DTM`**；`options` 地面点分类按默认。判据：高程与地面量级一致（实测 cell_size=0.3 → DTM 5.73 MB、≈5 s）。**正射只用 DTM**

### 阶段 4　DTM 写入几何函数（正射生效点）

**步 9　`management.ApplyBlockAdjustment`**

| 参数 | 值 |
|---|---|
| `in_mosaic_dataset` | `{MD}` |
| `adjustment_operation` | `ADJUST` |
| `input_solution_table` | `{MD}_Solution`（步 3 输出，必填） |
| `DEM` | `{MD}_DTM`（步 8 输出，.crf/.tif 均可） |
| `zoffset` | 垂直基准差（可先 0 试） |
| `control_point_table` / `solution_point_table` | `{MD}_TiePoints` / `{MD}_SolutionPoints`（可选） |
| `adjust_footprints` | `ADJUST_FOOTPRINTS`（需轮廓线随几何更新时） |

判据：成功（实测 ≈14 s）；**必须先做完本步再建接缝线**。只生成 DTM 不 Apply＝未使用 DTM。

### 阶段 5　成图处理（顺序固定）

- **步 10　`management.ComputeMosaicCandidates`**：`in_mosaic_dataset`=`{MD}`；`maximum_overlap`=0.6、`maximum_area_loss`=0.05、`maximum_obliqueness_angle`=15（默认）。判据：成功即可（实测 ≈3 s）
- **步 11　`management.BuildPyramidsandStatistics`**：**`in_workspace` 可直接传镶嵌数据集路径 `{MD}`（已实测：日志报"已处理 28 个数据集中的 28 个"），也可传 gdb**；`build_pyramids`=`BUILD_PYRAMIDS`、`calculate_statistics`=`CALCULATE_STATISTICS`；建议加 `BUILD_ON_SOURCE`=`BUILD_ON_SOURCE`（为源项建金字塔/统计）与 `estimate_statistics`=`ESTIMATE_STATISTICS`（镶嵌数据集级统计）
- **步 12　`management.ColorBalanceMosaicDataset`**：`in_mosaic_dataset`=`{MD}`；`balancing_method`=`DODGING`、`color_surface_type`=`FIRST_ORDER`、`stretch_type`=`NONE`、`gamma`=1；`reduce_shadow`/`reduce_cloud` 按需
- **步 13　`management.BuildSeamlines`**：`in_mosaic_dataset`=`{MD}`；`computation_method`（快速 `VORONOI` / 精确 `DISPARITY`）、`sort_method`=`NORTH_WEST`、`sort_order`=`ASCENDING`、`min_region_size`=100、`max_sliver_size`=20、`update_existing`=`UPDATE_EXISTING`（重跑）、`blend_width`/`blend_type` 按需（精确建议 10 / `BOTH`）

判据：gdb 出现 `AMD_{MD}_SML`（可用 `management.ExportMosaicDatasetGeometry` 核验）。⚠️ 若先跑过步 10，参与镶嵌的可能只是候选子集（实测 28 张 → 仅 13 个项目生成接缝线），属正常

### 阶段 6　导出

**步 14　`management.CopyRaster`**

| 参数 | 值 |
|---|---|
| 前置 | `management.SetMosaicDatasetProperties(default_mosaic_method="Seamline")`，否则接缝线不生效 |
| `in_raster` / `out_rasterdataset` | `{MD}` / 用户指定 `.tif`（目录需先存在） |
| `format` | `TIFF` |
| **`transform`** | **`Transform`**（写入正射几何，漏设会导出未正射影像） |
| `environments` | `{"compression":"DEFLATE"}`；可选 `{"cellSize":"0.06"}` |
| `addToMap` | `true` |

判据：文件落盘、大小合理；TIFF 自动带 `.tfw`、`.aux.xml`、`.ovr`（无需 `ExportRasterWorldFile`）。实测：8479×8233 px、109.38 MB、≈0.056 m/px、≈29 s

## 6　速查与质量门限

| 项 | 快速 | 精确 |
|---|---|---|
| 栅格类型 | `UAV/UAS` | 同 |
| 坐标系 | WKID 字符串 | 同 |
| 平差 | HIGH/ESTIMATE/NO_REFINE/APPLY，16× | HIGH/ESTIMATE/REFINE/APPLY，8× |
| 高程产品 | 不生成 | DTM 必生；DSM 按需 |
| 平差报告 | 不生成 | 客户要求时生成 |
| 正射高程 | 影像自身高程 | DTM（`ApplyBlockAdjustment.DEM`） |
| 接缝线 | VORONOI | DISPARITY |
| 导出 | TIFF + `Transform` + 压缩 + 默认镶嵌 Seamline | 同 |

| 指标 | 门限 | 实测基线 |
|---|---|---|
| 重投影中误差 | < 1 px | 0.248 px |
| 剔除影像 | 0 | 0（28/28） |
| 平均 GSD | 与航高/焦距推算一致 | 0.0609 m |
| GPS RMSE | 与 GPS 精度量级一致 | 1.33 / 0.69 / 1.27 m |
| DOM 尺寸 | 宽高×像元≈范围 | 某次导出 8020×6069 px / 446×338 m（≈0.0557 m/px，仅参考，与平差 GSD 不同口径） |

## 7　实测踩坑

1. **坐标系不能传名称**：报 `ERROR 000735`，必须传 WKID 字符串 `"32648"`
2. **`layer.add_layer` 不传中文 displayName**：会把显示名拼进 dataSourcePath 产生坏图层；改名用 `layer.rename_layer`
3. **GP 造不出"正射映射工作空间"**（Pro 子工程容器，只能 UI 向导）；纯 GP 产出等价正射成果，无产品定义；要官方产品需 UI 新建工作空间（可勾"导入并使用现有镶嵌数据集"）+ 产品向导
4. **DSM 不用于正射**（除非近像底点且无地上要素）；正射用 DTM
5. **DEM 分辨率门槛**：`ApplyBlockAdjustment` 的 DEM 只有分辨率高于现有 DEM 才生效，否则静默忽略
6. **垂直基准**：GPS 为椭球高、本地 DTM 多为正高，需 `zoffset`
7. **接缝线必须在 Apply 之后**；导出前设默认镶嵌方法 `Seamline`
8. **`SetMosaicDatasetProperties` 无 DEM 参数**；DEM 入口只有：栅格类型属性 DEM 选项卡 / `ApplyBlockAdjustment.DEM` / 正射镶嵌向导"高程源"
9. **只生成 DTM 不改几何函数（仅精确模式）**：必须执行步 9；快速模式本就跳过
10. **删除/覆盖前必须确认**：删数据集、覆盖成果、重跑平差均须先说明影响

## 8　断点续跑与失败处理

- 查产物：**要素类/表**（TiePoints/Solution/SolutionPoints）用 `inspection.describe`；**镶嵌数据集/栅格**用 `layer.get_layers`+`layer.get_info` 或查 gdb 目录项、`AMD_{MD}_*`、导出文件大小。⚠️ `inspection.describe` 不支持镶嵌数据集
- 已存在且非空 → "已存在，跳过"
- 失败**仅在无输出时重试 1 次**；仍失败回传 ≤100 字摘要并停止；不静默跳过、不自行换方案
- 长任务（平差/点云/插值/接缝线/导出）按环境配置轮询，超时先查产物

## 9　回传格式

每步一行：`阶段X 步N 工具名: 状态[成功/失败/跳过] | 输出: <路径> | 耗时: <秒> | 关键指标: <...>`；平差须带中误差、参与/剔除数、GSD、GPS RMSE；过滤 progress 噪音。

## 10　验收与交付

| 项 | 判据 |
|---|---|
| DOM | 可加载；尺寸×像元≈范围；3 波段 8 位；坐标系正确；接缝平顺、色差过渡自然、建筑无明显拉伸 |
| DTM | 范围覆盖；高程与地面量级一致 |
| DSM（若生成） | 范围覆盖；无大面积空洞 |
| 台账 | 中间产物单列，不计交付 |
