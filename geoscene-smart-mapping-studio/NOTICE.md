# NOTICE — 版权与声明

**版权所有 © 2026 易智瑞信息技术有限公司。保留所有权利。**

授权咨询、问题反馈与合规问询：**online@geoscene.cn**

本技能（`SKILL.md`、`assets/`、`scripts/`、`references/` 目录下的流程说明、页面模板、脚本与配套文档）由**易智瑞信息技术有限公司**开发完成。GeoScene 为易智瑞信息技术有限公司的**注册商标**。

---

## 一、使用范围

- 在易智瑞授权范围内，本技能可自由用于配合 GeoScene 产品开展数据上图、智能制图与专题图出图工作。
- **本技能包可按原样（未修改）再分发**，包括在企业内部技能库、组织私有源或本技能官方发布的渠道上架；再分发时须完整保留本 `NOTICE.md`、`assets/vendor/` 下的全部许可文件与版权声明，不得移除或修改。
- **不得将修改版对外分发或商业销售**，不得用于开发与本技能功能实质相同的产品，不得将本技能（含修改版）以自有名义发布。上述情形须取得易智瑞书面许可，申请请联系 **online@geoscene.cn**。
- **生成物（地图页面 HTML、PDF / 图片）的归属不因此受限制**，可自由使用与分发。但生成物以 base64 内嵌了原始数据，**该文件同时也是数据副本**——数据能否扩散由数据本身的权属决定，与本技能许可无关（见 §四）。

## 二、本技能不提供地图数据

**技能包内不含任何空间数据。** 全部内容均为文本文件：页面模板（`assets/studio.html`）、构建与服务脚本（`scripts/`）、流程文档（`references/`）、以 data URI 形式内联的品牌图标与样式示意缩略图（`assets/vendor/thumbs.js`），以及两个第三方 JavaScript 库（见 §三）。

- **无 shapefile / GeoJSON / CSV / KML / 瓦片 / 影像 / 地址库**等任何数据文件随包分发。
- 底图在**运行时**按 GeoScene Online 门户的公共底图条目加载（瓦片由天地图服务提供），不落在包内，也不构成数据分发；**包内不含任何天地图密钥**，服务地址与密钥由门户条目维护。
- 制图所用的业务数据**全部由使用者自行提供**，其来源、精度与使用/发布权限由使用者负责。

## 三、第三方资源声明

本技能包中下列资源为**第三方资源**，其著作权归**各自权利人**所有，**不在上述版权声明范围内**，使用与再分发须遵守其各自授权条款：

| 资源 | 路径 | 许可 / 状态 |
|:---|:---|:---|
| **jsPDF** 2.5.1 | `assets/vendor/jspdf.umd.min.js` | MIT 许可，Copyright © 2010-2021 James Hall、© 2015-2021 yWorks GmbH。原始 license banner 保留在文件头部 |
| **shp.min.js**（浏览器端 shapefile 解析。上游为 `shpjs` 6.2.0 单一 UMD bundle，内含 4 个组件：**shpjs** MIT、**proj4**（含 mgrs 模块）MIT、**parsedbf** MIT、**but-unzip** Apache-2.0） | `assets/vendor/shp.min.js` | 四个组件版权归各自权利人。随包 min 文件已剥离原始 license banner，**完整版权与许可声明见同目录 `shpjs-LICENSE.txt`；but-unzip 的 Apache-2.0 全文见同目录 `but-unzip-LICENSE.txt`**（两份文件须随包分发，不得删除） |
| **样式示意缩略图** 41 条（点 14 / 线 11 / 面 14 / 几何示意 2） | `assets/vendor/thumbs.js`（原图 500×150，压为 360×108 WebP data URI） | 取自 GeoScene 智能制图样式示例（`Simple/Color/Size/Type/Predominance/Relationship/DotDensity/HeatMap/…` 命名与官方示例一致），权利归易智瑞，随本技能按同一许可使用 |
| **GeoScene JS API 4.33** | 运行时从 `https://js.geoscene.cn/4.33/` 加载（`init.js` 与主题 `main.css`） | **不随包分发**，运行时按易智瑞产品许可使用 |
| **天地图底图与底图缩略图**（经 GeoScene Online 公共条目） | 运行时从 `https://www.geosceneonline.cn/geoscene/sharing/rest/content/items/…` 取底图定义、从 `https://{t0-t7}.tianditu.gov.cn/…` 取瓦片 | **不随包分发**，使用须遵守天地图服务条款（服务地址、配额与署名要求以服务方规定为准）。底图条目与其服务配置由易智瑞维护 |
| **KML 解析服务** | 运行时由 `KMLLayer` 转交 `https://www.geosceneonline.cn/geoscene/sharing/kml` | **不随包分发**，同上 |

- 页面使用的字体为**系统字体栈**（`-apple-system` / `Segoe UI` / `Microsoft YaHei` 等），未内嵌或分发任何第三方字体文件。
- `assets/studio.html` 内的品牌图标为本技能自制（data: URI 内联，无独立图片文件）。

> **第三方许可已随包附齐**：`shp.min.js` 是 `shpjs` 6.2.0 的打包产物，实际内含 shpjs、proj4、parsedbf（三者 MIT）与 but-unzip（**Apache-2.0**）。该 bundle 在压缩时剥离了 banner，因此在本目录全文附带两份声明——`shpjs-LICENSE.txt`（组件清单 + 三段 MIT 原文）与 `but-unzip-LICENSE.txt`（Apache-2.0 全文）。**再分发时两份文件均不得删除**；Apache-2.0 第 4(a) 条要求随分发提供许可副本，缺 `but-unzip-LICENSE.txt` 即不合规。`thumbs.js` 内缩略图为易智瑞自制样式示意，随本技能按同一许可使用。

## 四、数据与隐私

- 构建时用户数据**内嵌进生成的 HTML**，解析、建层与渲染全程在浏览器本地完成，**不上传任何服务器**，也不涉及服务端图层或数据入库。
- 因此**生成的 HTML 文件本身就是数据载体**：内含原始属性表与几何坐标。分发给第三方前须确认数据本身的分发权限。
- 运行时仍会向外发出两类请求：从 `js.geoscene.cn` 拉取 JS API、从 `geosceneonline.cn` 拉取底图瓦片（请求携带当前视图的瓦片行列号，即浏览范围）。**完全离线的内网环境需另行部署 SDK 与底图服务。**

## 五、地图合规提示

- 底图与境界线须使用国家批准的标准地图或经审核的数据源；**不得对底图做拉伸、裁切、变形处理**，不得擅自叠加未经审核的国界与境界线数据。
- 涉及国界与境界线的成图，须符合《中华人民共和国地图管理条例》及国家有关标准，**最终成图由使用者负责核验**。
- 公开使用（出版、公示、互联网发布）前，应按相应程序送审或取得审图号。

## 六、无担保

本技能按**现状**提供，不附带任何明示或默示担保，包括但不限于适销性、特定用途适用性与不侵权担保。因使用本技能或其生成物产生的任何直接或间接损失，易智瑞信息技术有限公司不承担责任。

## 七、联系我们

授权申请、使用问题、缺陷反馈与合规问询：**online@geoscene.cn**

反馈时请一并提供：技能版本（`SKILL.md` frontmatter 的 `version`）、GeoScene 产品与版本、浏览器版本，以及可复现的操作步骤或产物。

---

完整技术能力与使用方式见 `SKILL.md`；坐标系处理边界见 `references/crs.md`。
