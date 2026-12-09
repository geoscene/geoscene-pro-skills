## 项目简介

GeoScene Pro Skills 是面向 GeoScene Pro 智能助理V2.0及以上版本构建的专业技能集合，旨在将 GIS 专业知识、业务处理流程与 GeoScene Pro 工具能力相结合，使智能助理能够理解用户的地理空间任务需求，并调用相应工具完成专业 GIS 操作。GeoScene Pro 智能助理 V2.0 下载地址：[点击下载](https://www.geosceneonline.cn/solutions/#/solutionDetail/72bc9f139ad040a6b7b614c0f166260e)

本仓库持续收集、整理和扩展适用于 GeoScene Pro 的各类 Skills，覆盖地图制图、遥感影像处理、空间分析等 GIS 专业领域，为 GeoScene Pro 智能助理提供可复用、可扩展的专业技能。

## 版本兼容性

不同 Skills 可能依赖 GeoScene Pro 不同版本提供的工具、接口或功能，因此并非所有 Skills 都能在所有版本中运行。

使用前请确认当前安装的 GeoScene Pro 版本满足对应 Skill 的版本要求，每个 Skill 自身的说明文件中已标注最低支持的 GeoScene Pro 版本。


| Skill | 能力 | 最低支持版本 |
|---|---|---|
| dinsar-workflow | D-InSAR地表沉降监测工作流 | 必须GeoScene Pro 7.1及以上 |
| uav-ortho-dom-production | 无人机正射影像生产 | 建议GeoScene Pro 6.1及以上 |
| lod2-slpk-builder | 基于点云生成LOD2模型 | 必须GeoScene Pro 6.1及以上 |
| las-building-footprint | 基于点云生成建筑物面 | 必须GeoScene Pro 6.1及以上 |
| mapping-dianziditu | 电子地图自动化制图 | 建议GeoScene Pro 6.1及以上 |

## 仓库目录结构

本仓库按照 GIS 业务领域组织 Skills，每个 Skill 独立维护，并通过自身的 `SKILL.md` 文件介绍技能用途、适用场景、工具依赖和版本要求。

```text
geoscene-pro-skills/
├── README.md
├── NOTICE.md
├── dinsar-workflow/             
├── mapping-diandizitu/           
├── las-building-footprint/       
├── lod2-slpk-builder/            
└── uav-ortho-dom-production/     
```

## 使用说明

1. 根据业务需求查找所需 Skill。
2. 阅读 Skill 自身的 `SKILL.md`，了解功能、适用场景、输入要求和执行流程。
3. 确认当前 GeoScene Pro 版本满足该 Skill 的最低版本要求。
4. 按照 Skill 的使用说明，将其配置到支持 Skills 的 GeoScene Pro 智能助理环境中。


## 说明

本仓库中的 Skills 面向 GeoScene Pro 智能助理使用。各 Skill 的具体功能、运行条件和版本兼容性，以其自身说明文件为准。

---

**GeoScene Pro Skills — Making GIS Capabilities Accessible to AI Assistants.**
