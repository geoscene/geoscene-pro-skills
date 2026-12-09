// 一等微调参数在浏览器端执行的部分。
// build.mjs 会把本文件连同 CFG（由 CLI 参数生成）一起内联进 HTML，
// 挂到 __SM_AFTER_STYLE 钩子上——样式引擎算完渲染器之后才跑，不会被覆盖。
// 约定：CFG 里没给的项一律不动；改不动的项用 console.warn 说明原因，不静默失败。

function smartTweakHex(h) {
  if (!h) return null;
  var s = String(h).trim().replace(/^#/, "");
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), 255];
}

function smartTweakWarn(msg) {
  try { console.warn("[tweak] " + msg); } catch (e) { /* 忽略 */ }
}

// 在色带上按比例取色（t: 0~1）
function smartTweakLerp(cols, t) {
  var p = t * (cols.length - 1);
  var k = Math.min(Math.floor(p), cols.length - 2);
  var f = p - k;
  var a = cols[k], b = cols[k + 1];
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
    255
  ];
}

// 统一设透明度：esri Color 是 {r,g,b,a}（a 为 0~1），朴素数组是 [r,g,b,a]（a 为 0~255）。
// 两种都要照顾 —— 只写 c[3] 对 Color 无效，会静默不生效（实测踩过）。
function smartTweakAlpha(c, a01) {
  if (!c) return c;
  if (typeof c.a === "number") { c.a = a01; return c; }
  if (Array.isArray(c) || c.length >= 4) { c[3] = Math.round(a01 * 255); return c; }
  return c;
}

function tweakRenderer(ctx, cfg) {
  try {
    var layer = ctx && ctx.layer;
    var rec = ctx && ctx.rec;
    if (!layer || !layer.renderer) return;
    cfg = cfg || {};

    var base = layer.renderer;
    var r = typeof base.clone === "function" ? base.clone() : base;

    // 视觉变量整体 clone：就地改不刷新图例（quick-edit §5 坑 3）
    var vvs = (r.visualVariables || []).map(function (v) {
      return typeof v.clone === "function" ? v.clone() : v;
    });
    var colorVV = null, sizeVV = null;
    vvs.forEach(function (v) {
      if (v.type === "color" && v.stops && v.stops.length > 1) colorVV = v;
      if (v.type === "size") sizeVV = v;
    });

    // 三类渲染器的符号位置各不相同，统一收集成 slots 再批量改
    var slots = [];
    if (r.symbol) slots.push(r);
    (r.classBreakInfos || []).forEach(function (b) { if (b && b.symbol) slots.push(b); });
    (r.uniqueValueInfos || []).forEach(function (u) { if (u && u.symbol) slots.push(u); });
    if (r.defaultSymbol) slots.push({ symbol: r.defaultSymbol });

    function eachSymbol(fn) {
      slots.forEach(function (s) { try { fn(s.symbol); } catch (e) { /* 单个符号失败不影响其他 */ } });
    }

    // ── 色带 ─────────────────────────────────────────────
    if (cfg.ramp && cfg.ramp.length >= 2) {
      if (colorVV) {
        var n = colorVV.stops.length;
        colorVV.stops = colorVV.stops.map(function (s, i) {
          return { value: s.value, color: smartTweakLerp(cfg.ramp, n <= 1 ? 0 : i / (n - 1)) };
        });
      } else if ((r.classBreakInfos || []).length) {
        // 没有颜色变量的真·分级渲染器：按类别序号铺色
        var m = r.classBreakInfos.length;
        r.classBreakInfos.forEach(function (b, i) {
          if (!b.symbol) return;
          b.symbol.color = smartTweakLerp(cfg.ramp, m <= 1 ? 0 : i / (m - 1));
        });
      } else {
        smartTweakWarn("--ramp 需要颜色编码的样式（color / colorsize / relationship 等），当前是单符号，已忽略");
      }
    }

    // ── 固定主色 ──────────────────────────────────────────
    if (cfg.color) {
      if (colorVV) {
        smartTweakWarn("当前样式颜色由色带编码，--symbol-color 已忽略；要单色请配 --style simple 或 size");
      } else {
        eachSymbol(function (sym) { if (sym && sym.color) sym.color = cfg.color.slice(); });
      }
    }

    // ── 大小 ─────────────────────────────────────────────
    if (cfg.size) {
      if (sizeVV) {
        // stops 与 minSize/maxSize 二选一，这里整个重建，避免旧 stops 残留导致图例空白（§3 限制 1）
        var rebuilt = { type: "size", field: sizeVV.field, minSize: cfg.size.min, maxSize: cfg.size.max };
        if (sizeVV.minDataValue != null) rebuilt.minDataValue = sizeVV.minDataValue;
        if (sizeVV.maxDataValue != null) rebuilt.maxDataValue = sizeVV.maxDataValue;
        vvs = vvs.map(function (v) { return v.type === "size" ? rebuilt : v; });
      } else if (cfg.size.value) {
        var fixed = cfg.size.value;
        eachSymbol(function (sym) {
          if (sym && sym.type === "simple-marker") sym.size = fixed;
        });
      }
    }

    // ── 线宽 ─────────────────────────────────────────────
    if (cfg.lineWidth) {
      var lw = cfg.lineWidth;
      eachSymbol(function (sym) {
        if (!sym) return;
        if (sym.type === "simple-line") sym.width = lw;
        else if (sym.outline) sym.outline.width = lw;   // 面的描边
      });
    }

    // ── 透明度 ───────────────────────────────────────────
    if (cfg.opacity != null) {
      var op = Math.max(0, Math.min(1, cfg.opacity));
      eachSymbol(function (sym) { if (sym && sym.color) sym.color = smartTweakAlpha(sym.color, op); });
      if (colorVV) {
        colorVV.stops = colorVV.stops.map(function (s) {
          return { value: s.value, color: smartTweakAlpha(s.color, op) };
        });
      }
    }

    r.visualVariables = vvs;
    layer.renderer = r;   // 必须赋回新实例，否则图例不刷新

    // ── 标注 ─────────────────────────────────────────────
    if (cfg.label && cfg.label.field) {
      var f = cfg.label.field;
      var known = !rec || !rec.fields || rec.fields.some(function (x) { return x.name === f; });
      if (!known) {
        smartTweakWarn("--label 字段「" + f + "」不在图层字段里，已跳过标注");
      } else {
        var geom = (rec && rec.geom) || "point";
        var placement = geom === "polygon" ? "always-horizontal"
          : geom === "polyline" ? "center-along" : "above-center";
        var cls = {
          labelExpressionInfo: { expression: '$feature["' + f + '"]' },
          labelPlacement: placement,
          symbol: {
            type: "text",
            color: cfg.label.color,
            font: { size: cfg.label.size, family: "Microsoft YaHei", weight: "normal" },
            haloColor: [255, 255, 255, 255],
            haloSize: 1.2
          }
        };
        if (cfg.label.where) cls.where = cfg.label.where;
        layer.labelingInfo = [cls];
        layer.labelsVisible = true;
      }
    }
  } catch (e) {
    smartTweakWarn("应用微调参数失败：" + ((e && e.message) || e));
  }
}
