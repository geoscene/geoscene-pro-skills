#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
增强 SHP 转 Web Map JSON 的配色方案
使线路颜色更醒目（不透明、高对比度、更粗线宽）
"""

import json
import sys

def enhance_webmap_colors(webmap_path, output_path=None):
    """增强 webmap.json 中的配色，使数据在底图上更醒目"""
    
    with open(webmap_path, 'r', encoding='utf-8') as f:
        webmap = json.load(f)
    
    # 高对比度颜色方案（不透明，RGBA alpha=255）
    # 针对 Polyline 优化：高饱和度、高对比度
    vivid_colors = [
        [220, 40, 40, 255],    # 鲜红
        [30, 80, 220, 255],     # 鲜蓝
        [40, 180, 50, 255],     # 鲜绿
        [255, 140, 0, 255],     # 橙色
        [180, 40, 200, 255],    # 紫色
        [0, 200, 200, 255],     # 青色
        [255, 215, 0, 255],     # 金色
        [255, 80, 160, 255],    # 粉红
        [0, 120, 80, 255],      # 深绿
        [200, 100, 0, 255],     # 棕色
        [100, 200, 255, 255],   # 浅蓝
        [255, 100, 100, 255],   # 浅红
    ]
    
    # 遍历 operationalLayers，找到 renderer 并修改颜色
    modified = False
    for layer in webmap.get("operationalLayers", []):
        feature_collection = layer.get("featureCollection", {})
        for sub_layer in feature_collection.get("layers", []):
            drawing_info = sub_layer.get("layerDefinition", {}).get("drawingInfo", {})
            renderer = drawing_info.get("renderer", {})
            
            if renderer.get("type") == "uniqueValue":
                infos = renderer.get("uniqueValueInfos", [])
                for i, info in enumerate(infos):
                    color = vivid_colors[i % len(vivid_colors)]
                    geom_type = sub_layer.get("layerDefinition", {}).get("geometryType", "")
                    
                    if geom_type == "esriGeometryPolyline":
                        info["symbol"] = {
                            "type": "esriSLS",
                            "style": "esriSLSSolid",
                            "color": color,
                            "width": 3.5
                        }
                    elif geom_type == "esriGeometryPolygon":
                        info["symbol"] = {
                            "type": "esriSFS",
                            "style": "esriSFSSolid",
                            "color": color,
                            "outline": {
                                "type": "esriSLS",
                                "style": "esriSLSSolid",
                                "color": [0, 0, 0, 255],
                                "width": 1.5
                            }
                        }
                    elif geom_type == "esriGeometryPoint":
                        info["symbol"] = {
                            "type": "esriSMS",
                            "style": "esriSMSCircle",
                            "color": color,
                            "size": 10,
                            "outline": {
                                "type": "esriSLS",
                                "style": "esriSLSSolid",
                                "color": [0, 0, 0, 255],
                                "width": 1.5
                            }
                        }
                modified = True
                print(f"[OK] 已增强 {len(infos)} 个唯一值的配色（线宽=3.5，不透明）")
            
            elif renderer.get("type") == "simple":
                geom_type = sub_layer.get("layerDefinition", {}).get("geometryType", "")
                color = vivid_colors[0]
                if geom_type == "esriGeometryPolyline":
                    renderer["symbol"] = {
                        "type": "esriSLS",
                        "style": "esriSLSSolid",
                        "color": color,
                        "width": 3.5
                    }
                modified = True
                print(f"[OK] 已增强简单渲染配色（线宽=3.5，不透明）")
    
    if not modified:
        print("[WARN] 未找到可修改的渲染器，请检查 webmap.json 结构")
    
    # 保存
    out_path = output_path or webmap_path
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(webmap, f, ensure_ascii=False, indent=2)
    
    print(f"[OK] 已保存增强后的配色方案至: {out_path}")
    return webmap

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("用法: python enhance_colors.py <webmap.json> [output.json]")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2] if len(sys.argv) > 2 else None
    enhance_webmap_colors(input_path, output_path)
