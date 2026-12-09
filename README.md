GeoScene Pro Skills

GeoScene Pro 智能助理技能库

项目简介

GeoScene Pro Skills 是面向 GeoScene Pro 智能助理构建的专业技能集合，旨在通过标准化的 Skills，将 GIS 专业知识、业务处理流程和 GeoScene Pro 工具能力相结合，使智能助理能够理解用户的地理空间任务需求，并调用相应工具完成专业 GIS 操作。

本仓库持续收集、整理和扩展适用于 GeoScene Pro 的各类 Skills，覆盖地图制图、遥感影像处理、空间分析、数据管理等 GIS 专业领域，为 GeoScene Pro 智能助理提供可复用、可扩展的专业技能。

Skills 分类

本仓库按照 GIS 业务领域组织和管理 Skills，主要包括以下方向：

分类

内容说明

Cartography（地图制图）

地图符号化、专题地图制作、地图布局与制图表达等

Imagery（影像处理）

遥感影像处理、影像分析、影像分类与智能解译等

Spatial Analysis（空间分析）

空间关系分析、地理处理、空间建模等

Data Management（数据管理）

空间数据组织、数据处理、格式转换与管理等

其他专业技能

持续扩展的 GIS 专业领域技能

具体 Skills 以各分类目录中的实际内容为准。

版本兼容性

不同 Skills 可能依赖 GeoScene Pro 不同版本提供的工具、接口或功能，因此并非所有 Skills 都能在所有版本中运行。

为保证技能的正常使用，请在使用前确认对应 Skill 的版本要求。

每个 Skill 应在自身的说明文件中标注最低支持的 GeoScene Pro 版本。

如果某个 Skill 仅适用于特定版本或版本范围，应明确说明。

使用者应根据当前安装的 GeoScene Pro 版本选择兼容的 Skills。

例如：

Skill

最低支持版本

Skill A

GeoScene Pro 6.1

Skill B

GeoScene Pro 7.1

以上仅为版本标注示例，实际要求以各 Skill 的说明文件为准。

目录结构

仓库按照业务领域组织 Skills，每个 Skill 独立维护，并通过自身的说明文件介绍技能用途、适用场景、工具依赖和版本要求。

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

实际目录结构以仓库当前内容为准。

使用说明

根据业务需求，在对应分类目录中查找所需 Skill。

阅读 Skill 自身的说明文件，了解其功能、适用场景、输入要求和执行流程。

确认当前 GeoScene Pro 版本满足该 Skill 的最低版本要求。

按照相应 Skill 的使用说明，将其配置到支持 Skills 的 GeoScene Pro 智能助理环境中。

Skill 贡献与维护

欢迎持续补充和完善 GeoScene Pro Skills。

为保证技能库的规范性，新增或更新 Skill 时，建议遵循以下要求：

使用清晰、规范的目录和文件命名。

提供完整的 Skill 功能描述和适用场景。

明确标注最低支持的 GeoScene Pro 版本。

说明所依赖的 GeoScene Pro 工具、接口或其他运行环境。

提供必要的参数说明、操作步骤和使用示例。

说明

本仓库中的 Skills 面向 GeoScene Pro 智能助理使用。各 Skill 的具体功能、运行条件和版本兼容性，以其自身说明文件为准。

GeoScene Pro Skills — Making GIS Capabilities Accessible to AI Assistants.
