# 坐标系处理

## 现状（重要）

模板里几何的 `spatialReference` **硬编码为 `{ wkid: 4326 }`**，`shpjs` 只解码不重投影。

| 数据坐标系 | 结果 |
|---|---|
| WGS84（4326 / GCS_WGS_1984） | ✅ 正常 |
| CGCS2000（4490） | ⚠️ 误差 <1 米，肉眼不可见 |
| **北京54 / 西安80 / 高斯-克吕格投影** | ❌ **完全错位**（坐标是米制 6~8 位数） |

已加的兜底：解析后检查 `unionExtent`，若 `|x|>180` 或 `|y|>90` 判定为投影坐标，弹提示告知用户先转坐标。

## 关键事实（技术支持确认）

1. **`shpjs` 不重投影** —— `.prj` 是投影坐标系时，解析结果就是米制原始坐标
2. **`SpatialReference.fromWKT()` 不存在**（4.33 无此 API）→ 只能维护 WKT → WKID 映射表
3. **客户端投影只支持 equation-based 转换，不支持 grid-based** —— 北京54/西安80 的高精度转换通常要格网，因此**纯前端做不了高精度**
4. 推荐流程：给几何设**源 SR** → `projection`/`operators` 投影到 view SR → 再序列化成 GeoJSON 走 `GeoJSONLayer(blob)`

## 处理路径

### 路径 A：地理坐标系（经纬度）

`.prj` 是 `GEOGCS[...]` → 直接读 WKID：

| .prj 特征 | WKID |
|---|---|
| `GCS_WGS_1984` / `WGS_1984` | 4326 |
| `GCS_China_Geodetic_Coordinate_System_2000` / `CGCS2000` | 4490 |
| `GCS_Beijing_1954` | 4214 |
| `GCS_Xian_1980` | 4610 |

按 WKID 设 `spatialReference` 即可，位置基本正确（北京54/西安80 无 datum 转换时误差几十到上百米，通常可接受）。

### 路径 B：投影坐标系（米制）

`.prj` 是 `PROJCS[...]` → 必须投影转换：

```js
// 1) 给几何设源 SR（示例：CGCS2000 3°带 39 带，中央经线 117E）
const srcSR = { wkid: 4548 };   // CGCS2000 / 3-degree Gauss-Kruger zone 39
const geoms = graphics.map(g => Object.assign({}, g, {
  geometry: Object.assign({}, g.geometry, { spatialReference: srcSR })
}));

// 2) 投影到目标 SR（view 的 SR）
await projection.load();
const projected = await projection.project(geoms, view.spatialReference);

// 3) 用投影后的几何建客户端图层（GeoJSONLayer，blob url）
```

**注意**：`projection` 模块 4.32 起弃用，新推荐 `operators/projectOperator`。

### 路径 C：无 .prj

弹窗让用户选坐标系，**关键是要选到「带号」**，不只是选「北京54 / 西安80」：

- 3° 带：带号 25~45（中央经线 75°E~135°E），WKID 2401~2442（北京54）
- 6° 带：带号 13~23

用坐标范围预判并预选：

```js
// 东坐标 6 位（如 39456789）→ 前两位是带号
// 东坐标 7 位（如 500000 + 带内偏移）→ 无带号，需问用户
```

## 遇到坐标系问题时的回答策略

| 用户情况 | 回答 |
|---|---|
| 数据是 WGS84 / CGCS2000 经纬度 | 直接用，无问题 |
| 数据是投影坐标（地图空白/错位） | 说明原因，建议用 GIS 软件转 WGS84 后再导入 |
| 问“能不能自动转换” | 如实说：**当前版本不自动重投影**；高精度转换（北京54/西安80）纯前端做不了 |
| 要求支持北京54 | 需要维护 WKT→WKID 映射表 + 提供带号选择；高精度要服务端 |

**不要承诺做不到的事。** 北京54/西安80 到 CGCS2000 的高精度转换依赖格网文件，纯浏览器端没有。

## 待验证

- `operators/projectOperator` 在 4.33 的实际调用方式（`projection` 已弃用）
- 各坐标系的 WKID 准确值（尤其 3° 带号与 WKID 的对应关系）
- 投影后序列化成 GeoJSON 的性能（10 万要素逐点投影 + 序列化都会慢）
