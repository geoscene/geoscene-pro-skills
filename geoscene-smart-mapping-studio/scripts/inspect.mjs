#!/usr/bin/env node
/**
 * 探查数据文件，输出字段与几何类型，供选择样式。
 *
 *   node inspect.mjs <数据文件>
 *
 * 支持：.zip(shapefile) / .csv / .geojson / .json
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error("用法：node inspect.mjs <数据文件>");
  process.exit(1);
}

const ext = path.extname(file).toLowerCase();
const bytes = fs.statSync(file).size;
const out = {
  file: path.basename(file),
  size: bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(bytes < 102400 ? 1 : 0) + " KB"
};

/* ---------- SHP 几何类型（读头部，不靠猜文件名） ---------- */
// .shp 文件头固定 100 字节，第 32 字节起是 4 字节小端整数 shapeType。
// 早期版本用 /point/i.test(文件名) 猜几何 —— 名为 beijing.shp 的点数据会被判成非点，
// 于是热力图永远不推荐；名为 xxx_point.shp 的面数据反过来会推荐热力图（点了必然失败）。
function shapeTypeName(t) {
  if (t === 0) return "Null";
  if (t === 1) return "Point";
  if (t === 11) return "PointZ";
  if (t === 21) return "PointM";
  if (t === 8) return "MultiPoint";
  if (t === 18) return "MultiPointZ";
  if (t === 28) return "MultiPointM";
  if (t === 3) return "Polyline";
  if (t === 13) return "PolylineZ";
  if (t === 23) return "PolylineM";
  if (t === 5) return "Polygon";
  if (t === 15) return "PolygonZ";
  if (t === 25) return "PolygonM";
  if (t === 31) return "MultiPatch";
  return null;
}

function readShpType(shpPath) {
  try {
    const fd = fs.openSync(shpPath, "r");
    const head = Buffer.alloc(36);
    fs.readSync(fd, head, 0, 36, 0);
    fs.closeSync(fd);
    if (head.readInt32BE(0) !== 9994) return null;   // 文件码，不是 9994 说明不是 shp
    return shapeTypeName(head.readInt32LE(32));
  } catch (e) {
    return null;
  }
}

// shp 头 offset 36 起是 Xmin/Ymin/Xmax/Ymax 四个 double —— 不用解析要素就能看出坐标量级：
// 经纬度数据 |x|≤180、|y|≤90；投影坐标是米，动辄几十万到几百万。
function readShpBBox(shpPath) {
  try {
    const fd = fs.openSync(shpPath, "r");
    const buf = Buffer.alloc(36);
    fs.readSync(fd, buf, 0, 36, 0);
    fs.closeSync(fd);
    if (buf.readInt32BE(0) !== 9994) return null;
    const fd2 = fs.openSync(shpPath, "r");
    const b = Buffer.alloc(32);
    fs.readSync(fd2, b, 0, 32, 36);
    fs.closeSync(fd2);
    return [b.readDoubleLE(0), b.readDoubleLE(8), b.readDoubleLE(16), b.readDoubleLE(24)];
  } catch (e) {
    return null;
  }
}

/* ---------- DBF 文本解码 ---------- */
// DBF 的字段名和 C 型值都没有编码声明：第 29 字节的 LDID 在中文数据里几乎都是 0x00，
// 不可靠。中文 shapefile 绝大多数是 GBK/GB18030，少数是 UTF-8。
// 这里统一「先按 UTF-8 严格解码，失败退 GB18030」，与页面端 injectDbfCpg 的探测口径一致。
// 为什么要一致：--fields 是按字段名精确匹配的，inspect 输出的名字和页面里的名字不一致，
// 样式会静默回落成单符号（用户看到的就是「说了上色，结果一片灰」）。
const utf8Strict = () => new TextDecoder("utf-8", { fatal: true });

function decodeDbfText(bytes) {
  // 字段名以 0x00 填充，值和名字都可能带尾部空格
  let end = bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === 0) { end = i; break; }
  }
  const b = bytes.subarray(0, end);
  if (!b.length) return "";
  // 每次新建解码器：fatal 模式抛错后不共享状态，避免一个坏字段影响后面的字段
  try { return utf8Strict().decode(b); } catch (e) { /* 不是合法 UTF-8，继续 */ }
  try { return new TextDecoder("gb18030").decode(b); } catch (e) { /* 无 gb18030 解码器，继续 */ }
  return Buffer.from(b).toString("latin1");   // 兜底：至少不抛错
}

/* ---------- DBF 字段解析 ---------- */
function parseDbf(buf) {
  if (buf.length < 32) return { fields: [], records: 0 };
  const records = buf.readUInt32LE(4);
  const headerLen = buf.readUInt16LE(8);
  const fields = [];
  let p = 32;
  while (p < headerLen - 1) {
    if (buf[p] === 0x0d) break;
    const name = decodeDbfText(buf.subarray(p, p + 11)).trim();
    const type = String.fromCharCode(buf[p + 11]);
    const len = buf[p + 16];
    const dec = buf[p + 17];
    if (name) fields.push({ name, type: dbfType(type), size: len, decimals: dec, rawType: type });
    p += 32;
  }

  // 全表扫一遍（超大表按步长抽）：① 检测「文本型数值」——DBF 常用 C 类型存数字（如 Total_deat="10"），
  // 页面会当成文本，用不了分级色彩/大小；② 统计每字段的取值范围与唯一值数。
  // 只看前 50 条会把「TYPE 有 0/1/2/3/4/5/8 七类」看成两类——类别判断、图例解释全跟着错。
  if (fields.length && records > 0 && headerLen + 1 < buf.length) {
    const CAP = 500;                            // 唯一值统计上限，防止高基数列吃内存
    const stride = Math.max(1, Math.ceil(records / 300000));
    const sets = fields.map(() => new Set());
    const range = fields.map(() => ({ min: Infinity, max: -Infinity }));
    let q = headerLen;                          // 指向第一条记录的删除标记
    let sampledRows = 0;
    for (let r = 0; r < records; r++) {
      const deleted = buf[q] === 0x2a;          // '*' = 已删除记录
      q += 1;
      const keep = !deleted && r % stride === 0;
      fields.forEach((f, i) => {
        const raw = decodeDbfText(buf.subarray(q, q + f.size)).trim();
        q += f.size;
        if (!keep) return;
        const s = sets[i];
        if (s.size < CAP || s.has(raw)) s.add(raw);
        const num = raw === "" ? NaN : Number(raw);
        if (isFinite(num)) {
          const g = range[i];
          if (num < g.min) g.min = num;
          if (num > g.max) g.max = num;
        }
        if (r === 0) {
          if (f.type === "text" && raw !== "") {
            const num2 = Number(raw.replace(/,/g, ""));
            if (!isNaN(num2) && raw.replace(/[\s,.\-+eE0-9]/g, "") === "") {
              f.looksNumeric = true;
              f.sampleValue = raw;
            } else {
              f.sampleValue = raw.slice(0, 20);
            }
          } else if (f.type !== "text") {
            f.sampleValue = raw.slice(0, 20);
          }
        }
      });
      if (keep) sampledRows++;
    }
    fields.forEach((f, i) => {
      f.distinct = sets[i].size;
      if (sets[i].size >= CAP) f.distinctCapped = true;
      const g = range[i];
      if (isFinite(g.min)) { f.min = g.min; f.max = g.max; }
    });
    const n = fields.filter((f) => f.looksNumeric).map((f) => f.name);
    return { fields, records, sampled: sampledRows, numericAsText: n };
  }

  return { fields, records };
}

function dbfType(t) {
  if ("NF".includes(t)) return "number";
  if (t === "D") return "date";
  if (t === "L") return "boolean";
  return "text";
}

/* ---------- CSV 表头 ---------- */
function decodeText(buf) {
  // CSV 常见 GBK 编码：先按 UTF-8 读，出现替换字符则回退 GBK
  let t = buf.toString("utf8");
  if (t.indexOf("\uFFFD") >= 0) {
    try { t = new TextDecoder("gbk", { fatal: false }).decode(buf); } catch (e) { /* 无 GBK 支持时保持原样 */ }
  }
  return t.replace(/^\uFEFF/, "");
}

function parseCsv(buf) {
  const text = decodeText(buf);
  const firstLine = text.split(/\r?\n/)[0] || "";
  const delim = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? "\t" : ",";
  const header = firstLine.split(delim).map((s) => s.trim().replace(/^"|"$/g, ""));
  // 取前 50 行做统计：既要判断列类型，也要判断「是不是全表同值」
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const rows = lines.slice(1, 51).map((l) => l.split(delim));
  const fields = header.map((h, i) => {
    const vals = rows.map((r) => (r[i] || "").replace(/^"|"$/g, ""));
    const v = vals[0] || "";
    const isNum = v !== "" && !isNaN(Number(v)) && vals.every((x) => x === "" || !isNaN(Number(x)));
    const nums = vals.map(Number).filter((n) => isFinite(n));
    return {
      name: h, type: isNum ? "number" : "text", sampleValue: v.slice(0, 18),
      distinct: new Set(vals).size,
      ...(nums.length ? { min: Math.min(...nums), max: Math.max(...nums) } : {})
    };
  });
  // 全表统计（范围 + 唯一值数）：只看前 50 行会把「震级 2.5–8.3」说成「2.5–5.6」，
  // 也会把「TYPE 有 7 类」看成「2 类」——之后跟用户讲数据、解释图例全对不上。
  const CAP = 500;
  const stride = Math.max(1, Math.ceil((lines.length - 1) / 300000));
  const sets = fields.map(() => new Set());
  const lo = fields.map(() => Infinity);
  const hi = fields.map(() => -Infinity);
  for (let r = 1; r < lines.length; r += stride) {
    const cells = lines[r].split(delim);
    for (let i = 0; i < fields.length; i++) {
      const raw = (cells[i] || "").replace(/^"|"$/g, "").trim();
      if (sets[i].size < CAP || sets[i].has(raw)) sets[i].add(raw);
      const x = Number(raw);
      if (raw !== "" && isFinite(x)) {
        if (x < lo[i]) lo[i] = x;
        if (x > hi[i]) hi[i] = x;
      }
    }
  }
  fields.forEach((f, i) => {
    f.distinct = sets[i].size;
    if (sets[i].size >= CAP) f.distinctCapped = true;
    if (f.type === "number" && isFinite(lo[i])) { f.min = lo[i]; f.max = hi[i]; }
  });
  // CSV 只有经纬度列，画出来必然是点（否则热力图、类型和大小这类点样式永远不推荐）
  const hasLat = header.some((h) => /^(lat|latitude|纬度|y|ycoord)$/i.test(h));
  const hasLon = header.some((h) => /^(lon|lng|longitude|经度|x|xcoord)$/i.test(h));
  return {
    fields, records: lines.length - 1, sampled: rows.length,
    geomTypes: hasLat && hasLon ? ["Point"] : undefined
  };
}

/* ---------- GeoJSON ---------- */
function parseGeoJson(buf) {
  const g = JSON.parse(buf.toString("utf8"));
  const feats = g.features || (g.type === "Feature" ? [g] : []);
  const props = feats[0] && feats[0].properties ? feats[0].properties : {};
  const fields = Object.entries(props).map(([k, v]) => ({
    name: k, type: typeof v === "number" ? "number" : "text",
    sampleValue: String(v == null ? "" : v).slice(0, 18)
  }));
  // 全表统计：范围 + 唯一值数（唯一值上限 500，要素很多时按步长抽）
  const CAP = 500;
  const stride = Math.max(1, Math.ceil(feats.length / 300000));
  const sets = fields.map(() => new Set());
  const lo = fields.map(() => Infinity);
  const hi = fields.map(() => -Infinity);
  for (let r = 0; r < feats.length; r += stride) {
    const pr = feats[r].properties || {};
    fields.forEach((f, i) => {
      const raw = String(pr[f.name] == null ? "" : pr[f.name]).trim();
      if (sets[i].size < CAP || sets[i].has(raw)) sets[i].add(raw);
      const x = Number(raw);
      if (raw !== "" && isFinite(x)) {
        if (x < lo[i]) lo[i] = x;
        if (x > hi[i]) hi[i] = x;
      }
    });
  }
  fields.forEach((f, i) => {
    f.distinct = sets[i].size;
    if (sets[i].size >= CAP) f.distinctCapped = true;
    if (f.type === "number" && isFinite(lo[i])) { f.min = lo[i]; f.max = hi[i]; }
  });
  const geoms = [...new Set(feats.map((f) => f.geometry && f.geometry.type).filter(Boolean))];
  return { fields, records: feats.length, sampled: feats.length, geomTypes: geoms };
}

try {
  // 0 字节文件：任何格式都没有可解析的东西。提前拦掉，免得后面按格式各报一句误导的话
  // （.kml 会走到「只认扩展名」那条分支，照常返回 kind，等于什么都没说）。
  if (bytes === 0) {
    out.error = "数据文件是空的（0 字节）";
    out.hint = "确认上传/拷贝是否完整；空文件、占位文件换真实数据再探查";
  } else if (ext === ".csv" || ext === ".tsv" || ext === ".txt") {
    const r = parseCsv(fs.readFileSync(file));
    Object.assign(out, r, { kind: "CSV" });
    // CSV 的几何完全靠经纬度列推断，没有就画不出任何要素。
    // 必须报错而不是照常推荐样式 —— 否则调用方会以为「数据没问题，只是样式没选对」。
    if (!r.geomTypes) {
      out.error = "CSV 未找到经纬度列，无法出图";
      out.hint = "可用列名：lat/latitude/纬度/y/ycoord + lon/lng/longitude/经度/x/xcoord；"
        + "只有地址文本的表格需先做地理编码再上图";
    } else if (!r.records) {
      // 表头有经纬度列、但一行数据都没有：geom 判得出来，图却画不出来。
      // 只查经纬度列会漏掉这一类（build.mjs 那边同样单独拦）。
      out.error = "CSV 只有表头、没有数据行";
      out.hint = "换有记录的文件；空模板不要喂给制图";
    }
  } else if (ext === ".geojson" || ext === ".json") {
    const r = parseGeoJson(fs.readFileSync(file));
    Object.assign(out, r, { kind: "GeoJSON" });
    // 没有要素 = 画不出任何东西，推荐样式只会误导（推荐了也画不出来）
    if (!r.records) {
      out.error = "GeoJSON 里没有要素（features 为空）";
      out.hint = "检查数据是否被过滤空了；空数据不要喂给制图";
    }
  } else if (ext === ".zip") {
    const list = execFileSync("unzip", ["-l", path.resolve(file)], { encoding: "utf8" });
    if (!/\.dbf\s*$/im.test(list)) throw new Error("压缩包里没有 .dbf");
    const tmpDir = path.join(os.tmpdir(), "inspect-" + Date.now());
    fs.mkdirSync(tmpDir, { recursive: true });
    // 不能按 unzip -l 里读到的名字精确提取：Windows 资源管理器打的包用的是 GBK 文件名、
    // 没置 UTF-8 标记，读出来是乱码，回填给 unzip 必然对不上（中文名 shapefile 全挂在这）。
    // 按扩展名通配提取，再从目录里认文件。
    for (const pat of ["*.dbf", "*.shp", "*.prj"]) {
      // cwd 必须指向这个空目录：Git Bash 的 unzip 会先用当前目录展开通配符，
      // 在 /tmp 下跑就会拿 /tmp 里的 cn.dbf 之类去匹配，白忙一场。
      try { execFileSync("unzip", ["-o", "-j", path.resolve(file), pat, "-d", tmpDir], { stdio: "ignore", cwd: tmpDir }); }
      catch (e) { /* 这类文件不存在，跳过 */ }
    }
    const pick = (e) => fs.readdirSync(tmpDir).find((f) => new RegExp("\\." + e + "$", "i").test(f)) || null;
    // 通配符匹配不到（压缩包把文件放在子目录里时 unzip 的 * 不跨目录）→ 整包解出来再认
    if (!pick("dbf")) {
      try { execFileSync("unzip", ["-o", "-j", path.resolve(file), "-d", tmpDir], { stdio: "ignore", cwd: tmpDir }); }
      catch (e) { /* 解不出来就按下面的报错走 */ }
    }
    const dbfFile = pick("dbf");
    if (!dbfFile) throw new Error("压缩包里没有 .dbf");
    const shpFile = pick("shp");
    const prjFile = pick("prj");
    const dbf = parseDbf(fs.readFileSync(path.join(tmpDir, dbfFile)));
    const geom = shpFile ? readShpType(path.join(tmpDir, shpFile)) : null;
    const bbox = shpFile ? readShpBBox(path.join(tmpDir, shpFile)) : null;

    // .prj 提前判坐标系：投影坐标（PROJCS）在页面里必然错位，早说比让用户看到空图强
    let prjKind = null;
    let prjHead = null;
    if (prjFile) {
      try {
        const wkt = fs.readFileSync(path.join(tmpDir, prjFile), "utf8").trim();
        prjHead = wkt.slice(0, 120);
        prjKind = /^PROJCS|^PROJCRS/i.test(wkt) ? "projected" : /^GEOGCS|^GEOGCRS/i.test(wkt) ? "geographic" : null;
      } catch (e) { /* .prj 读不了就当没有 */ }
    }
    try {
      fs.readdirSync(tmpDir).forEach((f) => fs.unlinkSync(path.join(tmpDir, f)));
      fs.rmdirSync(tmpDir);
    } catch (e) { /* 临时文件清理失败不影响结果 */ }

    Object.assign(out, dbf, {
      kind: "Shapefile",
      shp: shpFile,
      shapeType: geom || undefined,
      geomTypes: geom ? [geom] : undefined,
      prjKind: prjKind || undefined,
      prjHead: prjHead || undefined,
      bbox: bbox ? bbox.map((v) => Math.round(v * 1e6) / 1e6) : undefined
    });
    // 无 .prj + 坐标量级是米 → 这张图必然空白，且用户完全无从自查（地图空白、图层却"可见"）。
    // 只认「压根没有 .prj」这一种：有 .prj 却对不上的情况极其少见，硬判会误伤。
    const looksProjected = bbox &&
      (Math.abs(bbox[0]) > 180 || Math.abs(bbox[2]) > 180 || Math.abs(bbox[1]) > 90 || Math.abs(bbox[3]) > 90);
    if (looksProjected && !prjKind) {
      out.error = "坐标是投影坐标（米制），但压缩包里没有 .prj，页面无法转成经纬度";
      out.hint = "要素会被画到地图外，打开就是一张空白图。补上 .prj（PROJCS 定义），"
        + "或先用 GIS 投影到 CGCS2000/WGS84 经纬度再上图。当前范围约 ["
        + bbox.map((v) => Math.round(v)).join(", ") + "]";
    }
    if (prjKind === "projected") {
      // 实测（兰伯特 China_Lambert_Conformal_Conic、UTM）页面会用 proj4 按 .prj 自动转到经纬度，
      // 要素位置正确。早先这里写「会整体错位」是错的，会让人白白去转一遍数据。
      // 但 proj4 的投影定义有覆盖边界，不认识的 WKT 会转失败 —— 所以说清楚「通常能转、错了怎么办」。
      out.crsWarning = "投影坐标系（.prj 是 PROJCS）：页面会按 .prj 自动转到经纬度，UTM / 兰伯特 / 墨卡托这类常见投影正常；"
        + "若页面上要素明显错位或不见，说明这套投影定义不认识，先转成 CGCS2000/WGS84 经纬度再上图";
    }
  } else if (ext === ".kml" || ext === ".kmz") {
    Object.assign(out, { kind: ext === ".kmz" ? "KMZ" : "KML", note: "KML 的字段在 <ExtendedData> 里，可直接生成页面查看" });
    // .kml 是纯文本，顺手数一下 <Placemark> 就能判断「有没有要素」，成本近乎为零。
    // 只认扩展名会让空 KML、纯样式 KML 也照常通过 —— 构建出一个白屏页面，用户以为技能坏了。
    // .kmz 是 zip 容器，node 端不解包（解包在浏览器里），这条判据只覆盖 .kml。
    if (ext === ".kml") {
      const text = fs.readFileSync(file, "utf8");
      const n = (text.match(/<Placemark[\s>]/gi) || []).length;
      if (!n) {
        out.error = "KML 里没有任何 <Placemark> 要素";
        out.hint = "纯样式/图层 KML（Document 里只有 Style、Folder）不含要素，不能上图";
      } else {
        out.placemarks = n;
      }
    }
  } else if (/^\.(xlsx|xls|xlsm|xlsb)$/.test(ext)) {
    // xlsx 是 zip 容器，会被当成 shapefile 解包 —— 解出 0 个图层、页面却是空白地图，
    // 而且 inspect 原来还会照常推荐一套「画不出来」的样式。这里直接判死。
    Object.assign(out, {
      kind: "Excel",
      error: "Excel 文件不能直接解析上图",
      hint: "先另存为 CSV（UTF-8）再跑：第一行是表头，且要有经纬度列"
        + "（lat/latitude/纬度 + lon/lng/longitude/经度）；多工作表只能导出一张",
    });
  } else {
    Object.assign(out, { kind: "未知", note: "支持 .zip/.csv/.geojson/.kml/.kmz" });
  }
} catch (e) {
  out.error = e.message;
}

/* ---------- 样式预测器 ----------
 * 规则与页面里的 style-predictor 同一套（assets/studio.html → predictStyleKeys），
 * 页面按「当前勾选的字段」逐次算，这里把常见字段组合各算一遍再合并去重，
 * 所以输出的是「这份数据一共能做哪些样式」，比 styles.md 的官方速查表（一次只给一个）多。
 * 顺序即页面卡片顺序，第一行是首选。
 */
const STYLE_ORDER = [
  "color", "size", "colorsize", "ratio",
  "predominance", "predominanceSize", "pieChart", "pieChartSize",
  "relationship", "relationshipSize", "type", "typesize",
  "density", "heatmap", "simple"
];
const STYLE_TITLE = {
  color: "计数和数量(颜色)", size: "计数和数量(大小)", colorsize: "颜色和大小",
  ratio: "比较 A 与 B", predominance: "主要类别", predominanceSize: "主要类别和大小",
  pieChart: "图表", pieChartSize: "图表和大小",
  relationship: "关系", relationshipSize: "关系和大小",
  type: "类型(唯一值符号)", typesize: "类型和大小",
  density: "点密度", heatmap: "热点图", simple: "位置(单一符号)"
};
// 保留旧口径作兜底（读不到字段时 fallback），正文解释走 FIELD_WHY——带字段名的小白话，
// 用户初次接触 GIS 也看得懂（「比较 A 与 B」这种官方名单独出现没人懂）。
const STYLE_WHY = {
  color: "1 个数值 → 分级配色，看哪里多哪里少（最通用）",
  size: "1 个数值 → 用符号大小表达量级",
  colorsize: "2 个数值 → 颜色和大小同时表达",
  ratio: "2 个数值 → 看两者的比值/对比",
  predominance: "2–10 个同单位数值 → 看每个要素的主导项",
  predominanceSize: "2–10 个同单位数值 → 主导项 + 总量大小",
  pieChart: "2–10 个同单位数值 → 看构成占比（仅点/面）",
  pieChartSize: "2–10 个同单位数值 → 构成占比 + 总量大小（仅点/面）",
  relationship: "2 个数值 → 3×3 九宫格看是否同高同低",
  relationshipSize: "3 个数值 → 关系和大小",
  type: "1 个类别 → 按类别配色",
  typesize: "1 类别 + 1 数值 → 配色并分大小",
  density: "面 + 计数字段 → 点密度（需同测量单位）",
  heatmap: "点数据 → 看聚集趋势",
  simple: "只看位置"
};
const FIELD_WHY = {
  color: (f) => `颜色深浅看 ${f[0]}：颜色越深值越大，哪里高哪里低一眼看出`,
  size: (f) => `点的大小看 ${f[0]}：值越大点越大`,
  colorsize: (f) => `颜色深浅看 ${f[0]}，大小看 ${f[1]}：两个指标一起看`,
  ratio: (f) => `颜色看 ${f[0]} 相对 ${f[1]} 的高低：两者接近还是悬殊，一眼分清`,
  predominance: (f) => `每个要素按 ${f.join("、")} 里最大的那个上色：看谁占主导`,
  predominanceSize: (f) => `颜色看 ${f.join("、")} 里谁占主导，大小看加起来的总量`,
  pieChart: (f) => `每个要素画一张小饼图：看 ${f.join("、")} 各占多少`,
  pieChartSize: (f) => `小饼图看 ${f.join("、")} 的构成占比，饼的大小看总量`,
  relationship: (f) => `${f[0]} 和 ${f[1]} 各分高/中/低三档交叉配色：两个都高还是一高一低，一眼分开`,
  relationshipSize: (f) => `${f[0]} 和 ${f[1]} 分档交叉配色，点的大小看 ${f[2]}`,
  type: (f) => `${f[0]} 的每种取值给一种颜色：看各类别在哪扎堆`,
  typesize: (f) => `颜色按 ${f[0]} 分类别，大小看 ${f[1]}`,
  density: (f) => `每个面里撒小点：点越密，${f[0]} 越大（字段单位要一致）`,
  heatmap: (f) => `不画单个点，渲染成热度：${f[0]} 在哪里扎堆一眼看出`,
  simple: () => "所有要素用同一个符号，只看位置分布"
};
const whyFor = (k, fields) =>
  FIELD_WHY[k]
    ? (fields && fields.length ? FIELD_WHY[k](fields) : FIELD_WHY[k]())
    : STYLE_WHY[k];
// 注意：页面在 f==1 时也会出「颜色和大小」卡片，实际用不了，所以候选字段由 pickFields 统一给

function predictKeys(geom, types) {
  const f = types.length;
  const nc = types.filter((t) => t === "number").length;
  const h = types.indexOf("text") >= 0;
  const isPolygon = geom === "polygon";
  const isPoint = geom === "point";
  const chartGeo = isPoint || isPolygon;

  const hit = {
    simple: true,
    color: f === 1 && !h,
    size: f === 1 && !h,
    colorsize: (f === 1 || f === 2) && !h,
    ratio: f === 2 && !h,
    relationship: f === 2 && !h,
    relationshipSize: f === 3 && nc >= 2,
    predominance: f > 1 && f <= 10 && !h,
    predominanceSize: f > 1 && !h,
    pieChart: f > 1 && f <= 10 && chartGeo && !h,
    pieChartSize: f > 1 && chartGeo && !h,
    type: f === 1,
    typesize: f === 2 && nc >= 1,
    density: f > 0 && f <= 8 && isPolygon && !h,
    heatmap: isPoint && f <= 1 && !h
  };
  if (f === 0) return isPoint ? ["simple", "heatmap"] : ["simple"];
  return STYLE_ORDER.filter((k) => hit[k]);
}

function recommend(o) {
  const f = o.fields || [];
  if (o.error) return null;

  // 排除坐标字段与编码字段：经纬度不是「指标」，不能拿来分级/做饼图
  const isCoord = (n) => /^(x|y|lat|lon|lng|latitude|longitude|经度|纬度|坐标|the_geom|center|centre|centroid|中心点|几何中心)$/i.test(n)
    || /^(lat|lon|lng)/i.test(n) || /(latitude|longitude|centroid|_center$|_centre$)/i.test(n);
  // 值本身就是「[116.4,39.9]」这种坐标串（天地图数据常把 center/centroid 存成文本）
  const isCoordValue = (x) => /^\[?\s*-?\d{1,3}\.\d{2,}\s*,\s*-?\d{1,3}\.\d{2,}/.test(String(x.sampleValue || ""));
  const isCode = (n) => /^(code|id|oid|adcode|__oid)$/i.test(n) || /(code|编号|代码|编码)/i.test(n)
    || /(_id$|_code$|_no$|^no$|_uuid$|guid$)/i.test(String(n));
  // 时间分量不是「指标」：年份、月份、日期、起止时间不能拿来分级/做饼图。
  // 只认「整个字段名就是时间」或「时间 + 数字」，否则 years_of_education（受教育年限）会被误杀。
  const isTime = (n) => {
    const s = String(n).toLowerCase().trim();
    if (/^(年|月|日|年份|月份|日期|时间|年度)$/.test(n)) return true;
    if (/^(year|yr|month|mon|day|date|time)([_\-\s]?\d{2,4})?$/.test(s)) return true;
    if (/^(start|end|begin|finish|began|ended)[_\-\s]?(date|time|year|month|day)?$/.test(s)) return true;
    return false;
  };
  // 系统 / 几何派生字段：FID_、OBJECTID、Shape_Length 之类是软件加的，不是业务指标；
  // subFeature 是数据源给的「子要素个数」，同样不是业务指标；
  // FNODE_/TNODE_/LPOLY_/RPOLY_ 是 ArcInfo coverage 的拓扑编号（起点节点、左多边形），
  // 拿着它们上色，出来就是一张「按拓扑编号着色」的图。
  // 拿它们做专题图，出来的通常是一张「按要素编号着色」的图，没有任何含义。
  // 地理处理产物字段：Intersect/Union/Near/Join 等工具生成的关系 FID，指向另一图层的要素编号，
  // 不是业务指标（实测 treePoint 首选曾错配 ORIG_FID 上色）。按名单识别零误报。
  const isGpFid = (n) => /^(orig_?fid|target_?fid|near_?fid|join_?fid|in_?fid|out_?fid)$/i.test(n);
  const isSys = (n) => isGpFid(n) || /^(fid_?\d*|fid$|objectid_?\d*|oid_?\d*|gid|__oid|geom|geometry|shape|shape_\w+|shapeleng|shapearea)$/i.test(n)
    || /^sub_?features?$/i.test(n)
    || /^(fnode_?\d*|tnode_?\d*|lpoly_?\d*|rpoly_?\d*|node_?\d*|edge_?\d*|left_?fid|right_?fid)$/i.test(n);
  // 全要素同值的字段（FID_ 全 0、subFeature 全 "A"）：做分级/饼图只会得到一张单色图
  // distinct 现在是全表（或按步长抽样）的唯一值数，判断阈值一律按要素总数算
  const records = o.records || 0;
  const isConst = (x) => records >= 5 && x.distinct === 1;

  const ignored = [];
  // 几何派生字段：LENGTH / AREA 这类是软件按几何算的，经纬度数据里单位还是「度」。
  // shp 里常与 SHAPE_Leng / Shape_Area 并存且数值几乎相同——拿它上色，图例是 0.004~1.03 这种数字，
  // 用户既看不懂也不知道是度还是米。判据：名字像几何量 + （跟系统几何字段数值接近，或地理坐标下值很小）。
  const sysGeo = f.filter((x) => /^(shape_\w+|shapeleng|shapearea)$/i.test(x.name) && x.min != null && x.max != null);
  const near = (a, b) => (a === 0 && b === 0) || Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-12) < 0.05;
  const isGeoDerived = (x) => {
    if (x.type !== "number" || !/(length|len|area|perimeter|_dist|shape_?len)/i.test(String(x.name))) return false;
    if (x.min == null || x.max == null) return false;
    if (sysGeo.some((g) => near(x.min, g.min) && near(x.max, g.max))) return true;
    const geographic = o.prjKind === "geographic" || (o.geomTypes || []).length === 0;
    return geographic && Math.abs(x.max) < 10 && Math.abs(x.min) < 10;
  };
  // 连续整数编号（RIVER_ = 1,2,3…50，采样里几乎每条不同、且铺满 [min,max]）：
  // 是序号不是指标。用来分级会得到一张「按编号着色」的图；当类别又会是几十种颜色。
  const isSeq = (x) => {
    if (x.type !== "number" || x.min == null || x.max == null) return false;
    if (!Number.isInteger(x.min) || !Number.isInteger(x.max) || x.max <= x.min) return false;
    const span = x.max - x.min + 1;
    const dense = x.distinctCapped || (x.distinct || 0) >= Math.min(records, 500) * 0.9;
    return records >= 10 && dense && span <= Math.max(records * 1.3, 20);
  };
  const why = (x, allowCode) => {
    if (isCoord(x.name) || isCoordValue(x)) return "坐标字段";
    if (isTime(x.name)) return "时间分量";
    if (isGpFid(x.name)) return "地理处理产物字段（工具生成的 FID 关联），不是业务指标";
    if (isSys(x.name)) return "系统/几何字段";
    if (isGeoDerived(x)) return "几何派生字段（度/平方度单位，或与 SHAPE_* 重复），不是业务指标";
    if (isSeq(x)) return "连续编号（序号/ID，不是可比较的指标）";
    if (isConst(x)) return "全部要素同值";
    if (!allowCode && isCode(x.name)) return "编码字段（按类别用，不做数值分级）";
    return null;
  };

  // 数值型但只取几个值的字段（TYPE=1/2、等级、状态码）：是类别，不该拿去做数值分级。
  // 要求采样够多，否则两行的小表里「人口」也会被当成类别。
  const isNumCat = (x) => x.type === "number" && !why(x, false)
    && records >= 20 && (x.distinct || 99) <= Math.min(12, records * 0.3);

  const nums = f.filter((x) => x.type === "number" && !why(x, false) && !isNumCat(x));
  const cats = f.filter((x) => (x.type === "text" && !x.looksNumeric && x.name !== "__OID" && !why(x, true)) || isNumCat(x));
  f.forEach((x) => {
    const w = why(x, true);
    if (w) { ignored.push({ name: x.name, why: w }); return; }
    // 编码字段会「两头都不进」：nums 按 why(x,false) 把它排除，cats 又要 !why(x,true) / !looksNumeric
    // 才收——不补这一句，adcode 这类字段在输出里彻底消失，用户以为字段丢了。
    if (!isCode(x.name)) return;
    const inCats = (x.type === "text" && !x.looksNumeric && x.name !== "__OID") || isNumCat(x);
    const inNums = x.type === "number" && !isNumCat(x) && !why(x, false);
    if (inCats || inNums) return;
    ignored.push({ name: x.name, why: "编码字段（可作类别，不可作数值分级）" });
  });

  // 几何：优先 geomTypes（shp 头 / GeoJSON / CSV 经纬度）；读不到就记 unknown，别当成面（会误推点密度）
  const geoms = o.geomTypes || [];
  let geom = "unknown";
  if (geoms.length && geoms.every((g) => /Point/i.test(g))) geom = "point";
  else if (geoms.length && /Line/i.test(geoms[0])) geom = "polyline";
  else if (geoms.length) geom = "polygon";
  else if (/point/i.test(o.shp || "")) geom = "point";

  // 主指标优先：先分三档（业务指标 / 普通数值 / 质量参数），同档再按量级从大到小。
  // 只按量级排会把震级（2.5–5.6）压到「台站方位角空隙 gap（0–316）」后面，首选就变成了按 gap 着色。
  const isMetric = (n) => /(mag|magnitude|震级|pop|population|人口|gdp|depth|深度|amount|金额|value|price|价格|area|面积|count|数量|total|产量|output|score|评分|length|长度|height|高度)/i.test(String(n));
  const isQuality = (n) => /^(gap|dmin|rms|err|error|std|stdev|sigma|residual|azimuth|azm|qual|quality|precision|flag|status|version|numphase|nst|nphase|station)/i.test(String(n).toLowerCase())
    || /(_err$|_error$|_std$|_sigma$|_resid$|quality|precision)/i.test(String(n).toLowerCase());
  const magOf = (x) => {
    const m = Math.abs(Number(x.max != null ? x.max : x.sampleValue));
    return isFinite(m) && m > 0 ? Math.floor(Math.log10(m)) : 0;
  };
  const rankOf = (n) => (isQuality(n) ? 2 : isMetric(n) ? 0 : 1);
  nums.sort((a, b) => rankOf(a.name) - rankOf(b.name) || magOf(b) - magOf(a));
  // 质量参数不排除（有人就是要画 rms 分布），但要单独提一句：它们是定位精度指标，不是业务量
  const qualityFields = nums.filter((x) => isQuality(x.name)).map((x) => x.name);

  const typeOf = (n) => (nums.some((x) => x.name === n) ? "number" : "text");
  const nNames = nums.map((x) => x.name);
  // 同类字段：名字前缀相同且量级相同 → 同一测量单位的一组（age0_14 / age15_59 / ageover60，pop2020 / pop2010）
  const familyOf = (n) => String(n).toLowerCase().replace(/[^a-z\u4e00-\u9fa5]+/g, "").slice(0, 3);
  const groups = new Map();
  nums.forEach((x) => {
    const k = familyOf(x.name) + "|" + magOf(x);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x.name);
  });
  // 与首个字段同类的一组字段（没有同类就用后面的字段补）
  const pairOf = (count) => {
    const out = [nNames[0], ...(groups.get(familyOf(nNames[0]) + "|" + magOf(nums[0])) || []).filter((n) => n !== nNames[0])];
    nNames.forEach((n) => { if (out.length < count && !out.includes(n)) out.push(n); });
    return out.slice(0, count);
  };
  // 成员最多的一组（≥minCount），用于「主要类别 / 图表」这类要看构成占比的样式。
  // 名字分不出类时退一步按量级分（同量级 ≈ 同单位），再不行就不推荐——
  // 「主要类别」把 depth(126)、mag(5.6)、gap(316) 凑成饼图，是没法读的。
  const biggestGroup = (minCount) => {
    const byFamily = [...groups.values()].filter((g) => g.length >= minCount).sort((a, b) => b.length - a.length)[0];
    if (byFamily) return byFamily;
    const byMag = new Map();
    nums.forEach((x) => {
      const k = magOf(x);
      if (!byMag.has(k)) byMag.set(k, []);
      byMag.get(k).push(x.name);
    });
    return [...byMag.values()].filter((g) => g.length >= minCount).sort((a, b) => b.length - a.length)[0] || null;
  };

  // 类别字段排序：取值越少越像「分类」，名称/地址类字段（每条都不同）排到最后——
  // 否则「类型和大小」会优先拿 name 去配色，出来是 10 种颜色而不是 2 类
  const isLabel = (n) => /^(name|名称|地名|标题|title|addr|address|地址|描述|desc|remark|备注)$/i.test(n);
  // 采样里几乎每条都不同（place "177km NNE of Fais" 这类描述）：当类别用会得到一图几十种颜色
  const isUniqueText = (x) => records >= 20 && (x.distinctCapped || (x.distinct || 0) >= records * 0.9);
  const catWeight = (x) => (isLabel(x.name) || isUniqueText(x) ? 1000 : 0) + (x.distinct || 0);
  const cNames = [...cats].sort((a, b) => catWeight(a) - catWeight(b)).map((x) => x.name);

  // 每种样式该配哪几个字段（不靠「先到先得」，否则 type 会被配成数值字段、点了必然失败）
  const pickFields = (style) => {
    if (style === "simple") return [];
    if (style === "type") return cNames.length ? [cNames[0]] : null;
    if (style === "typesize") return cNames.length && nNames.length ? [cNames[0], nNames[0]] : null;
    if (style === "heatmap") return nNames.slice(0, 1);
    if (style === "colorsize" || style === "ratio" || style === "relationship") {
      return nNames.length >= 2 ? pairOf(2) : null;
    }
    if (style === "relationshipSize") return nNames.length >= 3 ? pairOf(3) : null;
    if (style === "predominance" || style === "predominanceSize" || style === "pieChart" || style === "pieChartSize") {
      if (nNames.length < 2) return null;
      const g = biggestGroup(3);
      return g ? g.slice(0, 6) : null;
    }
    return nNames.length ? [nNames[0]] : [];      // color / size / density
  };

  // 枚举常见字段组合，求「这份数据一共能出哪些样式」的并集
  const combos = [];
  const push = (names) => { if (names.length) combos.push(names); };
  push(nNames.concat(cNames));
  if (nNames.length) push([nNames[0]]);
  if (nNames.length > 1) push(nNames.slice(0, 2));
  if (nNames.length > 2) push(nNames.slice(0, 3));
  if (nNames.length > 3) push(nNames.slice(0, 4));
  if (cNames.length) push([cNames[0]]);
  if (cNames.length && nNames.length) push([cNames[0], nNames[0]]);

  const avail = new Set();
  combos.forEach((names) => {
    predictKeys(geom, names.map(typeOf)).forEach((k) => avail.add(k));
  });

  const rows = [];
  STYLE_ORDER.forEach((k) => {
    if (!avail.has(k)) return;
    const fields = pickFields(k);
    if (fields === null) return;
    const row = { style: k, title: STYLE_TITLE[k], why: whyFor(k, fields) };
    if (fields.length) row.fields = fields;
    rows.push(row);
  });
  // 读不到字段（KML、Excel 等）：只能按位置出图
  if (!rows.length) {
    const only = {
      geom,
      rows: [{ style: "simple", title: STYLE_TITLE.simple, why: whyFor("simple"), preferred: true }],
      note: "没有可用的数值或类别字段，只能按位置显示；KML/Excel 的字段请在页面的字段面板里看。"
    };
    if (ignored.length) only.ignored = ignored;
    return only;
  }

  // 首选：用满字段、且不依赖「同测量单位」的那个（与官方速查表的默认判断一致）。
  // 面要素例外：优先「分级色彩 / 唯一值」—— 填充本身就能表达一个指标，最不容易读错；
  // 「颜色和大小」在面上是质心圆点盖在淡填充上，填充退成固定底色，容易被当成还有一档颜色。
  const has = (k) => rows.some((r) => r.style === k);
  const unitKey = (n) => {
    const x = nums.find((y) => y.name === n);
    return familyOf(n) + "|" + (x ? magOf(x) : "?");
  };
  const sameUnit = (arr) => arr.length > 1 && arr.every((n) => unitKey(n) === unitKey(arr[0]));
  const rsRow = rows.find((r) => r.style === "relationshipSize");
  // 有明确分类字段（≤8 类，如河流 TYPE=1/2、道路等级）：线数据先按类别分色，
  // 比拿一个编号字段凑「颜色和大小」有用得多。
  const smallCat = cats.some((c) => (c.distinct || 99) <= 8);
  const first = geom === "polygon"
    ? ((has("color") && "color") ||
       (has("type") && "type") ||
       (has("colorsize") && "colorsize") ||
       (has("typesize") && "typesize") ||
       (has("density") && "density") ||
       (rows[0] && rows[0].style))
    : geom === "polyline"
    ? ((smallCat && has("type") && "type") ||
       (nNames.length >= 3 && rsRow && rsRow.fields && sameUnit(rsRow.fields) && "relationshipSize") ||
       (nNames.length >= 2 && has("colorsize") && "colorsize") ||
       (has("color") && "color") ||
       (has("typesize") && "typesize") ||
       (has("type") && "type") ||
       (rows[0] && rows[0].style))
    : ((nNames.length >= 3 && rsRow && rsRow.fields && sameUnit(rsRow.fields) && "relationshipSize") ||
       (nNames.length >= 2 && has("colorsize") && "colorsize") ||
       (has("typesize") && "typesize") ||
       (has("type") && "type") ||
       (has("color") && "color") ||
       (has("heatmap") && "heatmap") ||
       (rows[0] && rows[0].style));
  const pref = rows.find((r) => r.style === first);
  if (pref) pref.preferred = true;

  const out2 = {
    geom,
    rows,
    note: "以上是样式预测器对这份数据算出的全部候选（顺序即工作台卡片顺序）；preferred 为首选，"
      + "其余可直接换成对应 --style 使用。styles.md 的官方速查表只用于解释为什么这样选；"
      + "标了「同单位」的样式，字段测量单位必须一致。"
      + "预测器只按「字段个数 + 类型 + 取值是否变化」推断，不懂业务：首选字段要是名字看不出含义，"
      + "先看 fields 里的 sampleValue 和 distinct，再换字段或直接问用户按哪个字段上色。"
  };
  if (ignored.length) out2.ignored = ignored;
  if (qualityFields.length) {
    out2.qualityFields = qualityFields;
    out2.note += "另：" + qualityFields.join("/") + " 是数据质量/精度参数（不是业务量），做专题图前先确认用户真的要按它看。";
  }
  return out2;
}

// 数据本身不可用（如 CSV 缺经纬度）时不再给样式建议：推荐一套画不出来的样式只会误导。
const rec = out.error ? null : recommend(out);
if (rec) out.recommend = rec;
if (out.fields) {
  const nt = out.fields.filter((f) => f.looksNumeric).map((f) => f.name);
  if (nt.length) {
    out.numericAsText = nt;
    out.coerceHint = "以下字段是「数字存成了文本」，制图时会当成类别。若要按数值处理，用 --coerce " + nt.join(",") + " 重新生成";
  }
}

console.log(JSON.stringify(out, null, 2));
