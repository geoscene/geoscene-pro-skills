#!/usr/bin/env python3
"""
GeoScene PrintingTools GP 服务 - 导出 Web 地图任务

本脚本调用 GeoScene PrintingTools GP 服务，将 Web Map JSON 规范导出为
图片文件（JPG/PNG/PDF），支持指定布局模板和输出格式。

使用方法：
    python export_webmap.py <webmap_json文件> [--format JPG|PNG|PDF] [--layout "A4 Landscape"] [--output 输出文件.jpg]

Web Map JSON 文件应包含完整的 Web Map 规范，包括：
- operationalLayers：图层定义数组（WebTiledLayer、ArcGISFeatureLayer 等）
- mapOptions：地图范围、空间参考等
- exportOptions：DPI 设置
- layoutOptions：标题、图例、指北针等布局元素
"""

import urllib.request
import urllib.parse
import json
import sys
import os
import argparse

# 默认 GP 服务端点
DEFAULT_GP_URL = "https://www.geosceneonline.cn/server/rest/services/Utilities/PrintingTools/GPServer/Export%20Web%20Map%20Task/execute"

# 支持的输入格式
SUPPORTED_FORMATS = ["JPG", "PNG", "PDF", "PNG32", "SVG", "EPS", "GIF", "TIFF"]


def execute_export(web_map_json, format_str="JPG", layout_template="A4 Landscape", gp_url=None):
    """
    同步执行「导出 Web 地图」GP 任务。

    参数：
        web_map_json: dict，Web Map JSON 规范
        format_str: str，输出格式（JPG、PNG、PDF 等）
        layout_template: str，布局模板名称（如 "A4 Landscape"、"MAP_ONLY"）
        gp_url: str，GP 服务执行端点 URL（为 None 时使用默认值）

    返回：
        dict，包含以下键：
            - success: bool，是否成功
            - output_url: str，输出图片 URL（成功时）
            - output_data: bytes，输出图片二进制数据（成功时）
            - error: dict，错误信息（失败时）
    """
    url = gp_url or DEFAULT_GP_URL

    # 构造 POST 参数
    params = {
        "Web_Map_as_JSON": json.dumps(web_map_json, ensure_ascii=False),
        "Format": format_str,
        "Layout_Template": layout_template,
        "f": "json"
    }

    post_data = urllib.parse.urlencode(params).encode("utf-8")

    # 发送 POST 请求
    req = urllib.request.Request(url, data=post_data, method="POST")
    req.add_header("Content-Type", "application/x-www-form-urlencoded")

    with urllib.request.urlopen(req, timeout=300) as response:
        result = response.read().decode("utf-8")
        result_json = json.loads(result)

    # 检查是否有错误
    if "error" in result_json:
        return {"success": False, "error": result_json["error"]}

    # 检查是否有结果
    if "results" not in result_json:
        return {"success": False, "error": {"message": "响应中没有结果", "details": [str(result_json)]}}

    # 遍历结果，找到输出图片 URL 并下载
    for r in result_json["results"]:
        if "value" in r and "url" in r["value"]:
            output_url = r["value"]["url"]
            img_req = urllib.request.Request(output_url)
            with urllib.request.urlopen(img_req, timeout=120) as img_response:
                img_data = img_response.read()
            return {"success": True, "output_url": output_url, "output_data": img_data}

    return {"success": False, "error": {"message": "结果中没有找到输出 URL"}}


def main():
    """命令行入口函数"""
    parser = argparse.ArgumentParser(description="通过 GeoScene PrintingTools GP 服务将 Web Map 导出为图片")
    parser.add_argument("webmap_json", help="Web Map JSON 规范文件路径")
    parser.add_argument("--format", default="JPG", choices=SUPPORTED_FORMATS, help="输出格式（默认：JPG）")
    parser.add_argument("--layout", default="A4 Landscape", help="布局模板（默认：A4 Landscape）")
    parser.add_argument("--output", "-o", help="输出文件路径（未指定时自动生成）")
    parser.add_argument("--gp-url", help="GP 服务执行端点 URL（未指定时使用默认地址）")
    args = parser.parse_args()

    # 读取 Web Map JSON 文件
    with open(args.webmap_json, "r", encoding="utf-8") as f:
        web_map_json = json.load(f)

    print(f"正在导出 Web 地图...")
    print(f"  格式：{args.format}")
    print(f"  布局：{args.layout}")

    result = execute_export(web_map_json, args.format, args.layout, args.gp_url)

    # 处理失败情况
    if not result["success"]:
        err = result["error"]
        print(f"错误：{err.get('message', '未知错误')}")
        if "details" in err:
            for d in err["details"]:
                print(f"  详情：{d}")
        sys.exit(1)

    # 确定输出文件路径
    ext = args.format.lower()
    if ext in ("png32",):
        ext = "png"

    if args.output:
        output_path = args.output
    else:
        base = os.path.splitext(os.path.basename(args.webmap_json))[0]
        output_path = f"{base}.{ext}"

    # 保存图片文件
    with open(output_path, "wb") as f:
        f.write(result["output_data"])

    print(f"导出成功！")
    print(f"  输出文件：{output_path}")
    print(f"  文件大小：{len(result['output_data'])} 字节")
    print(f"  图片 URL：{result['output_url']}")


if __name__ == "__main__":
    main()
