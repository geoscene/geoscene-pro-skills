#!/usr/bin/env python3
"""
Web Map JSON 必需参数补全工具

读取原始的 Web Map JSON 文件，自动检测并补全打印服务必需的参数：
- mapOptions（所有模式必需）
- exportOptions（控制 DPI 和输出尺寸）
- layoutOptions（使用布局模板时必需）

使用方法：
    python prepare_webmap.py <input.json> [--output output.json] [--title "标题"] [--layout "A4 Landscape"]
"""

import json
import sys
import os
import argparse


def prepare_webmap(input_file, output_file=None, title="", author="", copyright_text="", layout_template="A4 Landscape", dpi=96):
    """
    补全 Web Map JSON 的必需参数
    
    参数：
        input_file: str，输入 JSON 文件路径
        output_file: str，输出 JSON 文件路径（为 None 时自动生成）
        title: str，地图标题（将设置到 layoutOptions.titleText）
        author: str，作者信息（将设置到 layoutOptions.authorText）
        copyright_text: str，版权信息（将设置到 layoutOptions.copyrightText）
        layout_template: str，布局模板名称（用于判断是否需要 layoutOptions）
        dpi: int，输出 DPI
    
    返回：
        str，输出文件路径
    """
    # 读取输入文件
    with open(input_file, 'r', encoding='utf-8') as f:
        web_map = json.load(f)
    
    print(f"正在处理: {input_file}")
    
    # 1. 补全 mapOptions（所有模式均必需）
    if "mapOptions" not in web_map:
        print("  - 补全 mapOptions...")
        viewpoint = web_map.get("initialState", {}).get("viewpoint", {})
        target_geom = viewpoint.get("targetGeometry", {})
        
        if target_geom:
            web_map["mapOptions"] = {
                "extent": {
                    "xmin": target_geom["xmin"],
                    "ymin": target_geom["ymin"],
                    "xmax": target_geom["xmax"],
                    "ymax": target_geom["ymax"],
                    "spatialReference": target_geom.get("spatialReference", {"wkid": 102100})
                },
                "spatialReference": web_map.get("spatialReference", {"wkid": 102100}),
                "showAttribution": True
            }
            print("    [OK] 已从 initialState.viewpoint.targetGeometry 提取 extent")
        else:
            print("    [WARN] 警告: 无法从 initialState 提取 extent，使用默认值")
            # 使用全图范围作为默认值
            web_map["mapOptions"] = {
                "extent": {
                    "xmin": -20037508.34,
                    "ymin": -20037508.34,
                    "xmax": 20037508.34,
                    "ymax": 20037508.34,
                    "spatialReference": {"wkid": 102100}
                },
                "spatialReference": {"wkid": 102100},
                "showAttribution": True
            }
    else:
        print("  - mapOptions 已存在，跳过")
    
    # 2. 补全 exportOptions
    if "exportOptions" not in web_map:
        print(f"  - 补全 exportOptions (dpi={dpi})...")
        web_map["exportOptions"] = {
            "dpi": dpi
        }
    else:
        print("  - exportOptions 已存在，跳过")
    
    # 3. 补全 layoutOptions（使用布局模板时必需）
    if layout_template and layout_template.upper() != "MAP_ONLY":
        if "layoutOptions" not in web_map:
            print(f"  - 补全 layoutOptions (布局: {layout_template})...")
            
            # 尝试从 operationalLayers 提取图层 ID
            operational_layers = web_map.get("operationalLayers", [])
            legend_layers = []
            for layer in operational_layers:
                if "id" in layer:
                    legend_layers.append({"id": layer["id"]})
            
            web_map["layoutOptions"] = {
                "titleText": title,
                "authorText": author,
                "copyrightText": copyright_text,
                "customTextElements": [{"date": ""}],
                "elementOverrides": {"North Arrow": {"visible": True}},
                "legendOptions": {"operationalLayers": legend_layers}
            }
        else:
            print("  - layoutOptions 已存在，跳过")
    else:
        print("  - 布局模板为 MAP_ONLY，跳过 layoutOptions")
    
    # 确定输出文件路径
    if output_file is None:
        base = os.path.splitext(input_file)[0]
        output_file = f"{base}_prepared.json"
    
    # 保存输出文件
    with open(output_file, 'w', encoding='utf-8') as f:
        json.dump(web_map, f, ensure_ascii=False, indent=2)
    
    print(f"\n[OK] 补全完成，已保存到: {output_file}")
    
    # 显示补全的字段摘要
    print(f"\n补全字段摘要:")
    print(f"  - mapOptions: {'[OK]' if 'mapOptions' in web_map else '[FAIL]'}")
    print(f"  - exportOptions: {'[OK]' if 'exportOptions' in web_map else '[FAIL]'}")
    print(f"  - layoutOptions: {'[OK]' if 'layoutOptions' in web_map else '[FAIL]'}")

    
    return output_file


def main():
    """命令行入口函数"""
    parser = argparse.ArgumentParser(
        description="Web Map JSON 必需参数补全工具",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例：
  # 基本用法
  python prepare_webmap.py webmap.json --title "世界城市地图"
  
  # 指定输出文件和完整参数
  python prepare_webmap.py webmap.json -o prepared.json --title "世界城市地图" --layout "A4 Landscape" --dpi 150
  
  # 不使用布局模板（MAP_ONLY 模式）
  python prepare_webmap.py webmap.json --title "地图" --layout "MAP_ONLY"
        """
    )
    
    parser.add_argument("input", help="输入 Web Map JSON 文件路径")
    parser.add_argument("-o", "--output", help="输出文件路径（默认：输入文件_prepared.json）")
    parser.add_argument("--title", default="", help="地图标题（默认：空）")
    parser.add_argument("--author", default="", help="作者信息（默认：空）")
    parser.add_argument("--copyright", default="", help="版权信息（默认：空）")
    parser.add_argument("--layout", default="A4 Landscape", help="布局模板名称（默认：A4 Landscape）")
    parser.add_argument("--dpi", type=int, default=96, help="输出 DPI（默认：96）")
    
    args = parser.parse_args()
    
    # 检查输入文件是否存在
    if not os.path.exists(args.input):
        print(f"错误: 输入文件不存在: {args.input}")
        sys.exit(1)
    
    # 执行补全
    output_file = prepare_webmap(
        input_file=args.input,
        output_file=args.output,
        title=args.title,
        author=args.author,
        copyright_text=args.copyright,
        layout_template=args.layout,
        dpi=args.dpi
    )
    
    print(f"\n下一步：使用内置脚本导出")
    print(f"  python scripts/export_webmap.py {output_file} --format JPG --layout \"{args.layout}\" -o output.jpg")


if __name__ == "__main__":
    main()
