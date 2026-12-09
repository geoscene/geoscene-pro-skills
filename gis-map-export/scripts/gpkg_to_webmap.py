#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GeoPackage 转 Web Map JSON 工具

直接读取 GeoPackage 文件，转换为 GeoScene PrintingTools 所需的 Web Map JSON 格式。

支持功能：
- 自动检测几何类型（Point/LineString/Polygon/MultiPolygon 等）
- 读取字段定义和属性数据
- 支持唯一值渲染或简单渲染
- 自动计算地图范围（extent）
- 支持自定义底图（预置底图或外部 JSON 文件）
- 自动处理大文件（坐标简化）

依赖：
    pip install geopandas

使用方法：
    python gpkg_to_webmap.py <input_gpkg> [options]

示例：
    # 基本用法（默认高德矢量底图）
    python gpkg_to_webmap.py data.gpkg -o webmap.json -t "地图标题"

    # 指定图层名
    python gpkg_to_webmap.py data.gpkg -o webmap.json --layer beijing -t "北京数据"

    # 使用唯一值渲染
    python gpkg_to_webmap.py data.gpkg -o webmap.json --unique-field NAME -t "行政区划"

    # 使用 OSM 全球底图（适用于中国以外区域）
    python gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap osm -t "Bahrain"

    # 使用自定义底图 JSON 文件
    python gpkg_to_webmap.py data.gpkg -o webmap.json --basemap-file my_basemap.json -t "地图标题"

    # 大数据量时自动简化几何
    python gpkg_to_webmap.py data.gpkg -o webmap.json --simplify 0.01 -t "地图标题"
"""

import json
import argparse
import os
import sys

try:
    import geopandas as gpd
except ImportError:
    print("错误: 缺少 geopandas 库。请运行: pip install geopandas")
    sys.exit(1)


# 预置底图配置
PRESET_BASEMAPS = {
    "amap_vector": {
        "baseMapLayers": [
            {
                "type": "WebTiledLayer",
                "urlTemplate": "https://{subDomain}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=7&x={col}&y={row}&z={level}",
                "credits": "审图号：GS (2023) 4677号",
                "subDomains": ["webst01", "webst02", "webst03", "webst04"],
                "id": "amap_vector",
                "title": "高德地图-矢量",
                "opacity": 1,
                "minScale": 0,
                "maxScale": 0,
                "layerType": "WebTiledLayer"
            }
        ],
        "title": "高德地图-矢量"
    },
    "amap_dark": {
        "baseMapLayers": [
            {
                "type": "WebTiledLayer",
                "urlTemplate": "https://{subDomain}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={col}&y={row}&z={level}",
                "credits": "审图号：GS (2023) 4677号",
                "subDomains": ["webst01", "webst02", "webst03", "webst04"],
                "id": "amap_dark",
                "title": "高德地图-暗色",
                "opacity": 1,
                "minScale": 0,
                "maxScale": 0,
                "layerType": "WebTiledLayer"
            }
        ],
        "title": "高德地图-暗色"
    },
    "osm": {
        "baseMapLayers": [
            {
                "type": "WebTiledLayer",
                "urlTemplate": "https://{subDomain}.tile.openstreetmap.org/{level}/{col}/{row}.png",
                "credits": "OpenStreetMap contributors",
                "subDomains": ["a", "b", "c"],
                "id": "osm",
                "title": "OpenStreetMap",
                "opacity": 1,
                "minScale": 0,
                "maxScale": 0,
                "layerType": "WebTiledLayer"
            }
        ],
        "title": "OpenStreetMap"
    }
}


def load_basemap_config(args):
    """加载底图配置"""
    if args.basemap_file:
        if not os.path.exists(args.basemap_file):
            print(f"警告: 底图文件不存在: {args.basemap_file}，将不使用底图")
            return None
        with open(args.basemap_file, 'r', encoding='utf-8') as f:
            config = json.load(f)
        print(f"已从文件加载底图配置: {args.basemap_file}")
        return config

    if args.preset_basemap and args.preset_basemap != "none":
        if args.preset_basemap in PRESET_BASEMAPS:
            print(f"使用预置底图: {args.preset_basemap}")
            return PRESET_BASEMAPS[args.preset_basemap]
        else:
            available = ", ".join(PRESET_BASEMAPS.keys())
            print(f"警告: 未知预置底图 '{args.preset_basemap}'，可用选项: {available}")
            return None

    return None


def geom_type_to_esri(geom_type_str):
    """将 geopandas 几何类型转换为 Esri 几何类型"""
    mapping = {
        "Point": "esriGeometryPoint",
        "MultiPoint": "esriGeometryMultipoint",
        "LineString": "esriGeometryPolyline",
        "MultiLineString": "esriGeometryPolyline",
        "Polygon": "esriGeometryPolygon",
        "MultiPolygon": "esriGeometryPolygon",
        "GeometryCollection": "esriGeometryPolygon"
    }
    return mapping.get(geom_type_str, "esriGeometryPolygon")


def geojson_to_esri_geometry(geom, esri_type):
    """将 GeoJSON 几何转换为 Esri JSON 格式"""
    geom_type = geom["type"]

    if geom_type == "Point":
        return {
            "spatialReference": {"wkid": 4326},
            "x": geom["coordinates"][0],
            "y": geom["coordinates"][1]
        }
    elif geom_type == "MultiPoint":
        return {
            "spatialReference": {"wkid": 4326},
            "points": geom["coordinates"]
        }
    elif geom_type == "LineString":
        return {
            "spatialReference": {"wkid": 4326},
            "paths": [geom["coordinates"]]
        }
    elif geom_type == "MultiLineString":
        return {
            "spatialReference": {"wkid": 4326},
            "paths": geom["coordinates"]
        }
    elif geom_type == "Polygon":
        return {
            "spatialReference": {"wkid": 4326},
            "rings": geom["coordinates"]
        }
    elif geom_type == "MultiPolygon":
        rings = []
        for polygon in geom["coordinates"]:
            rings.extend(polygon)
        return {
            "spatialReference": {"wkid": 4326},
            "rings": rings
        }
    elif geom_type == "GeometryCollection":
        # For GeometryCollection, extract all polygon rings
        rings = []
        for sub_geom in geom["geometries"]:
            if sub_geom["type"] == "Polygon":
                rings.extend(sub_geom["coordinates"])
            elif sub_geom["type"] == "MultiPolygon":
                for polygon in sub_geom["coordinates"]:
                    rings.extend(polygon)
        return {
            "spatialReference": {"wkid": 4326},
            "rings": rings
        }
    else:
        raise ValueError(f"不支持的几何类型: {geom_type}")


def simplify_ring(ring, tolerance):
    """简化环状几何，移除距离过近的点"""
    if len(ring) <= 3:
        return ring
    simplified = [ring[0]]
    for i in range(1, len(ring)):
        prev = simplified[-1]
        curr = ring[i]
        dist = ((curr[0] - prev[0]) ** 2 + (curr[1] - prev[1]) ** 2) ** 0.5
        if dist > tolerance:
            simplified.append(curr)
    if simplified[0] != simplified[-1]:
        simplified.append(simplified[0])
    return simplified


def read_geopackage(gpkg_path, layer_name=None, simplify_tolerance=None):
    """读取 GeoPackage 文件，返回要素列表、字段信息和几何类型"""
    # 列出可用图层
    layers = gpd.list_layers(gpkg_path)
    print(f"可用图层: {list(layers['name'])}")

    # 读取数据
    if layer_name:
        gdf = gpd.read_file(gpkg_path, layer=layer_name)
    else:
        gdf = gpd.read_file(gpkg_path)

    print(f"要素数量: {len(gdf)}")
    print(f"字段: {list(gdf.columns)}")
    print(f"CRS: {gdf.crs}")
    print(f"几何类型: {gdf.geometry.geom_type.unique()}")

    if len(gdf) == 0:
        print("错误: 图层中没有要素")
        sys.exit(1)

    # 确定主几何类型
    geom_types = gdf.geometry.geom_type.unique()
    primary_geom_type = geom_types[0]
    esri_geom_type = geom_type_to_esri(primary_geom_type)
    print(f"Esri 几何类型: {esri_geom_type}")

    # 排除几何列，获取属性字段
    attr_cols = [c for c in gdf.columns if c != gdf.geometry.name]
    print(f"属性字段: {attr_cols}")

    # 转换为 GeoJSON 格式（用于提取坐标）
    geojson_str = gdf.to_json()
    geojson_data = json.loads(geojson_str)

    features = []
    x_coords = []
    y_coords = []

    for i, feat in enumerate(geojson_data["features"]):
        geom = feat["geometry"]
        props = feat["properties"]

        if geom is None:
            continue

        # 简化几何
        if simplify_tolerance and geom["type"] in ("Polygon", "MultiPolygon"):
            if geom["type"] == "Polygon":
                geom["coordinates"] = [
                    simplify_ring(ring, simplify_tolerance)
                    for ring in geom["coordinates"]
                ]
            elif geom["type"] == "MultiPolygon":
                geom["coordinates"] = [
                    [simplify_ring(ring, simplify_tolerance) for ring in polygon]
                    for polygon in geom["coordinates"]
                ]

        # 提取坐标用于范围计算
        coords = geom.get("coordinates", [])
        _extract_coords(coords, geom["type"], x_coords, y_coords)

        # 构建属性
        attrs = {"FID": i}
        for col in attr_cols:
            val = props.get(col)
            if val is not None:
                attrs[col] = val

        # 转换几何
        esri_geom = geojson_to_esri_geometry(geom, esri_geom_type)

        features.append({
            "geometry": esri_geom,
            "attributes": attrs
        })

    print(f"成功转换 {len(features)} 个要素")
    return features, attr_cols, esri_geom_type, x_coords, y_coords


def _extract_coords(coords, geom_type, x_coords, y_coords):
    """递归提取坐标点"""
    if geom_type in ("Point",):
        x_coords.append(coords[0])
        y_coords.append(coords[1])
    elif geom_type in ("LineString",):
        for pt in coords:
            x_coords.append(pt[0])
            y_coords.append(pt[1])
    elif geom_type in ("Polygon",):
        for ring in coords:
            for pt in ring:
                x_coords.append(pt[0])
                y_coords.append(pt[1])
    elif geom_type in ("MultiPoint",):
        for pt in coords:
            x_coords.append(pt[0])
            y_coords.append(pt[1])
    elif geom_type in ("MultiLineString",):
        for path in coords:
            for pt in path:
                x_coords.append(pt[0])
                y_coords.append(pt[1])
    elif geom_type in ("MultiPolygon",):
        for polygon in coords:
            for ring in polygon:
                for pt in ring:
                    x_coords.append(pt[0])
                    y_coords.append(pt[1])


def calculate_extent(x_coords, y_coords, margin=0.05):
    """计算地图范围"""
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


def create_renderer(esri_geom_type, unique_field=None, features=None):
    """创建渲染器"""
    if unique_field and features:
        # 唯一值渲染
        unique_values = {}
        for feat in features:
            val = feat["attributes"].get(unique_field, "")
            if val and val not in unique_values:
                unique_values[str(val)] = len(unique_values)

        colors = [
            [220, 20, 60, 255], [255, 140, 0, 255], [0, 128, 0, 255],
            [128, 0, 128, 255], [0, 0, 139, 255], [255, 215, 0, 255],
            [255, 0, 255, 255], [0, 128, 128, 255], [139, 69, 19, 255],
            [0, 0, 0, 255], [255, 69, 0, 255], [75, 0, 130, 255],
        ]

        unique_value_infos = []
        for val, idx in unique_values.items():
            color = colors[idx % len(colors)]
            if esri_geom_type == "esriGeometryPolygon":
                symbol = {
                    "type": "esriSFS", "style": "esriSFSSolid",
                    "color": color,
                    "outline": {"type": "esriSLS", "style": "esriSLSSolid", "color": [0, 0, 0, 255], "width": 1}
                }
            elif esri_geom_type == "esriGeometryPolyline":
                symbol = {
                    "type": "esriSLS", "style": "esriSLSSolid",
                    "color": color, "width": 3.5
                }
            else:
                symbol = {
                    "type": "esriSMS", "style": "esriSMSCircle",
                    "color": color, "size": 10,
                    "outline": {"type": "esriSLS", "style": "esriSLSSolid", "color": [0, 0, 0, 255], "width": 1}
                }
            unique_value_infos.append({"value": val, "label": val, "symbol": symbol})

        return {
            "type": "uniqueValue",
            "field1": unique_field,
            "uniqueValueInfos": unique_value_infos
        }

    # 简单渲染
    if esri_geom_type == "esriGeometryPolygon":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSFS", "style": "esriSFSSolid",
                "color": [70, 130, 180, 180],
                "outline": {"type": "esriSLS", "style": "esriSLSSolid", "color": [25, 25, 112, 255], "width": 2}
            }
        }
    elif esri_geom_type == "esriGeometryPolyline":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSLS", "style": "esriSLSSolid",
                "color": [220, 20, 60, 255], "width": 3.5
            }
        }
    else:
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSMS", "style": "esriSMSCircle",
                "color": [220, 20, 60, 255], "size": 10,
                "outline": {"type": "esriSLS", "style": "esriSLSSolid", "color": [139, 0, 0, 255], "width": 2}
            }
        }


def build_webmap_json(features, attr_cols, esri_geom_type, x_coords, y_coords, args):
    """构建 Web Map JSON"""
    extent = calculate_extent(x_coords, y_coords)

    # 构建字段 schema
    fields = [{"name": "FID", "type": "esriFieldTypeOID", "alias": "FID"}]
    for col in attr_cols:
        fields.append({"name": col, "type": "esriFieldTypeString", "alias": col})

    # 构建渲染器
    renderer = create_renderer(esri_geom_type, args.unique_field, features)

    # 构建 operationalLayers
    operational_layers = []

    # 添加底图
    basemap_config = load_basemap_config(args)
    if basemap_config:
        for bl in basemap_config.get("baseMapLayers", []):
            op_layer = {
                "type": "WebTiledLayer",
                "urlTemplate": bl["urlTemplate"],
                "credits": bl.get("credits", ""),
                "subDomains": bl.get("subDomains", []),
                "id": bl.get("id", "basemap"),
                "title": bl.get("title", "Basemap"),
                "opacity": bl.get("opacity", 1),
                "minScale": bl.get("minScale", 0),
                "maxScale": bl.get("maxScale", 0)
            }
            operational_layers.append(op_layer)

    # 添加数据图层
    layer_id = "gpkg_layer"
    operational_layers.append({
        "id": layer_id,
        "title": args.title or "GeoPackage 数据",
        "featureCollection": {
            "layers": [
                {
                    "layerDefinition": {
                        "name": args.title or "GeoPackage 数据",
                        "type": "Feature Layer",
                        "geometryType": esri_geom_type,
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
    })

    webmap = {
        "version": "2.22",
        "operationalLayers": operational_layers,
        "mapOptions": {
            "extent": extent,
            "spatialReference": {"wkid": 4326, "latestWkid": 4326},
            "showAttribution": True
        },
        "exportOptions": {
            "dpi": args.dpi
        },
        "layoutOptions": {
            "titleText": args.title or "GeoPackage 数据地图",
            "authorText": args.author or "",
            "copyrightText": args.copyright or "",
            "customTextElements": [{"date": args.date or ""}],
            "elementOverrides": {"North Arrow": {"visible": True}},
            "legendOptions": {
                "operationalLayers": [{"id": layer_id}]
            }
        }
    }

    return webmap


def main():
    parser = argparse.ArgumentParser(
        description="GeoPackage 转 Web Map JSON 工具",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
  python gpkg_to_webmap.py data.gpkg -o webmap.json -t "地图标题"
  python gpkg_to_webmap.py data.gpkg -o webmap.json --layer beijing --unique-field NAME
  python gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap osm -t "Global Map"
  python gpkg_to_webmap.py data.gpkg -o webmap.json --preset-basemap amap_dark -t "暗色地图"
  python gpkg_to_webmap.py data.gpkg -o webmap.json --simplify 0.01 -t "简化地图"
  python gpkg_to_webmap.py data.gpkg -o webmap.json --basemap-file my_basemap.json -t "自定义底图"
        """
    )

    parser.add_argument("input", help="输入 GeoPackage 文件路径")
    parser.add_argument("-o", "--output", default="webmap.json", help="输出 JSON 文件路径")
    parser.add_argument("-t", "--title", help="地图标题")
    parser.add_argument("-a", "--author", help="作者信息")
    parser.add_argument("-c", "--copyright", help="版权信息")
    parser.add_argument("-d", "--date", help="日期")
    parser.add_argument("--dpi", type=int, default=300, help="输出 DPI（默认 300）")
    parser.add_argument("--layer", help="指定图层名称（默认读取第一个图层）")
    parser.add_argument("--unique-field", help="唯一值渲染字段名")
    parser.add_argument("--simplify", type=float, default=None, help="几何简化容差（度），适用于大数据量")
    parser.add_argument("--basemap-file", help="自定义底图 JSON 文件路径")
    parser.add_argument("--preset-basemap", default="amap_vector",
                        help="预置底图: amap_vector, amap_dark, osm, none（默认 amap_vector）")

    args = parser.parse_args()

    if not os.path.exists(args.input):
        print(f"错误: 输入文件不存在: {args.input}")
        sys.exit(1)

    print(f"正在读取 GeoPackage: {args.input}")

    try:
        features, attr_cols, esri_geom_type, x_coords, y_coords = read_geopackage(
            args.input, layer_name=args.layer, simplify_tolerance=args.simplify
        )

        webmap = build_webmap_json(features, attr_cols, esri_geom_type, x_coords, y_coords, args)

        with open(args.output, 'w', encoding='utf-8') as f:
            json.dump(webmap, f, ensure_ascii=False, indent=2)

        print(f"\n✅ Web Map JSON 已保存至: {args.output}")
        print(f"要素数量: {len(features)}")
        print(f"几何类型: {esri_geom_type}")
        print(f"地图范围: {webmap['mapOptions']['extent']}")

        # 检查文件大小
        size_mb = os.path.getsize(args.output) / 1024 / 1024
        print(f"文件大小: {size_mb:.2f} MB")
        if size_mb > 50:
            print("⚠️ 文件较大，建议使用 --simplify 参数简化几何")

    except Exception as e:
        print(f"错误: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()
