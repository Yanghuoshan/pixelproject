# 像素立绘与换装

## 256 × 256 游戏立绘

当前像素版入口是 `wardrobe-256/index.html`。用三形态原图直接构建。128 版、256 × 768 版与 Python 版有各自独立的目录。

- 依赖 Node.js 和 `pngjs@7`。在根目录运行 `node tools/pixel256.cjs --study` 重建预览、图层、精灵图和局部检查图，再运行 `node tools/test_pixel256.cjs`。省略 `--study` 会跳过更新 `study/`。
- `tools/pixel256.cjs` 中的手绘坐标转换为画布坐标时，横坐标加 53，纵坐标不变。预览模板为 `tools/pixel256_view.html`。
- 按 `wardrobe-256/parts.json` 的图层顺序从后向前合成。基础层常驻，穿靴时只绘制基础层的前 151 行。肩甲和胸牌依赖外套。
- `sprites.png` 从左到右为全装、长发基础、短发基础、针织轻装。每格 256 × 256，脚底锚点为每格左上角起算的 (128, 241)。预览和游戏中使用最近邻采样。
- `comparison.png`、`outfits.png` 和 `parts-sheet.png` 是放大或裁切过的检查图。游戏素材使用透明的 `parts/` 或 `sprites.png`。

## 初版 Python 流程

根目录的主流程将固定姿势的角色拆成可组合图层，导出离线换装页和可编辑的 OpenRaster 工程。直接打开 `wardrobe/index.html` 即可预览原装和轻装。当前清单包含 33 个图层，按 14 个槽位联动。

## 按任务定位文件

| 路径 | 用途 |
| --- | --- |
| `Unknown-2.png` | 原始图片 |
| `Unknown-2.256x384.png` | 默认构建输入，尺寸为 256 × 384，Alpha 只能为 0 或 255 |
| `tools/portrait_masks.py` | 定义画布、部件 ID、图层顺序和原图可见像素的归属 |
| `tools/portrait_repairs.py` | 绘制脱下外层服饰后露出的遮挡区域 |
| `tools/build_portrait.py` | 定义槽位、原装与轻装预设、短靴绘制逻辑，合成并导出资源 |
| `tools/portrait_view.html` | 离线页面模板，构建时将清单和图片嵌入 `__ASSETS__` |
| `tools/cogview.py` | 独立的 CogView 在线生图工具，常规立绘构建无需调用 |
| `wardrobe/` | 已纳入版本管理的主项目交付目录 |

## 图层与产物

- 以画面方向判断左右。按 `wardrobe/parts.json` 的 `layers` 顺序从后向前叠加，使用统一画布和原点。预设通过 `slot` 控制同组图层。
- `visible/` 保存原图可见像素，`repair/` 保存补绘内容，`parts/` 保存最终部件。排查接缝时可对照三个目录下的同名 PNG。
- `original.png` 应与工作图逐像素一致。`light.png` 用于检查轻装效果，`parts-sheet.png` 用于总览部件，`portrait.ora` 用于分层编辑。
- 修改页面或图层时优先改 `tools/` 中的源文件。重建会覆盖同名导出文件，包括 ORA 和 HTML。若有手工编辑，先另存或用 `--out` 指定其他目录。

## 构建与检查

在仓库根目录使用 Python 3。缺少依赖时运行 `python -m pip install Pillow numpy`。

```powershell
python -X utf8 tools/build_portrait.py
python -B -X utf8 -m unittest discover -s tools
Start-Process .\wardrobe\index.html
```

测试直接读取根目录的 `wardrobe/` 和默认工作图。修改生成逻辑后先重建再测试。仅检查现有交付物时可跳过构建。使用 `--source` 或 `--out` 试验时，测试不会自动切换到试验文件。

- `tools/test_portrait_parts.py` 检查原装还原、像素归属、补绘、轻装、肩部与四肢衔接，以及离线页和 ORA 与清单的一致性。
- `tools/test_cogview.py` 检查生图请求鉴权、下载格式和错误处理。

## 参考资料与检查记录

- `reference/character_01/` 存放 WebP 参考图，`reference/各分辨率示意图.png` 用于分辨率对照。
- `reference/kalts2/` 是独立的 Spine 参考项目，有自己的资源、查看器、导出脚本、依赖和测试。其中的 `wardrobe/` 是参考示例，与根目录交付物分开维护。
- `pixel-study-*/`、`limb-check-*/`、`shoulder-check-*/` 和 `wardrobe/*-comparison.png` 保存像素分析与局部对比图。`.playwright-cli/` 保存浏览器页面快照。这些记录不由主构建脚本生成。

## 三形态新版
 
- 新图 `imgtask_7fb61905f9cb4b9082c03f4351d52491-0.png` 对应 `tools/split.cjs` 和 `tools/split_view.html`，输出至 `wardrobe-v2/`，与旧版 Python 流程独立。
- 在根目录运行 `npm.cmd install --no-save --no-package-lock pngjs@7` 后运行 `node tools/split.cjs`。打开 `wardrobe-v2/index.html` 预览。
- 新版按 256 × 768 画布叠加。将已选项按 `parts.json` 中 slots 的键顺序用逗号连接，在 combinations 中取得由后到前的部件 ID。上装依赖长发。
