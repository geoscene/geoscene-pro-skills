#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GeoJSON 转 Web Map JSON 工具
"""

import json
import os
import sys
import argparse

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
    }
}


def geojson_to_esri_geometry(geojson_geom):
    """将 GeoJSON 几何转换为 Esri JSON 格式"""
    geom_type = geojson_geom["type"]
    coords = geojson_geom["coordinates"]

    if geom_type == "Point":
        return {
            "spatialReference": {"wkid": 4326},
            "x": coords[0],
            "y": coords[1]
        }
    elif geom_type == "MultiPoint":
        return {
            "spatialReference": {"wkid": 4326},
            "points": coords
        }
    elif geom_type == "LineString":
        return {
            "spatialReference": {"wkid": 4326},
            "paths": [coords]
        }
    elif geom_type == "MultiLineString":
        return {
            "spatialReference": {"wkid": 4326},
            "paths": coords
        }
    elif geom_type == "Polygon":
        return {
            "spatialReference": {"wkid": 4326},
            "rings": coords
        }
    elif geom_type == "MultiPolygon":
        rings = []
        for polygon in coords:
            rings.extend(polygon)
        return {
            "spatialReference": {"wkid": 4326},
            "rings": rings
        }
    else:
        raise ValueError(f"不支持的几何类型: {geom_type}")


def get_geometry_type(geojson_type):
    """GeoJSON 类型转 Esri 几何类型"""
    mapping = {
        "Point": "esriGeometryPoint",
        "MultiPoint": "esriGeometryMultipoint",
        "LineString": "esriGeometryPolyline",
        "MultiLineString": "esriGeometryPolyline",
        "Polygon": "esriGeometryPolygon",
        "MultiPolygon": "esriGeometryPolygon"
    }
    return mapping.get(geojson_type, "esriGeometryPolygon")


def read_geojson(geojson_path):
    """读取 GeoJSON 文件"""
    with open(geojson_path, 'r', encoding='utf-8') as f:
        data = json.load(f)

    features = []
    x_coords = []
    y_coords = []
    all_properties = {}

    for i, feature in enumerate(data.get("features", [])):
        geom = geojson_to_esri_geometry(feature["geometry"])
        props = feature.get("properties", {})

        # Collect all property keys
        for k in props.keys():
            all_properties[k] = True

        # Extract coordinates for extent
        geom_type = feature["geometry"]["type"]
        coords = feature["geometry"]["coordinates"]
        if geom_type in ("Point", "MultiPoint"):
            for pt in (coords if geom_type == "MultiPoint" else [coords]):
                x_coords.append(pt[0])
                y_coords.append(pt[1])
        elif geom_type in ("LineString", "MultiLineString"):
            for path in (coords if geom_type == "MultiLineString" else [coords]):
                for pt in path:
                    x_coords.append(pt[0])
                    y_coords.append(pt[1])
        elif geom_type in ("Polygon", "MultiPolygon"):
            for polygon in (coords if geom_type == "MultiPolygon" else [coords]):
                for ring in polygon:
                    for pt in ring:
                        x_coords.append(pt[0])
                        y_coords.append(pt[1])

        esri_feature = {
            "geometry": geom,
            "attributes": dict(props)
        }
        # Ensure FID exists
        if "FID" not in esri_feature["attributes"]:
            esri_feature["attributes"]["FID"] = i

        features.append(esri_feature)

    return features, list(all_properties.keys()), x_coords, y_coords


def calculate_extent(x_coords, y_coords, margin=0.05):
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


def create_renderer(geometry_type):
    """创建适合底图的面渲染器"""
    if geometry_type == "esriGeometryPolygon":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSFS",
                "style": "esriSFSSolid",
                "color": [70, 130, 180, 180],
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [25, 25, 112, 255],
                    "width": 2
                }
            }
        }
    elif geometry_type == "esriGeometryPolyline":
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSLS",
                "style": "esriSLSSolid",
                "color": [220, 20, 60, 255],
                "width": 3.5
            }
        }
    else:
        return {
            "type": "simple",
            "symbol": {
                "type": "esriSMS",
                "style": "esriSMSCircle",
                "color": [220, 20, 60, 255],
                "size": 10,
                "outline": {
                    "type": "esriSLS",
                    "style": "esriSLSSolid",
                    "color": [139, 0, 0, 255],
                    "width": 2
                }
            }
        }


def build_webmap_json(features, property_keys, x_coords, y_coords, args):
    extent = calculate_extent(x_coords, y_coords)

    # Detect geometry type from first feature
    geom_type = get_geometry_type(args.geojson_geom_type or "Polygon")

    # Build fields
    fields = [{"name": "FID", "type": "esriFieldTypeOID", "alias": "FID"}]
    for key in property_keys:
        if key != "FID":
            fields.append({"name": key, "type": "esriFieldTypeString", "alias": key})

    renderer = create_renderer(geom_type)

    # Build operationalLayers with basemap first
    operational_layers = []

    # Add basemap as operational layer if specified
    if args.preset_basemap and args.preset_basemap != "none":
        if args.preset_basemap in PRESET_BASEMAPS:
            bm = PRESET_BASEMAPS[args.preset_basemap]
            for bl in bm["baseMapLayers"]:
                op_layer = {
                    "type": "WebTiledLayer",
                    "urlTemplate": bl["urlTemplate"],
                    "credits": bl.get("credits", ""),
                    "subDomains": bl.get("subDomains", []),
                    "id": bl["id"],
                    "title": bl["title"],
                    "opacity": bl.get("opacity", 1),
                    "minScale": bl.get("minScale", 0),
                    "maxScale": bl.get("maxScale", 0)
                }
                operational_layers.append(op_layer)
            print(f"使用预置底图: {args.preset_basemap}")

    # Add data layer
    operational_layers.append({
        "id": "geojson_layer",
        "title": args.title or "GeoJSON 数据",
        "featureCollection": {
            "layers": [
                {
                    "layerDefinition": {
                        "name": args.title or "GeoJSON 数据",
                        "type": "Feature Layer",
                        "geometryType": geom_type,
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
            "titleText": args.title or "GeoJSON 数据地图",
            "authorText": args.author or "",
            "copyrightText": args.copyright or "",
            "customTextElements": [{"date": args.date or ""}],
            "elementOverrides": {"North Arrow": {"visible": True}},
            "legendOptions": {
                "operationalLayers": [{"id": "geojson_layer"}]
            }
        }
    }

    return webmap


def main():
    parser = argparse.ArgumentParser(description="GeoJSON 转 Web Map JSON 工具")
    parser.add_argument("input", help="输入 GeoJSON 文件路径")
    parser.add_argument("-o", "--output", default="webmap.json", help="输出 JSON 文件路径")
    parser.add_argument("-t", "--title", help="地图标题")
    parser.add_argument("-a", "--author", help="作者信息")
    parser.add_argument("-c", "--copyright", help="版权信息")
    parser.add_argument("-d", "--date", help="日期")
    parser.add_argument("--dpi", type=int, default=300, help="输出 DPI（默认 300）")
    parser.add_argument("--preset-basemap", default="amap_vector", help="预置底图: amap_vector, amap_dark, none（默认 amap_vector）")
    parser.add_argument("--geom-type", dest="geojson_geom_type", help="强制指定几何类型（自动检测）")

    args = parser.parse_args()

    if not os.path.exists(args.input):
        print(f"错误: 输入文件不存在: {args.input}")
        sys.exit(1)

    print(f"正在读取 GeoJSON: {args.input}")
    features, property_keys, x_coords, y_coords = read_geojson(args.input)
    print(f"成功读取 {len(features)} 个要素")
    print(f"属性字段: {property_keys}")

    # Auto-detect geometry type from first feature
    with open(args.input, 'r', encoding='utf-8') as f:
        data = json.load(f)
    if data.get("features"):
        args.geojson_geom_type = data["features"][0]["geometry"]["type"]
        print(f"几何类型: {args.geojson_geom_type}")

    webmap = build_webmap_json(features, property_keys, x_coords, y_coords, args)

    with open(args.output, 'w', encoding='utf-8') as f:
        json.dump(webmap, f, ensure_ascii=False, indent=2)

    print(f"\n✅ Web Map JSON 已保存至: {args.output}")
    print(f"地图范围: {webmap['mapOptions']['extent']}")


if __name__ == "__main__":
    main()
