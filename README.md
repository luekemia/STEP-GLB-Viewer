# STEP Viewer — 本地 CAD / 3D 打印模型查看器

[![Demo](https://img.shields.io/badge/在线演示-GitHub_Pages-2ea44f)](https://luekemia.github.io/step-viewer/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

在浏览器中**100% 本地解析** STEP / STL / GLB 工程与 3D 打印模型，支持网格质量检查、装配层级显隐以及 STL / GLB 导出。**无需安装大型 CAD 软件，所有文件不上传服务器。**

- **在线演示（GitHub Pages）**：https://luekemia.github.io/step-viewer/
- **Chrome 扩展（Manifest V3）**：下载仓库后加载 `dist/` 目录即可使用

![STEP Viewer 界面预览 — ToyCar PBR 材质与装配展示](docs/hero-toycar.png)

---

## 核心功能

- **多格式本地解析**
  - **CAD 曲面（B-Rep）**：`.step` / `.stp` / `.iges` / `.igs` / `.brep`（基于 Open CASCADE WASM 精确三角化，支持标准/精细/快速三档精度）
  - **3D 打印网格**：`.stl`（自动识别二进制与 ASCII 格式，支持平滑着色开关）
  - **轻量展示格式**：`.glb`（保留 PBR 材质、贴图、透明效果与多材质节点层级）
- **交互式 3D 查看**：旋转 / 缩放 / 平移、等轴 / 正视 / 俯视 / 侧视一键切换、实体 / 线框 / 叠加显示、地面网格与坐标轴开关、高清截图
- **装配层级与零件显隐**：树状结构展开/收起、单零件或整个子装配体勾选显隐
- **基础网格检查**：自动检测异常坐标、零面积退化三角形、边界开放边、非流形边，判断网格是否封闭
- **一键导出（完整版功能）**
  - **导出二进制 STL**：将 STEP 曲面按世界坐标合并导出，供 3D 打印切片软件使用
  - **导出 GLB**：保留零件名称、颜色、法线与空间位置，适合网页与移动端轻量展示
  - **仅导出可见零件**：隐藏不需要的零件后单独导出
  - > 注：公开演示与发布版默认屏蔽导出按钮（如需导出功能请联系作者）；完整导出实现见 Git 标签 `v0.1.0-full`。

## 联系方式

如需开通导出功能、定制开发或获取 Pro 版（减面轻量化、高精度批量转换、自包含 HTML 展示导出），请通过 GitHub 联系作者：**[@luekemia](https://github.com/luekemia)**（或到 [Issues](https://github.com/luekemia/step-viewer/issues) 留言）。

## 使用方式

### 方式一：在线网页版（零安装）

直接打开 [https://luekemia.github.io/step-viewer/](https://luekemia.github.io/step-viewer/)，点击「打开 CAD / STL 文件」或直接把模型文件拖入窗口即可。

### 方式二：安装 Chrome 扩展

1. 安装依赖并构建：
   ```bash
   npm install
   npm run build
   ```
2. 打开 Chrome 的 `chrome://extensions/` 页面，开启右上角「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择项目根目录下的 `dist/` 文件夹。
4. 点击浏览器工具栏的 **STEP Viewer** 图标即可打开查看器。

## 本地开发

```bash
npm install        # 安装依赖（postinstall 会自动应用 MV3 CSP 兼容补丁）
npm run dev        # 启动本地开发服务器
npm run build      # 类型检查 + 构建扩展与网页版（输出到 dist/）
```

- **项目结构**
  - `src/occt.worker.ts`：Web Worker 中加载 `occt-import-js` WASM，解析 STEP / IGES / BREP
  - `src/glb.ts` / `src/stl.ts`（内联于 `viewer.ts`）：GLB / STL 本地解析
  - `src/ModelScene.ts`：Three.js 场景、PBR 环境光、相机取景、边线与显隐控制
  - `src/inspect.ts`：基础网格质量检查（退化面、开放边、非流形边）
  - `src/exporters.ts`：二进制 STL 与 GLB 导出
  - `patches/occt-import-js+0.0.23.patch`：将 Embind 的 `new Function()` 替换为纯 JS 闭包，兼容 Chrome MV3 CSP

## 路线图

免费版聚焦本地查看、基础网格检查与标准精度导出；Pro 版规划高精度/批量转换、减面轻量化与自包含 HTML 展示导出。详见 [ROADMAP.md](ROADMAP.md)。

## 许可证与素材声明

- 本项目代码采用 [MIT License](LICENSE) 开源。
- 内置示例模型与第三方组件的许可证详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)，扩展内也可点击右上角「致谢」查看。
- **OCCT 声明**：`occt-import-js` 基于 Open CASCADE Technology (OCCT, LGPL-2.1)，本项目未修改其几何内核，仅以 WASM 形式调用。
