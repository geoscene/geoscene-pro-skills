---
name: "uav-ortho-dom-production"
description: "桌面端 GeoScene Pro 的无人机影像产品生产 Skill，支持正射镶嵌（DOM）、数字表面模型（DSM）、数字地形模型（DTM）三类产品，并区分\"快速生产\"与\"精确生产\"两种参数方案。当用户要求\"无人机影像生产\"\"生成正射影像/DOM\"\"出 DSM/DTM\"\"UAV 空三/平差\"\"做接缝线与匀色\"，或提供一批带 EXIF GPS 的无人机照片要求产出影像产品时使用。只做 DOM 时仅需插值 DTM、不生成 DSM；DSM 按客户要求才产出。流程为六阶段 14 步：建库装载→相机模型（平差报告按需）→立体模型/点云/DTM（DSM 按需）→应用 DTM 正射→候选/金字塔/匀色/接缝线→导出。含输入输出核对表、逐步参数表、质量门限、断点续跑与实测踩坑。"
security-level: 0
---

# 无人机影像产品生产（DOM / DSM / DTM，快速 & 精确双模式）

## 一、适用场景与产品范围

支持三类产品，**可单选或多选**。输出格式由**是否列入交付清单**决定：

| 产品 | 含义 | 生成阶段 | 指定交付 | 未指定交付 |
|---|---|---|---|---|
| **DOM** | 正射校正镶嵌（数字正射影像） | 阶段 6 导出 | **`.tif`**（TIFF 格式，自带世界文件） | 不产出 |
| **DSM** | 数字表面模型（含建筑/植被） | 阶段 3 插值（**仅客户要求 DSM 时执行**） | **`.tif`** | **不生成**（不产中间 .crf） |
| **DTM** | 数字地形模型（裸地，正射校正用） | 阶段 3 插值（**只做 DOM 也必须生成**） | **`.tif`** | **`.crf`**（仅用于正射校正） |

**格式规则（强制）**：

1. **DOM**：指定交付 → 用 `management.CopyRaster` 导出，**`format` 选 `TIFF` 即可**（TIFF 即带世界文件）；**不使用** `management.ExportRasterWorldFile` 额外生成
2. **DTM**：指定交付 → `.tif`；仅作为正射高程源 → `.crf`（**只要出 DOM 就必须有 DTM**）
3. **DSM**：**只在客户明确要求时生成**（交付 `.tif`）；只要 DOM 时**不生成 DSM**，不产出中间 `.crf`
4. 每种产品只出一种格式，不并行产出，不事后格式互转

**执行前必须先问清三件事**（不得默认）：

1. **要哪些产品**（DOM / DSM / DTM，可多选），并明确 DSM/DTM 是**交付**还是**仅中间使用**
2. 是否需要**区域网平差报告**
3. **哪种生产模式**（快速 / 精确，见第二章）

产品组合与流程关系：

- **只要 DOM（最常见）** → 精确模式：阶段 3 **只做步 8 插值 DTM**（步 7 的 DSM 跳过），阶段 4 用 DTM 正射，阶段 5→6 出图
- 只要 DSM 和/或 DTM → **必须精确模式**（阶段 3 才产出高程产品），止于阶段 3，不做正射与导出
- DOM + DSM → 全流程（步 7 与步 8 都执行），DSM 与 DOM 一并交付
- **快速模式** → 跳过阶段 3、4，不生成任何高程产品

**交付边界**：只交付选定产品；中间数据（镶嵌数据集、连接点/解决方案表、点云、已用 DTM、接缝线）留档但**不计入交付**；不做专题图、不导出图片/PDF。

## 二、两种生产模式（参数不同，选错会白跑）

| 维度 | **快速生产** | **精确生产** |
|---|---|---|
| 目标 | 快速出图、预览、地势平坦的常规区域 | 正式成果，地形起伏/建筑密集区 |
| 执行阶段 | 1 → 2 → 5 → 6（**跳过阶段 3、4**） | 1 → 2 → 3 → 4 → 5 → 6（全流程） |
| 平差细化 `refine` | `NO_REFINE`（仅在粗分辨率平差） | `REFINE`（源分辨率细化） |
| 连接点分辨率 `initial_tiepoint_resolution` | 16（更粗更快） | 8（默认，平衡） |
| 高程源 | **不生成高程产品**，沿用影像自身高程（几何函数默认高程） | **DTM**，经 `ApplyBlockAdjustment.DEM` 注入几何函数 |
| 高程产出范围 | 无 | **DTM 必生**（只要 DOM 就要）；**DSM 仅在客户要求时生成**；格式按第一章"交付 .tif / 中间 .crf" |
| 接缝线 `computation_method` | `VORONOI`（快） | `DISPARITY`（差异，建筑区更优） |
| 匀色 | 可选（默认做） | 做（DODGING + 一阶） |
| 相对耗时 | 约基准的 1/3 | 基准（28 张 6 cm 数据：平差约 4 min + 点云/DTM 若干 min；加 DSM 再加时间） |
| 精度风险 | 未做地形修正 → 地形起伏 Δh 造成约 0.75×Δh 平面位移；建筑边缘拉伸明显 | 地形位移基本消除；接缝更贴合建筑边缘 |

## 三、输入变量（执行前逐项核对）

| 变量 | 必填 | 取值/说明 |
|---|---|---|
| 影像文件夹 | 是 | 全部影像所在目录；默认 `NO_SUBFOLDERS` |
| 工作空间 | 是 | 文件地理数据库（.gdb）；默认工程默认 gdb |
| 镶嵌数据集名 `{MD}` | 是 | 不得与 gdb 内已有数据集重名 |
| 坐标系 | 是 | 由影像中心经纬度推算 UTM 带；GP 传 **WKID 字符串**（如 `"32648"`） |
| 产品清单 | 是 | DOM / DSM / DTM（多选）＋ 是否需要平差报告 |
| 生产模式 | 是 | 快速 / 精确 |
| DOM 输出路径 | 视产品 | 例 `E:\Projects\X\DOM\X_DOM.tif`（目录不存在需先建） |
| 像元大小 | 否 | 默认继承数据集（约 1×GSD）；仅在用户要求时强制 |
| 接缝线算法 | 是 | 快速=VORONOI，精确=DISPARITY（用户可覆盖） |
| 匀色开关 | 是 | 默认开（DODGING + FIRST_ORDER） |
| 地面高程（**仅记录参考**） | 否 | 由 `AbsoluteAltitude − RelativeAltitude` 推算；**仅用于精度评估与交接说明，不参与 GP 运算**（快速模式用影像自身高程，精确模式用 DTM） |
| Z 偏移 `zoffset` | 精确模式 | 垂直基准差（GPS 椭球高 vs 本地正高），需核实后填写 |
| GPU / 并行因子 | 否 | `environments.gpuId`；并行按机器核数×2GB 内存约束 |

## 四、输出产物（执行前逐项核对）

| 产物 | 命名 | 归属 | 是否计入交付 |
|---|---|---|---|
| 镶嵌数据集 | `{MD}` | 中间（工作数据） | 否 |
| 连接点表 | `{MD}_TiePoints` | 中间 | 否 |
| 解决方案表 | `{MD}_Solution` | 中间 | 否 |
| 解决方案点 | `{MD}_SolutionPoints` | 中间 | 否 |
| 飞行路径 | `{MD}_FlightPath` | 中间 | 否 |
| 点云 | `{MD}_Cloud`（LAS） | 中间（精确模式） | 否 |
| **DTM** | `{MD}_DTM` | **必需中间（正射高程源，.crf）；客户要求交付时为产品（.tif）** | 要求交付时计入 |
| **DSM** | `{MD}_DSM` | **仅客户要求时生成（.tif）** | 客户要求时计入 |
| 接缝线 | 内部（`AMD_{MD}_SML`） | 中间 | 否 |
| DOM | 用户指定（如 `X_DOM.tif`） | 产品（若选） | **是** |
| **区域网平差报告** | `{MD}_rpt.html`（可自定义） | **可选产品：仅客户要求时生成** | 客户要求时计入交付 |

**按需规则**：

- **只做 DOM**：产物 = DOM（.tif）＋ DTM（.crf，中间）；**不生成 DSM**
- **要 DSM**：才执行步 7 插值；DSM 交付 → .tif
- **要 DTM 交付**：DTM → .tif（同时仍用于正射）
- **要平差报告**：才执行步 4 生成 `{MD}_rpt.html`

> Plan 阶段把第三章与第四章两表原样回传用户核对，确认后才执行。

## 五、执行前校验（硬门槛，任一不满足即报告并停止）

1. **工程上下文**：`project.get_info` 取工程、默认 gdb、地图；确认输出 gdb 可写、数据集名不冲突。
2. **影像与元数据**：清点文件数/格式；**全部影像 EXIF 含 GPS 经纬度**；记录 XMP（DJI `drone-dji:*`）中的标定焦距、主点、云台角。任一影像缺 GPS → 停止并指出文件名。
3. **相机**：`Make/Model`、图像宽高、焦距、像元大小。
4. **许可（必须高级版）**：`getLicenseInfo` 要求 `licenseLevel = Advanced`（正射映射需 Advanced）；`ImageAnalyst` 建议可用。**Reality 扩展显示不可用 ≠ DSM/DTM/点云不可用**——以最小实测为准（本机实测：读取为不可用，点云与 DSM/DTM 插值实际可用）。
5. **高程与基准**：由 `AbsoluteAltitude − RelativeAltitude` 估算地面高程；判断 GPS 高程为椭球高时是否需 `zoffset`。
6. **覆盖与重叠**：影像块范围、航带内/跨带重叠（最小 60/30；建筑区 80/60）。

## 六、执行流程（六阶段 14 步）

> 每步调用前，若客户端无该工具的参数定义，先用 `client_tool_get_detail` 获取；参数以工具定义与本表为准，**不得臆造参数名**。
> **快速模式**：跳过第 5–9 步（不生成 DSM/DTM），第 13 步用 VORONOI。
> **精确模式**：步 1→14；**步 7（DSM）仅在客户要求 DSM 时执行**；**只要出 DOM 就必须执行步 8（DTM）**。

### 阶段 1　建库与装载

**步 1　创建镶嵌数据集** `management.CreateMosaicDataset`
| 参数 | 取值 |
|---|---|
| `in_workspace` | 目标 .gdb |
| `in_mosaicdataset_name` | `{MD}` |
| `coordinate_system` | WKID 字符串（如 `"32648"`）**不可用坐标系名称** |
| `num_bands` / `pixel_type` | 留空（由源数据决定） |
| `product_definition` | `NONE`（RGB 通用） |
| `addToMap` | `false`（避免污染内容窗格） |
判据：返回数据集路径；gdb 内出现 `{MD}` 与 `AMD_{MD}_*`。

**步 2　添加栅格至镶嵌数据集** `management.AddRastersToMosaicDataset`
| 参数 | 取值 |
|---|---|
| `in_mosaic_dataset` | `{MD}` 全路径 |
| `raster_type` | **`UAV/UAS`** |
| `input_path` | [影像文件夹] |
| `sub_folder` | `NO_SUBFOLDERS` |
| `update_cellsize_ranges` | `UPDATE_CELL_SIZES` |
| `update_boundary` | `UPDATE_BOUNDARY` |
| `update_overviews` | `NO_OVERVIEWS`（概视图延后） |
| `build_pyramids` | `BUILD_PYRAMIDS` |
| `calculate_statistics` | `CALCULATE_STATISTICS` |
| `duplicate_items_action` | `EXCLUDE_DUPLICATES`（重跑时防重复） |
| `addToMap` | `false` |
判据：日志"N 个数据源项／N 个镶嵌项"，N=影像数；"已完成边界构建"。

### 阶段 2　相机模型与平差报告

**步 3　计算相机模型** `rm.ComputeCameraModel`（**内含连接点计算，勿再单跑 ComputeTiePoints**）
| 参数 | 快速 | 精确 | 说明 |
|---|---|---|---|
| `in_mosaic_dataset` | `{MD}` | `{MD}` | — |
| `gps_accuracy` | `HIGH` | `HIGH` | 0–10 m GPS |
| `estimate` | `ESTIMATE` | `ESTIMATE` | 8 倍分辨率估计 |
| `refine` | `NO_REFINE` | `REFINE` | 源分辨率细化 |
| `apply_adjustment` | `APPLY` | `APPLY` | 应用校正 |
| `maximum_residual` | 5 | 5 | 容许最大残差 |
| `initial_tiepoint_resolution` | 16 | 8 | 连接点分辨率因子 |
| `out_dsm` | 不填 | 不填 | DSM 按客户要求由步 7 生成 |
| `out_control_points` | `{MD}_TiePoints` | 同 | 输出 |
| `out_solution_table` | `{MD}_Solution` | 同 | 输出（步 9 必需） |
| `out_solution_point_table` | `{MD}_SolutionPoints` | 同 | 输出 |
| `out_flight_path` | `{MD}_FlightPath` | 同 | 输出 |
| `environments` | `{"gpuId":"0"}` | 同 | 可选 GPU |
判据（必须回传）：`NumAdjustedImage`=影像数、`NumRemovedImage`=0、`MeanReprojectionError(pixel)`<1、`AverageGSD(m)`、`RMSEGPS=[x,y,z]`。实测基线：28 张/6 cm → 0.248 px、GSD 0.0609 m、约 3 min 50 s。

**步 4　生成区域网平差报告（可选，仅客户要求时执行）** `rm.GenerateBlockAdjustmentReport`（或 `management.GenerateBlockAdjustmentReport`）
参数：`in_mosaic_dataset`=`{MD}`、输出报告路径/名称（客户可自定义，默认 `{MD}_rpt.html`）。
判据：报告生成且指标达标；**客户未要求时跳过本步**，平差质量仍以步 3 日志指标为准（不达标 → 停止汇报，不进入出图）。

### 阶段 3　立体模型 → 点云 → DTM（+ DSM 按需）（仅精确模式）

**步 5　构建立体模型** `management.BuildStereoModel`
参数：`in_mosaic_dataset`=`{MD}`；其余按工具定义与默认（调用前 `client_tool_get_detail` 获取）。判据：立体模型建立成功。

**步 6　生成点云** `management.GeneratePointCloud`
参数：输入=`{MD}`（基于立体模型），输出点云/LAS 目录=`{MD}_Cloud`；密度/质量按默认（质量参数改动会显著影响耗时）。判据：LAS 产出、范围覆盖影像块。

**步 7　基于点云插值 DSM（可选：仅客户要求 DSM 时执行）** `management.InterpolateFromPointCloud`
参数：输入=步 6 点云；输出=`{MD}_DSM`（交付格式 `.tif`）；插值语义选 **DSM（含地物）**；像元按默认（约 5×GSD）。
判据：DSM 范围覆盖、无大面积空洞。**只要 DOM 时跳过本步，不生成 DSM。**

**步 8　基于点云插值 DTM（只要出 DOM 就必做）** `management.InterpolateFromPointCloud`
参数：输入=步 6 点云；输出=`{MD}_DTM`（交付 `.tif` / 仅正射用 `.crf`）；插值语义选 **DTM（裸地/去地物）**；像元同上。判据：DTM 高程与地面高程量级一致。**正射只用 DTM，不用 DSM。**

### 阶段 4　把 DTM 写入几何函数（精确模式的正射生效点）

**步 9　应用区域网平差** `rm.ApplyBlockAdjustment`
| 参数 | 取值 |
|---|---|
| `in_mosaic_dataset` | `{MD}` |
| `adjustment_operation` | `ADJUST` |
| `input_solution_table` | `{MD}_Solution`（步 3 输出，必填） |
| `DEM` | `{MD}_DTM`（步 8 输出） |
| `zoffset` | 垂直基准差（核实后填，可先 0 试） |
| `control_point_table` | `{MD}_TiePoints`（可选） |
| `solution_point_table` | `{MD}_SolutionPoints`（可选） |
| `adjust_footprints` | `ADJUST_FOOTPRINTS`（需轮廓线随几何更新时） |
判据：工具成功；**必须先完成本步再做接缝线**。只生成 DTM 不 Apply = 未使用 DTM。

### 阶段 5　成图处理（顺序固定）

**步 10　计算镶嵌候选项** `management.ComputeMosaicCandidates`
参数：输入=`{MD}`；其余按默认。判据：候选项生成（密集重叠场景可减少接缝矛盾）。

**步 11　构建金字塔和统计** `management.BuildPyramidsandStatistics`
参数：输入=`{MD}`（或源影像），建金字塔 + 计算统计。判据：执行成功。

**步 12　平衡镶嵌数据集色彩** `management.ColorBalanceMosaicDataset`
| 参数 | 取值 |
|---|---|
| `in_mosaic_dataset` | `{MD}` |
| `balancing_method` | `DODGING` |
| `color_surface_type` | `FIRST_ORDER` |
| `stretch_type` | `NONE` |
| `gamma` | `1` |
| `reduce_shadow` / `reduce_cloud` | 按需（默认不传） |
判据：执行成功（色差过渡在导出成果上目视验证）。

**步 13　构建接缝线** `management.BuildSeamlines`
| 参数 | 快速 | 精确 |
|---|---|---|
| `in_mosaic_dataset` | `{MD}` | `{MD}` |
| `computation_method` | `VORONOI` | `DISPARITY` |
| `sort_method` | `NORTH_WEST` | `NORTH_WEST` |
| `sort_order` | `ASCENDING` | `ASCENDING` |
| `blend_width` / `blend_type` | 按需（不设=不羽化） | 建议 10 / `BOTH` |
| `min_region_size` | 100 | 100 |
| `max_sliver_size` | 20 | 20 |
| `update_existing` | `UPDATE_EXISTING`（重跑时） | 同 |
判据：gdb 出现 `AMD_{MD}_SML`；可用 `ExportMosaicDatasetGeometry` 验证接缝线要素。

### 阶段 6　导出

**步 14　导出 DOM** `management.CopyRaster`
| 参数 | 取值 |
|---|---|
| 前置 | `management.SetMosaicDatasetProperties(default_mosaic_method="Seamline")`，否则接缝线不生效 |
| `in_raster` | `{MD}` 全路径 |
| `out_rasterdataset` | 用户指定 .tif 路径（目录需先存在） |
| `format` | `TIFF` |
| **`transform`** | **`Transform`**（把几何函数中的正射校正写入成果，漏设会导出未正射影像） |
| `environments` | `{"compression":"DEFLATE"}`；可选 `{"cellSize":"0.06"}` |
| `addToMap` | `true`（便于人工查看） |
判据：文件落盘、大小合理；TIFF 会自动带出 `.tfw`、`.aux.xml`、`.ovr` 等伴随文件（**无需** `ExportRasterWorldFile`）。

## 七、参数速查总表

| 项 | 快速 | 精确 |
|---|---|---|
| 栅格类型 | `UAV/UAS` | `UAV/UAS` |
| 坐标系传参 | WKID 字符串 | 同 |
| 平差 | HIGH/ESTIMATE/**NO_REFINE**/APPLY，连接点 16× | HIGH/ESTIMATE/**REFINE**/APPLY，连接点 8× |
| 高程产品 | 不生成 | **DTM 必生（只要 DOM 就要）；DSM 按需** |
| 平差报告 | 不生成 | **客户要求时生成**（`{MD}_rpt.html`） |
| 正射高程 | 默认（影像高程） | DTM（`ApplyBlockAdjustment.DEM`） |
| 匀色 | DODGING+FIRST_ORDER（可选） | DODGING+FIRST_ORDER |
| 接缝线 | VORONOI | DISPARITY |
| 导出 | TIFF + `transform=Transform` + 压缩 + 默认镶嵌 Seamline | 同 |

## 八、质量门限

| 指标 | 门限 | 实测基线 |
|---|---|---|
| 重投影中误差 | < 1 px | 0.248 px |
| 剔除影像数 | 0 | 0（28/28 全部参与） |
| 平均 GSD | 与飞行高度/焦距推算一致 | 0.0609 m |
| GPS RMSE | 与 GPS 精度量级一致（普通 GPS 1–3 m） | 1.33 / 0.69 / 1.27 m |
| DOM 尺寸 | 宽高×像元≈范围 | 某次导出实测 8020×6069 px / 范围 446×338 m（≈0.0557 m/px，**仅供参考、非门限**，与平差 GSD 0.0609 m 属不同口径） |

## 九、实测踩坑（必须遵守）

1. **坐标系传名称会失败**：`"WGS_1984_UTM_Zone_48N"` 报 `ERROR 000735: 坐标系: 值是必需的`；必须传 WKID 字符串 `"32648"`。
2. **`layer.add_layer` 不要传中文 displayName**：实测会把显示名拼进 dataSourcePath，产生指向不存在路径的重复图层；改名用 `layer.rename_layer`。
3. **GP 造不出"正射映射工作空间"**：工作空间是 Pro 子工程容器（源数据/解决方案数据/QA-QC/控制点/飞行数据/数据产品），只能 UI 向导创建；本流程走纯 GP，产出等价正射成果（无产品定义结构）。若必须官方"正射产品"，需 UI：新建工作空间（可勾"导入并使用现有镶嵌数据集"）+ 产品向导。
4. **DSM 不用于正射校正**（官方：除非近像底点且无地上要素）；正射用 DTM。
5. **DEM 分辨率门槛**：`ApplyBlockAdjustment` 的 DEM"仅当分辨率高于镶嵌数据集现有任何 DEM 时才使用"，否则静默忽略。
6. **垂直基准**：GPS 高度多为椭球高、本地 DTM 多为正高，需 `zoffset`，否则整体平移/尺度偏差。
7. **接缝线必须在 Apply 之后**；导出前把默认镶嵌方法设为 `Seamline`。
8. **`SetMosaicDatasetProperties` 无 DEM 参数**；DEM 入口只有三处：栅格类型属性 DEM 选项卡 / `ApplyBlockAdjustment.DEM` / 正射镶嵌向导"高程源"。
9. **只生成 DTM 不改几何函数（仅精确模式适用）**：必须执行步 9；快速模式本就跳过步 9。
10. **删除/覆盖前必须确认**：删镶嵌数据集、覆盖已有成果、重跑平差均须先说明影响并取得确认。

## 十、断点续跑与失败处理

- 每步先查产物：
  - **要素类 / 表**（`{MD}_TiePoints`、`{MD}_Solution`、`{MD}_SolutionPoints` 等）→ 用 `inspection.describe`
  - **镶嵌数据集 / 栅格**（`{MD}`、DSM/DTM、导出 TIFF）→ 用 `layer.get_layers` + `layer.get_info`（已加载时），或查 gdb 目录项与 `AMD_{MD}_*` 文件、导出文件路径与大小
  - ⚠️ **`inspection.describe` 只支持要素类/表，不支持镶嵌数据集**，不要用它查 `{MD}`
- 已存在且非空 → "已存在，跳过"。
- 失败**仅在无输出时重试 1 次**；仍失败回传≤100 字错误摘要并停止，等用户指示；不得静默跳过、不得自行换方案。
- 长任务（平差、点云、插值、接缝线、导出）按运行环境配置轮询，不设固定等待值；超时先查产物，不盲目重跑。

## 十一、结果回传格式

每步/每阶段一行：`阶段X 步N 工具名: 状态[成功/失败/跳过] | 输出: <路径> | 耗时: <秒> | 关键指标: <...>`
平差步必须带：中误差、参与/剔除影像数、GSD、GPS RMSE。
过滤 progress 噪音（并行实例分配、构建金字塔、计算统计等）。

## 十二、验收与交付

| 项 | 判据 |
|---|---|
| DOM | 可加载；尺寸×像元≈范围；3 波段 8 位；坐标系正确；接缝平顺、色差过渡自然、建筑无明显拉伸 |
| DSM/DTM | 范围覆盖影像块；DTM 与地面高程量级一致；DSM 无大面积空洞 |
| 台账 | 中间产物（MD、TiePoints、Solution、SolutionPoints、FlightPath、Cloud、接缝线）单列，不计交付 |
