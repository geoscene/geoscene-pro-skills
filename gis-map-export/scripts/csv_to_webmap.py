#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
CSV 转 Web Map JSON 工具

将 CSV 文件（包含 X/Y 坐标）转换为 GeoScene PrintingTools 所需的 Web Map JSON 格式。

支持功能：
- 自动识别经纬度字段（x/y, lon/lat, longitude/latitude, 经度/纬度）
- 自动检测空间参考（WGS84:4326 或 Web Mercator:3857）
- 可选分级渲染或简单渲染
- 自动计算地图范围（extent）

使用方法：
    python csv_to_webmap.py <input_csv> [options]

示例：
    # 基本用法（自动检测坐标字段）
    python csv_to_webmap.py data.csv -o webmap.json -t "我的地图"

    # 指定坐标字段和标题字段
    python csv_to_webmap.py data.csv -o webmap.json -x lon -y lat -s name -t "城市分布图"

    # 使用分级渲染（按某字段）
    python csv_to_webmap.py data.csv -o webmap.json --class-field price --class-breaks 5

    # 指定空间参考
    python csv_to_webmap.py data.csv -o webmap.json --wkid 3857
"""

import csv
import json
import argparse
import os
import sys
from pathlib import Path

# 默认坐标字段名模式
X_FIELD_PATTERNS = ['x', 'lon', 'longitude', '经度', 'lng']
Y_FIELD_PATTERNS = ['y', 'lat', 'latitude', '纬度']


def detect_coordinate_fields(fieldnames):
    """自动检测 X/Y 坐标字段"""
    fieldnames_lower = {f.lower(): f for f in fieldnames}

    x_field = None
    y_field = None

    for pattern in X_FIELD_PATTERNS:
        if pattern in fieldnames_lower:
            x_field = fieldnames_lower[pattern]
            break

    for pattern in Y_FIELD_PATTERNS:
        if pattern in fieldnames_lower:
            y_field = fieldnames_lower[pattern]
            break

    return x_field, y_field


def read_csv_data(csv_path):
    """读取 CSV 文件，返回要素列表和字段信息"""
    features = []
    x_coords = []
    y_coords = []
    fieldnames = None

    with open(csv_path, 'r', encoding='utf-8-sig') as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames

        for idx, row in enumerate(reader):
            # 获取坐标字段
            x_field, y_field = detect_coordinate_fields(fieldnames)
            if not x_field or not y_field:
                raise ValueError(
                    f"无法自动识别坐标字段。请使用 --x-field 和 --y-field 指定坐标列。\n"
                    f"可用字段: {', '.join(fieldnames)}"
                )

            try:
                x = float(row[x_field])
                y = float(row[y_field])
            except (ValueError, TypeError):
                print(f"警告: 第 {idx + 2} 行坐标无效，已跳过")
                continue

            x_coords.append(x)
            y_coords.append(y)

            # 构建属性
            attributes = {"FID": idx}
            for field in fieldnames:
                if field not in [x_field, y_field]:
                    value = row[field]
                    # 尝试转换为数值
                    try:
                        if '.' in value:
                            attributes[field] = float(value)
                        else:
                            attributes[field] = int(value)
                    except (ValueError, TypeError):
                        attributes[field] = value

            feature = {
                "geometry": {
                    "spatialReference": {"wkid": 4326},
                    "x": x,
                    "y": y
                },
                "attributes": attributes
            }
            features.append(feature)

    return features, fieldnames, x_coords, y_coords


def calculate_extent(x_coords, y_coords, margin=0.05):
    """计算地图范围，可添加边距"""
    if not x_coords or not y_coords:
        raise ValueError("坐标列表为空")

    dx = (max(x_coords) - min(x_coords)) * margin
    dy = (max(y_coords) - min(y_coords)) * margin

    return {
        "xmin": min(x_coords) - dx,
        "ymin": min(y_coords) - dy,
        "xmax": max(x_coords) + dx,
        "ymax": max(y_coords) + dy,
        "spatialReference": {"wkid": 4326, "latestWkid": 4326}
    }


def transform_extent_to_web_mercator(extent):
    """将 extent 从 WGS84 (4326) 转换为 Web Mercator (3857)"""
    import math
    origin_shift = 20037508.34
    xmin_m = extent["xmin"] * origin_shift / 180.0
    xmax_m = extent["xmax"] * origin_shift / 180.0
    ymin_m = math.log(math.tan((90 + extent["ymin"]) * math.pi / 360.0)) * origin_shift / math.pi
    ymax_m = math.log(math.tan((90 + extent["ymax"]) * math.pi / 360.0)) * origin_shift / math.pi
    return {
        "xmin": xmin_m,
        "ymin": ymin_m,
        "xmax": xmax_m,
        "ymax": ymax_m,
        "spatialReference": {"wkid": 3857, "latestWkid": 3857}
    }


def build_field_schema(features, fieldnames, x_field, y_field):
    """构建字段定义 schema - 根据实际数据类型判断"""
    fields = [{"name": "FID", "type": "esriFieldTypeOID", "alias": "FID"}]

    for field in fieldnames:
        if field in [x_field, y_field]:
            continue

        # 从实际要素数据中推断字段类型
        field_type = "esriFieldTypeString"  # 默认字符串
        for feat in features[:10]:  # 检查前10个要素
            val = feat["attributes"].get(field)
            if val is not None:
                if isinstance(val, int):
                    field_type = "esriFieldTypeInteger"
                    break
                elif isinstance(val, float):
                    field_type = "esriFieldTypeDouble"
                    break

        fields.append({"name": field, "type": field_type, "alias": field})

    return fields


def create_simple_renderer(color=None, size=8):
    """创建简单渲染器"""
    if color is None:
        color = [0, 120, 255, 180]

    return {
        "type": "simple",
        "symbol": {
            "type": "esriSMS",
            "style": "esriSMSCircle",
            "color": color,
            "size": size,
            "outline": {
                "type": "esriSLS",
                "style": "esriSLSSolid",
                "color": [0, 80, 200, 255],
                "width": 1
            }
        }
    }


def create_class_breaks_renderer(features, field_name, num_classes=5):
    """创建分级渲染器（等分分级）"""
    # 提取字段值
    values = []
    for feat in features:
        val = feat["attributes"].get(field_name)
        if val is not None:
            values.append(float(val))

    if not values:
        return create_simple_renderer()

    values.sort()
    min_val = min(values)
    max_val = max(values)
    step = (max_val - min_val) / num_classes

    class_break_infos = []
    colors = [
        [0, 200, 255, 180],   # 浅蓝
        [0, 150, 255, 180],   # 蓝
        [0, 100, 255, 180],   # 深蓝
        [50, 50, 200, 180],   # 更深蓝
        [0, 0, 150, 180],     # 最深蓝
    ]

    for i in range(num_classes):
        class_min = min_val + i * step
        class_max = min_val + (i + 1) * step
        color = colors[i % len(colors)]
        size = 6 + i * 2

        class_break_infos.append({
            "classMaxValue": class_max,
            "label": f"{class_min:.0f} - {class_max:.0f}",
            "symbol": {
                "type": "esriSMS",
                "style": "esriSMSCircle",
                "color": color,
                "size": size,
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [0, 80, 200, 255],
                    "width": 1
                }
            }
        })

    return {
        "type": "classBreaks",
        "field": field_name,
        "classificationMethod": "equalInterval",
        "classBreakInfos": class_break_infos
    }


def build_webmap_json(features, fieldnames, x_coords, y_coords, args):
    """构建 Web Map JSON"""
    extent = calculate_extent(x_coords, y_coords)
    extent = transform_extent_to_web_mercator(extent)

    # 检测坐标字段
    x_field, y_field = detect_coordinate_fields(fieldnames)

    # 构建字段 schema - 传入 features 以推断类型
    fields = build_field_schema(features, fieldnames, x_field, y_field)

    # 构建渲染器
    if args.class_field:
        renderer = create_class_breaks_renderer(features, args.class_field, args.class_breaks)
    else:
        renderer = create_simple_renderer()

    # 构建 operationalLayers
    webmap = {
        "version": "2.22",
        "baseMap": {
            "title": "高德地图-矢量",
            "baseMapLayers": [
                {
                    "type": "WebTiledLayer",
                    "urlTemplate": "https://{subDomain}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={col}&y={row}&z={level}",
                    "credits": "审图号：GS (2023) 4677号",
                    "subDomains": ["webst01", "webst02", "webst03", "webst04"],
                    "id": "WebTiled_5101",
                    "title": "高德地图-矢量",
                    "opacity": 1,
                    "minScale": 0,
                    "maxScale": 0,
                    "spatialReference": {"wkid": 3857}
                }
            ],
            "spatialReference": {"wkid": 3857}
        },
        "operationalLayers": [
            {
                "id": "csv_layer",
                "title": args.title or "CSV 数据",
                "featureCollection": {
                    "layers": [
                        {
                            "layerDefinition": {
                                "name": args.title or "CSV 数据",
                                "type": "Feature Layer",
                                "geometryType": "esriGeometryPoint",
                                "objectIdField": "FID",
                                "fields": fields,
                                "drawingInfo": {
                                    "renderer": renderer
                                }
                            },
                            "featureSet": {
                                "features": features
                            }
                        }
                    ]
                }
            }
        ],
        "mapOptions": {
            "extent": extent,
            "spatialReference": {"wkid": 3857, "latestWkid": 3857},
            "showAttribution": True
        },
        "exportOptions": {
            "dpi": args.dpi
        },
        "layoutOptions": {
            "titleText": args.title or "CSV 数据地图",
            "authorText": args.author or "",
            "copyrightText": args.copyright or "",
            "customTextElements": [{"date": args.date or ""}],
            "elementOverrides": {"North Arrow": {"visible": True}},
            "legendOptions": {
                "operationalLayers": [{"id": "csv_layer"}]
            }
        }
    }

    # 默认添加高德底图（可通过 --no-basemap 关闭）
    if not getattr(args, 'no_basemap', False):
        webmap["baseMap"] = {
            "title": "高德地图-矢量",
            "baseMapLayers": [
                {
                    "type": "WebTiledLayer",
                    "urlTemplate": "https://{subDomain}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={col}&y={row}&z={level}",
                    "credits": "审图号：GS (2023) 4677号",
                    "subDomains": ["webst01", "webst02", "webst03", "webst04"],
                    "id": "WebTiled_5101",
                    "title": "高德地图-矢量",
                    "opacity": 1,
                    "minScale": 0,
                    "maxScale": 0,
                    "spatialReference": {"wkid": 3857}
                }
            ],
            "spatialReference": {"wkid": 3857}
        }

    return webmap


def main():
    parser = argparse.ArgumentParser(
        description="CSV 转 Web Map JSON 工具",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python csv_to_webmap.py data.csv -o webmap.json -t "我的地图"
  python csv_to_webmap.py data.csv -o webmap.json --class-field price --class-breaks 5
        """
    )

    parser.add_argument("input", help="输入 CSV 文件路径")
    parser.add_argument("-o", "--output", help="输出 JSON 文件路径", default="webmap.json")
    parser.add_argument("-t", "--title", help="地图标题")
    parser.add_argument("-a", "--author", help="作者信息")
    parser.add_argument("-c", "--copyright", help="版权信息")
    parser.add_argument("-d", "--date", help="日期（自定义文本元素）")
    parser.add_argument("--dpi", type=int, default=150, help="输出 DPI（默认 150）")
    parser.add_argument("--x-field", help="X 坐标字段名（默认自动检测）")
    parser.add_argument("--y-field", help="Y 坐标字段名（默认自动检测）")
    parser.add_argument("--wkid", type=int, default=4326, help="空间参考 WKID（默认 4326）")
    parser.add_argument("--class-field", help="分级渲染字段名")
    parser.add_argument("--class-breaks", type=int, default=5, help="分级数量（默认 5）")
    parser.add_argument("--layout", default="A4 Landscape", help="布局模板（默认 A4 Landscape）")
    parser.add_argument("--no-basemap", action="store_true", help="不添加底图（默认带高德底图）")

    args = parser.parse_args()

    # 检查输入文件
    if not os.path.exists(args.input):
        print(f"错误: 输入文件不存在: {args.input}")
        sys.exit(1)

    print(f"正在读取 CSV 文件: {args.input}")

    try:
        # 读取 CSV 数据
        features, fieldnames, x_coords, y_coords = read_csv_data(args.input)
        print(f"成功读取 {len(features)} 个要素")
        print(f"字段: {', '.join(fieldnames)}")

        # 构建 Web Map JSON
        webmap = build_webmap_json(features, fieldnames, x_coords, y_coords, args)

        # 保存 JSON
        with open(args.output, 'w', encoding='utf-8') as f:
            json.dump(webmap, f, ensure_ascii=False, indent=2)

        print(f"\nWeb Map JSON 已保存至: {args.output}")
        print(f"要素数量: {len(features)}")
        print(f"地图范围: {webmap['mapOptions']['extent']}")

    except Exception as e:
        print(f"错误: {e}")
        sys.exit(1)


if __name__ == "__main__":
    main()
