#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
替换 webmap.json 中的底图为暗黑色风格
支持多种暗色底图源（CartoDB Dark Matter 等）
"""

import json
import sys

def set_dark_basemap(webmap_path, output_path=None, style="cartodb-dark"):
    """
    替换 webmap.json 的底图为暗黑色风格
    
    style 选项:
      - cartodb-dark : CartoDB Dark Matter（默认，无需 token）
      - mapbox-dark  : Mapbox Dark（需要 token，暂不支持）
    """
    
    with open(webmap_path, 'r', encoding='utf-8') as f:
        webmap = json.load(f)
    
    if style == "cartodb-dark":
        basemap = {
            "title": "CartoDB Dark Matter",
            "baseMapLayers": [
                {
                    "type": "WebTiledLayer",
                    "urlTemplate": "https://{subDomain}.basemaps.cartocdn.com/dark_all/{level}/{col}/{row}.png",
                    "credits": "© CartoDB  © OpenStreetMap contributors",
                    "subDomains": ["a", "b", "c", "d"],
                    "id": "CartoDB_Dark_001",
                    "title": "CartoDB Dark Matter",
                    "opacity": 1,
                    "minScale": 0,
                    "maxScale": 0,
                    "spatialReference": {"wkid": 3857}
                }
            ],
            "spatialReference": {"wkid": 3857}
        }
        print("[OK] 已设置底图为 CartoDB Dark Matter（暗黑色）")
    else:
        print(f"[WARN] 未知风格: {style}，使用默认 cartodb-dark")
        return set_dark_basemap(webmap_path, output_path, "cartodb-dark")
    
    webmap["baseMap"] = basemap
    
    out_path = output_path or webmap_path
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(webmap, f, ensure_ascii=False, indent=2)
    
    print(f"[OK] 已保存暗色底图配置至: {out_path}")
    return webmap

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("用法: python set_dark_basemap.py <webmap.json> [output.json] [style]")
        print("  style: cartodb-dark (默认) | mapbox-dark")
        sys.exit(1)
    
    input_path = sys.argv[1]
    output_path = sys.argv[2] if len(sys.argv) > 2 else None
    style = sys.argv[3] if len(sys.argv) > 3 else "cartodb-dark"
    
    set_dark_basemap(input_path, output_path, style)
