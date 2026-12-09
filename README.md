# GeoScene Pro Skills

**GeoScene Pro 智能助理技能库**

## 项目简介

GeoScene Pro Skills 是面向 GeoScene Pro 智能助理构建的专业技能集合，旨在将 GIS 专业知识、业务处理流程与 GeoScene Pro 工具能力相结合，使智能助理能够理解用户的地理空间任务需求，并调用相应工具完成专业 GIS 操作。

本仓库持续收集、整理和扩展适用于 GeoScene Pro 的各类 Skills，覆盖地图制图、遥感影像处理、空间分析、数据管理等 GIS 专业领域，为 GeoScene Pro 智能助理提供可复用、可扩展的专业技能。

## Skills 分类

| 分类 | 内容说明 |
|---|---|
| **Cartography**（地图制图） | 地图符号化、专题地图制作、地图布局与制图表达 |
| **Imagery**（影像处理） | 遥感影像处理、影像分析、影像分类与智能解译 |
| **Spatial Analysis**（空间分析） | 空间关系分析、地理处理、空间建模 |
| **Data Management**（数据管理） | 空间数据组织、数据处理、格式转换与管理 |
| **Others**（其他） | 持续扩展的 GIS 专业领域技能 |

## 版本兼容性

不同 Skills 可能依赖 GeoScene Pro 不同版本提供的工具、接口或功能，因此并非所有 Skills 都能在所有版本中运行。

使用前请确认当前安装的 GeoScene Pro 版本满足对应 Skill 的版本要求。

- 每个 Skill 应在自身的说明文件中标注最低支持的 GeoScene Pro 版本。
- 如果某个 Skill 仅适用于特定版本或版本范围，应明确说明。
- 具体版本要求以各 Skill 的说明文件为准。

**版本标注示例：**

| Skill | 最低支持版本 |
|---|---|
| Skill A | GeoScene Pro 6.1 |
| Skill B | GeoScene Pro 7.1 |

## 仓库目录结构

本仓库按照 GIS 业务领域组织 Skills，每个 Skill 独立维护，并通过自身的 `SKILL.md` 文件介绍技能用途、适用场景、工具依赖和版本要求。

```text
geoscene-pro-skills/
├── README.md
├── Cartography/
│   ├── skill-a/
│   │   └── SKILL.md
│   └── skill-b/
│       └── SKILL.md
├── Imagery/
│   ├── skill-c/
│   │   └── SKILL.md
│   └── skill-d/
│       └── SKILL.md
└── Spatial-Analysis/
    └── ...
```

## 使用说明

1. 根据业务需求，在对应分类目录中查找所需 Skill。
2. 阅读 Skill 自身的 `SKILL.md`，了解功能、适用场景、输入要求和执行流程。
3. 确认当前 GeoScene Pro 版本满足该 Skill 的最低版本要求。
4. 按照 Skill 的使用说明，将其配置到支持 Skills 的 GeoScene Pro 智能助理环境中。

## Skill 维护规范

新增或更新 Skill 时，建议遵循以下规范：

- 使用清晰、规范的目录和文件命名。
- 提供完整的功能描述和适用场景。
- 明确标注最低支持的 GeoScene Pro 版本。
- 说明所依赖的 GeoScene Pro 工具、接口或其他运行环境。
- 提供必要的参数说明、操作步骤和使用示例。

## 说明

本仓库中的 Skills 面向 GeoScene Pro 智能助理使用。各 Skill 的具体功能、运行条件和版本兼容性，以其自身说明文件为准。

---

**GeoScene Pro Skills — Making GIS Capabilities Accessible to AI Assistants.**
