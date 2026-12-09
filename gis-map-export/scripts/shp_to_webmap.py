#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
SHP 转 Web Map JSON 工具

将 Shapefile 转换为 GeoScene PrintingTools 所需的 Web Map JSON 格式。

支持功能：
- 自动检测几何类型（点/线/面）
- 读取字段定义和属性数据
- 支持分级渲染或唯一值渲染
- 自动计算地图范围（extent）
- 支持中文字段名

依赖：
    pip install pyshp

使用方法：
    python shp_to_webmap.py <input_shp> [options]

示例：
    # 基本用法
    python shp_to_webmap.py beijing.shp -o webmap.json -t "北京数据"

    # 使用唯一值渲染
    python shp_to_webmap.py beijing.shp -o webmap.json --unique-field NAME -t "北京行政区划"

    # 指定布局和选项
    python shp_to_webmap.py data.shp -o webmap.json --layout "A3 Landscape" --dpi 300
"""

import json
import argparse
import os
import sys
import math
from pathlib import Path

try:
    import shapefile
except ImportError:
    print("错误: 缺少 pyshp 库。请运行: pip install pyshp")
    sys.exit(1)


def read_shapefile(shp_path, encoding=None):
    """读取 Shapefile，返回要素列表、字段信息和几何类型

    编码处理优先级：
    1. 显式传入的 encoding 参数
    2. 同目录下的 .cpg 文件（如有）
    3. 自动尝试常见编码：gb18030 → gbk → utf-8 → latin-1
    """
    # 尝试从 .cpg 文件读取编码
    if encoding is None:
        cpg_path = os.path.splitext(shp_path)[0] + ".cpg"
        if os.path.exists(cpg_path):
            with open(cpg_path, 'r', encoding='utf-8') as f:
                encoding = f.read().strip()
                print(f"从 .cpg 文件读取编码: {encoding}")

    # 自动尝试编码列表
    if encoding is None:
        encodings_to_try = ['gb18030', 'gbk', 'utf-8', 'latin-1']
    else:
        encodings_to_try = [encoding]

    last_error = None
    for enc in encodings_to_try:
        try:
            sf = shapefile.Reader(shp_path, encoding=enc)
            # 尝试读取一条记录以验证编码
            _ = sf.fields
            if len(sf) > 0:
                _ = sf.shapeRecords()[0]
            print(f"成功使用编码: {enc}")
            break
        except (UnicodeDecodeError, Exception) as e:
            last_error = e
            if enc == encodings_to_try[-1]:
                # 最后一个编码也失败了
                if encoding is not None:
                    # 用户显式指定了编码但失败了
                    raise ValueError(
                        f"无法用指定编码 '{encoding}' 读取 DBF 文件，请检查编码是否正确。\n"
                        f"常见中文编码：gb18030, gbk, gb2312\n"
                        f"错误详情: {e}"
                    )
                else:
                    # 自动检测全部失败，使用 latin-1（不报错但可能有乱码）
                    print(f"警告: 所有编码尝试均失败，使用 latin-1（可能有乱码）")
                    sf = shapefile.Reader(shp_path, encoding='latin-1')
            continue

    # 读取字段名（跳过 DeletionFlag）
    field_names = [f[0] for f in sf.fields[1:]]
    print(f"字段: {field_names}")
    print(f"记录数: {len(sf)}")

    # 检测几何类型
    shape_type = sf.shapeType
    geometry_type_map = {
        1: "esriGeometryPoint",
        3: "esriGeometryPolyline",
        5: "esriGeometryPolygon"
    }
    geometry_type = geometry_type_map.get(shape_type, "esriGeometryPolygon")
    print(f"几何类型: {geometry_type} (shapeType={shape_type})")

    # 读取所有要素
    features = []
    x_coords = []
    y_coords = []

    for i, shape_record in enumerate(sf.shapeRecords()):
        shape = shape_record.shape
        record = shape_record.record

        # 构建属性字典
        attrs = {"FID": i}
        for j, fn in enumerate(field_names):
            val = record[j]
            # 处理不同类型
            if isinstance(val, (int, float)):
                attrs[fn] = val
            else:
                attrs[fn] = str(val).strip() if val else ""

        # 根据几何类型构建几何
        if shape_type == 1:  # Point
            x = shape.points[0][0]
            y = shape.points[0][1]
            x_coords.append(x)
            y_coords.append(y)

            geometry = {
                "spatialReference": {"wkid": 4326},
                "x": x,
                "y": y
            }

        elif shape_type == 3:  # Polyline
            paths = []
            parts = list(shape.parts)
            points = shape.points
            for i, part_start in enumerate(parts):
                part_end = parts[i + 1] if i + 1 < len(parts) else len(points)
                path = []
                for j in range(part_start, part_end):
                    pt = points[j]
                    x_coords.append(pt[0])
                    y_coords.append(pt[1])
                    path.append([pt[0], pt[1]])
                paths.append(path)

            geometry = {
                "spatialReference": {"wkid": 4326},
                "paths": paths
            }

        elif shape_type == 5:  # Polygon
            rings = []
            parts = list(shape.parts)
            points = shape.points
            for i, part_start in enumerate(parts):
                part_end = parts[i + 1] if i + 1 < len(parts) else len(points)
                ring = []
                for j in range(part_start, part_end):
                    pt = points[j]
                    x_coords.append(pt[0])
                    y_coords.append(pt[1])
                    ring.append([pt[0], pt[1]])
                rings.append(ring)

            geometry = {
                "spatialReference": {"wkid": 4326},
                "rings": rings
            }

        else:
            print(f"警告: 不支持的几何类型 {shape_type}，已跳过第 {i} 个要素")
            continue

        feature = {
            "geometry": geometry,
            "attributes": attrs
        }
        features.append(feature)

    return features, field_names, geometry_type, x_coords, y_coords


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


def build_field_schema(field_names):
    """构建字段定义 schema"""
    fields = [{"name": "FID", "type": "esriFieldTypeOID", "alias": "FID"}]

    for field in field_names:
        # 默认设为字符串（Shapefile 字段类型较简单）
        fields.append({"name": field, "type": "esriFieldTypeString", "alias": field})

    return fields


def create_simple_renderer(geometry_type):
    """创建简单渲染器（根据几何类型）"""
    if geometry_type == "esriGeometryPoint":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSMS",
                "style": "esriSMSCircle",
                "color": [0, 120, 255, 180],
                "size": 8,
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [0, 80, 200, 255],
                    "width": 1
                }
            }
        }
    elif geometry_type == "esriGeometryPolyline":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSLS",
                "style": "esriSLSSolid",
                "color": [0, 120, 255, 255],
                "width": 2
            }
        }
    else:  # Polygon
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSFS",
                "style": "esriSFSSolid",
                "color": [0, 120, 255, 128],
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [0, 80, 200, 255],
                    "width": 1.5
                }
            }
        }


def create_unique_value_renderer(features, field_name, geometry_type):
    """创建唯一值渲染器"""
    # 收集唯一值
    unique_values = {}
    for feat in features:
        val = feat["attributes"].get(field_name, "")
        if val and val not in unique_values:
            unique_values[val] = len(unique_values)

    # 生成颜色（使用 ColorBrewer 风格）
    colors = [
        [0, 120, 255, 180],
        [255, 120, 0, 180],
        [0, 180, 120, 180],
        [255, 0, 120, 180],
        [120, 0, 255, 180],
        [255, 180, 0, 180],
        [0, 255, 180, 180],
        [180, 255, 0, 180],
    ]

    unique_value_infos = []
    for val, idx in unique_values.items():
        color = colors[idx % len(colors)]

        if geometry_type == "esriGeometryPoint":
            symbol = {
                "type": "esriSMS",
                "style": "esriSMSCircle",
                "color": color,
                "size": 8,
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [0, 0, 0, 255],
                    "width": 1
                }
            }
        elif geometry_type == "esriGeometryPolyline":
            symbol = {
                "type": "esriSLS",
                "style": "esriSLSSolid",
                "color": color,
                "width": 2
            }
        else:  # Polygon
            symbol = {
                "type": "esriSFS",
                "style": "esriSFSSolid",
                "color": color,
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [0, 0, 0, 255],
                    "width": 1
                }
            }

        unique_value_infos.append({
            "value": val,
            "label": val,
            "symbol": symbol
        })

    return {
        "type": "uniqueValue",
        "field1": field_name,
        "uniqueValueInfos": unique_value_infos
    }


def build_webmap_json(features, field_names, geometry_type, x_coords, y_coords, args):
    """构建 Web Map JSON"""
    extent = calculate_extent(x_coords, y_coords)
    extent = transform_extent_to_web_mercator(extent)

    # 构建字段 schema
    fields = build_field_schema(field_names)

    # 构建渲染器
    if args.unique_field:
        renderer = create_unique_value_renderer(features, args.unique_field, geometry_type)
    else:
        renderer = create_simple_renderer(geometry_type)

    # 构建 operationalLayers
    webmap = {
        "version": "2.22",
        "operationalLayers": [
            {
                "id": "shp_layer",
                "title": args.title or "Shapefile 数据",
                "featureCollection": {
                    "layers": [
                        {
                            "layerDefinition": {
                                "name": args.title or "Shapefile 数据",
                                "type": "Feature Layer",
                                "geometryType": geometry_type,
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
            "titleText": args.title or "Shapefile 数据地图",
            "authorText": args.author or "",
            "copyrightText": args.copyright or "",
            "customTextElements": [{"date": args.date or ""}],
            "elementOverrides": {"North Arrow": {"visible": True}},
            "legendOptions": {
                "operationalLayers": [{"id": "shp_layer"}]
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
        description="SHP 转 Web Map JSON 工具",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python shp_to_webmap.py beijing.shp -o webmap.json -t "北京数据"
  python shp_to_webmap.py beijing.shp -o webmap.json --unique-field NAME -t "北京行政区划"
        """
    )

    parser.add_argument("input", help="输入 SHP 文件路径（不需要扩展名）")
    parser.add_argument("-o", "--output", help="输出 JSON 文件路径", default="webmap.json")
    parser.add_argument("-t", "--title", help="地图标题")
    parser.add_argument("-a", "--author", help="作者信息")
    parser.add_argument("-c", "--copyright", help="版权信息")
    parser.add_argument("-d", "--date", help="日期（自定义文本元素）")
    parser.add_argument("--dpi", type=int, default=150, help="输出 DPI（默认 150）")
    parser.add_argument("--unique-field", help="唯一值渲染字段名")
    parser.add_argument("--layout", default="A4 Landscape", help="布局模板（默认 A4 Landscape）")
    parser.add_argument("--encoding", help="DBF 文件编码（如 gb18030、gbk、utf-8），默认自动检测")
    parser.add_argument("--no-basemap", action="store_true", help="不添加底图（默认带高德底图）")

    args = parser.parse_args()

    # 检查输入文件（自动添加 .shp 扩展名）
    input_path = args.input
    if not input_path.lower().endswith('.shp'):
        input_path += '.shp'

    if not os.path.exists(input_path):
        print(f"错误: 输入文件不存在: {input_path}")
        sys.exit(1)

    print(f"正在读取 Shapefile: {input_path}")

    try:
        # 读取 Shapefile（自动处理编码）
        features, field_names, geometry_type, x_coords, y_coords = read_shapefile(
            input_path, encoding=args.encoding
        )
        print(f"成功读取 {len(features)} 个要素")

        # 构建 Web Map JSON
        webmap = build_webmap_json(features, field_names, geometry_type, x_coords, y_coords, args)

        # 保存 JSON
        with open(args.output, 'w', encoding='utf-8') as f:
            json.dump(webmap, f, ensure_ascii=False, indent=2)

        print(f"\n[OK] Web Map JSON 已保存至: {args.output}")
        print(f"要素数量: {len(features)}")
        print(f"几何类型: {geometry_type}")
        print(f"地图范围: {webmap['mapOptions']['extent']}")

    except Exception as e:
        print(f"错误: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
