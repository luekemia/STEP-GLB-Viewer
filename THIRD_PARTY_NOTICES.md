# 第三方素材与开源许可清单

本文件登记 STEP / GLB Viewer 项目中内置的示例模型、测试素材及第三方开源组件的来源与许可证。
发布 Chrome 扩展前，请确保仅分发下表标注为“允许商用/随扩展分发”的素材。

## 一、内置示例模型（`public/sample-models/`，会打包进 `dist`）

| 文件 | 来源 / 作者 | 许可证 | 发布合规要求 |
|---|---|---|---|
| `01-boombox.glb` | Microsoft（glTF 转换与 Khronos 分发） | CC0 1.0（公有领域） | 可商用、修改、再分发，无强制署名要求 |
| `02-toycar.glb` | 初始车模 © 2020 Guido Odendahl；场景与材质 © 2020 Eric Chadwick | CC0 1.0（公有领域） | 可商用、修改、再分发，无强制署名要求 |
| `03-complex-corset.stl` | © 2017 UX3D / Microsoft（由 Khronos `Corset.glb` 转换为 100mm 二进制 STL） | CC0 1.0（公有领域） | 可商用、修改、再分发，无强制署名要求 |
| `04-stanford-bunny.stl` | 斯坦福大学图形实验室（Stanford Computer Graphics Laboratory）三维扫描数据，经 `common-3d-test-models` 分发并转为 120mm STL | 学术公开测试数据 | 仅用于软件网格与性能测试；如需严格纯商用发布包，建议后续替换为 CC0 高面数模型 |

### 归档未打包的测试模型（`sample-models/`，不进入 `dist`）
- `01-cube.stp` ~ `05-dm1-id-214.stp`：CAX-IF / occt-import-js 测试集（工业互操作测试件），已从默认内置示例中移除。
- `06-low-poly-benchy.stl`（CC BY）、`07-slotted-disk.stl`（自生成）、`08-pr2-head-pan.stl`（BSD）：保留在本地归档目录供回归测试。

## 二、本地测试模型（`glb-preview-site/`，不打包进扩展 `dist`）

| 文件 | 来源 / 作者 | 许可证 | 使用限制 |
|---|---|---|---|
| `CarConcept.glb` | Eric Chadwick / Darmstadt Graphics Group | CC BY 4.0 | 可商用，但必须署名作者、标注许可证并说明是否修改；不得暗示 Khronos 背书 |
| `Fox.glb` | 模型 © PixelMannen；绑定/动画 © tomkranis；glTF 转换 © AsoboStudio & scurest | CC BY 4.0 | 可商用，但须完整署名上述作者并附许可证链接 |

### 已移除、禁止用于商业分发的模型
以下模型曾下载用于本地测试，因许可证限制已从本地目录及代码中删除，**严禁重新加入扩展或商业示例**：
- `DamagedHelmet.glb`：包含 CC BY-NC 4.0（禁止商用）成分。
- `BrainStem.glb`：受 Smith Micro Poser EULA 限制，不适合随第三方软件打包分发。
- `VirtualCity.glb`：3DRT 专用许可，明确仅限测试 glTF 工具，禁止用于商业应用。

## 三、开源软件组件

| 组件 | 许可证 | 使用方式与合规说明 |
|---|---|---|
| [Three.js](https://github.com/mrdoob/three.js) | MIT | 用于 3D 渲染、STLLoader、GLTFLoader/GLTFExporter。保留版权与许可声明。 |
| [occt-import-js](https://github.com/kovacsv/occt-import-js) | LGPL-2.1 | 基于 Open CASCADE Technology (OCCT, LGPL-2.1)，在 Web Worker 中以 WASM 形式本地解析 CAD。未修改 OCCT 几何内核；仅对 Embind JS 胶水层应用了 MV3 CSP 兼容补丁（见 `patches/occt-import-js+0.0.23.patch`）。 |
| [patch-package](https://github.com/ds300/patch-package) | MIT | 构建期依赖，用于在 `npm install` 后自动应用 WASM/MV3 兼容补丁。 |
| Vite / TypeScript | MIT / Apache-2.0 | 构建期工具，不进入运行时产物。 |
