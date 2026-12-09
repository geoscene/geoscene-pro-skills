#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
KML 转 Web Map JSON 工具（修复版，支持 MultiGeometry）
"""

import json
import os
import sys
import re
import argparse
import xml.etree.ElementTree as ET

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

KML_NS = {"kml": "http://www.opengis.net/kml/2.2"}
KML_URI = "{http://www.opengis.net/kml/2.2}"


def parse_kml_coordinates(coord_str):
    """解析 KML coordinates 字符串，返回 [[x,y], ...]"""
    coords = []
    for token in coord_str.strip().split():
        parts = token.split(",")
        if len(parts) >= 2:
            coords.append([float(parts[0]), float(parts[1])])
    return coords


def parse_description_table(desc_html):
    """从 KML description HTML 表格中提取属性"""
    props = {}
    if not desc_html:
        return props
    matches = re.findall(r'<td>(.*?)</td>\s*<td>(.*?)</td>', desc_html, re.DOTALL)
    for key, val in matches:
        props[key.strip()] = val.strip()
    return props


def parse_polygon(polygon_elem, x_coords, y_coords):
    """解析 Polygon 元素，返回 Esri JSON geometry"""
    rings = []
    # outerBoundaryIs
    outer = polygon_elem.find("kml:outerBoundaryIs/kml:LinearRing/kml:coordinates", KML_NS)
    if outer is None:
        outer = polygon_elem.find(f"{KML_URI}outerBoundaryIs/{KML_URI}LinearRing/{KML_URI}coordinates")
    if outer is not None and outer.text:
        outer_coords = parse_kml_coordinates(outer.text)
        rings.append(outer_coords)
        for pt in outer_coords:
            x_coords.append(pt[0])
            y_coords.append(pt[1])

    # innerBoundaryIs (holes)
    for inner in polygon_elem.findall("kml:innerBoundaryIs/kml:LinearRing/kml:coordinates", KML_NS):
        inner_coords = parse_kml_coordinates(inner.text)
        rings.append(inner_coords)
        for pt in inner_coords:
            x_coords.append(pt[0])
            y_coords.append(pt[1])

    if rings:
        return {
            "spatialReference": {"wkid": 4326},
            "rings": rings
        }
    return None


def parse_linestring(line_elem, x_coords, y_coords):
    """解析 LineString 元素"""
    coords_elem = line_elem.find("kml:coordinates", KML_NS)
    if coords_elem is None:
        coords_elem = line_elem.find(f"{KML_URI}coordinates")
    if coords_elem is not None and coords_elem.text:
        path = parse_kml_coordinates(coords_elem.text)
        for pt in path:
            x_coords.append(pt[0])
            y_coords.append(pt[1])
        return {
            "spatialReference": {"wkid": 4326},
            "paths": [path]
        }
    return None


def parse_point(point_elem, x_coords, y_coords):
    """解析 Point 元素"""
    coords_elem = point_elem.find("kml:coordinates", KML_NS)
    if coords_elem is None:
        coords_elem = point_elem.find(f"{KML_URI}coordinates")
    if coords_elem is not None and coords_elem.text:
        pts = parse_kml_coordinates(coords_elem.text)
        if pts:
            x_coords.append(pts[0][0])
            y_coords.append(pts[0][1])
            return {
                "spatialReference": {"wkid": 4326},
                "x": pts[0][0],
                "y": pts[0][1]
            }
    return None


def parse_multigeometry(multi_elem, x_coords, y_coords):
    """解析 MultiGeometry 元素，返回多个几何的集合"""
    geometries = []
    
    # Parse all Polygons in MultiGeometry
    for polygon in multi_elem.findall("kml:Polygon", KML_NS):
        geom = parse_polygon(polygon, x_coords, y_coords)
        if geom:
            geometries.append(("Polygon", geom))
    
    # Parse all LineStrings in MultiGeometry
    for line in multi_elem.findall("kml:LineString", KML_NS):
        geom = parse_linestring(line, x_coords, y_coords)
        if geom:
            geometries.append(("LineString", geom))
    
    # Parse all Points in MultiGeometry
    for point in multi_elem.findall("kml:Point", KML_NS):
        geom = parse_point(point, x_coords, y_coords)
        if geom:
            geometries.append(("Point", geom))
    
    return geometries


def read_kml(kml_path):
    """读取 KML 文件，返回要素列表"""
    tree = ET.parse(kml_path)
    root = tree.getroot()

    features = []
    x_coords = []
    y_coords = []
    all_geom_types = set()

    for placemark in root.iter(f"{KML_URI}Placemark"):
        # Get name
        name_elem = placemark.find("kml:name", KML_NS)
        if name_elem is None:
            name_elem = placemark.find(f"{KML_URI}name")
        name = name_elem.text if name_elem is not None else ""

        # Get description
        desc_elem = placemark.find("kml:description", KML_NS)
        if desc_elem is None:
            desc_elem = placemark.find(f"{KML_URI}description")
        desc = desc_elem.text if desc_elem is not None else ""
        props = parse_description_table(desc)

        # Parse geometry
        geometry = None
        geom_type_str = ""

        # Check for MultiGeometry first
        multi = placemark.find("kml:MultiGeometry", KML_NS)
        if multi is None:
            multi = placemark.find(f"{KML_URI}MultiGeometry")
        
        if multi is not None:
            # For MultiGeometry, we create a single feature with the first polygon
            # (or combine all polygons into a MultiPolygon-like structure)
            geometries = parse_multigeometry(multi, x_coords, y_coords)
            if geometries:
                # Use the first geometry for now (usually MultiGeometry contains multiple polygons)
                # For Beijing Chaoyang, it likely has multiple polygons representing the district
                all_polygons = [g for g in geometries if g[0] == "Polygon"]
                if all_polygons:
                    # Combine all polygon rings into one geometry
                    all_rings = []
                    for _, geom in all_polygons:
                        all_rings.extend(geom["rings"])
                    geometry = {
                        "spatialReference": {"wkid": 4326},
                        "rings": all_rings
                    }
                    geom_type_str = "Polygon"
                else:
                    geom_type_str, geometry = geometries[0]
        
        # Check for single Polygon
        if geometry is None:
            polygon = placemark.find("kml:Polygon", KML_NS)
            if polygon is None:
                polygon = placemark.find(f"{KML_URI}Polygon")
            if polygon is not None:
                geometry = parse_polygon(polygon, x_coords, y_coords)
                if geometry:
                    geom_type_str = "Polygon"

        # Check for LineString
        if geometry is None:
            linestring = placemark.find("kml:LineString", KML_NS)
            if linestring is None:
                linestring = placemark.find(f"{KML_URI}LineString")
            if linestring is not None:
                geometry = parse_linestring(linestring, x_coords, y_coords)
                if geometry:
                    geom_type_str = "LineString"

        # Check for Point
        if geometry is None:
            point = placemark.find("kml:Point", KML_NS)
            if point is None:
                point = placemark.find(f"{KML_URI}Point")
            if point is not None:
                geometry = parse_point(point, x_coords, y_coords)
                if geometry:
                    geom_type_str = "Point"

        if geometry is not None:
            all_geom_types.add(geom_type_str)
            attrs = {"FID": len(features)}
            if name:
                attrs["name"] = name
            attrs.update(props)

            features.append({
                "geometry": geometry,
                "attributes": attrs
            })
            print(f"  解析: {name} ({geom_type_str})")
        else:
            print(f"  警告: 无法解析几何 - {name}")

    return features, all_geom_types, x_coords, y_coords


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


def create_renderer(esri_geom_type):
    if esri_geom_type == "esriGeometryPolygon":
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
    elif esri_geom_type == "esriGeometryPolyline":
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


def geom_type_mapping(kml_types):
    if "Polygon" in kml_types:
        return "esriGeometryPolygon"
    elif "LineString" in kml_types:
        return "esriGeometryPolyline"
    elif "Point" in kml_types:
        return "esriGeometryPoint"
    return "esriGeometryPolygon"


def build_webmap_json(features, kml_geom_types, x_coords, y_coords, args):
    extent = calculate_extent(x_coords, y_coords)
    esri_geom_type = geom_type_mapping(kml_geom_types)

    all_keys = set()
    for feat in features:
        all_keys.update(feat["attributes"].keys())

    fields = []
    for key in all_keys:
        if key == "FID":
            fields.append({"name": "FID", "type": "esriFieldTypeOID", "alias": "FID"})
        else:
            fields.append({"name": key, "type": "esriFieldTypeString", "alias": key})

    renderer = create_renderer(esri_geom_type)

    operational_layers = []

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

    operational_layers.append({
        "id": "kml_layer",
        "title": args.title or "KML 数据",
        "featureCollection": {
            "layers": [
                {
                    "layerDefinition": {
                        "name": args.title or "KML 数据",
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
            "titleText": args.title or "KML 数据地图",
            "authorText": args.author or "",
            "copyrightText": args.copyright or "",
            "customTextElements": [{"date": args.date or ""}],
            "elementOverrides": {"North Arrow": {"visible": True}},
            "legendOptions": {
                "operationalLayers": [{"id": "kml_layer"}]
            }
        }
    }

    return webmap


def main():
    parser = argparse.ArgumentParser(description="KML/KMZ 转 Web Map JSON 工具（支持 MultiGeometry）")
    parser.add_argument("input", help="输入 KML 或 KMZ 文件路径")
    parser.add_argument("-o", "--output", default="webmap.json", help="输出 JSON 文件路径")
    parser.add_argument("-t", "--title", help="地图标题")
    parser.add_argument("-a", "--author", help="作者信息")
    parser.add_argument("-c", "--copyright", help="版权信息")
    parser.add_argument("-d", "--date", help="日期")
    parser.add_argument("--dpi", type=int, default=300, help="输出 DPI（默认 300）")
    parser.add_argument("--preset-basemap", default="amap_vector", help="预置底图: amap_vector, amap_dark, none")

    args = parser.parse_args()

    input_path = args.input

    if input_path.lower().endswith('.kmz'):
        import zipfile
        extract_dir = os.path.join(os.path.dirname(input_path), "kmz_extracted")
        os.makedirs(extract_dir, exist_ok=True)
        with zipfile.ZipFile(input_path, 'r') as zf:
            zf.extractall(extract_dir)
        kml_files = [f for f in os.listdir(extract_dir) if f.lower().endswith('.kml')]
        if not kml_files:
            print("错误: KMZ 中未找到 KML 文件")
            sys.exit(1)
        input_path = os.path.join(extract_dir, kml_files[0])
        print(f"从 KMZ 中提取 KML: {input_path}")

    if not os.path.exists(input_path):
        print(f"错误: 输入文件不存在: {input_path}")
        sys.exit(1)

    print(f"正在读取 KML: {input_path}")
    features, geom_types, x_coords, y_coords = read_kml(input_path)
    print(f"\n成功读取 {len(features)} 个要素")
    print(f"几何类型: {geom_types}")

    webmap = build_webmap_json(features, geom_types, x_coords, y_coords, args)

    with open(args.output, 'w', encoding='utf-8') as f:
        json.dump(webmap, f, ensure_ascii=False, indent=2)

    print(f"\n✅ Web Map JSON 已保存至: {args.output}")
    print(f"地图范围: {webmap['mapOptions']['extent']}")


if __name__ == "__main__":
    main()
