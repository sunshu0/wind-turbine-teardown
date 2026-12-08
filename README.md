# Wind Turbine Teardown — 海上 10.0 MW 单桩风机 & 陆上 Vestas V90-3.0 MW

基于 [`elvarofficial/teardown`](https://github.com/elvarofficial/teardown) 技能框架构建的 **1:1 真实工程比例交互式 3D 风力发电机组拆解仿真器**。当前 `feat/offshore-wind-turbine` 分支新增完整的 **10.0 MW 海上单桩风力发电机组交互式拆解页（`offshore-live`）**，全视角立体呈现**海平面动态波浪、过渡段与靠船构件、入泥 28 m 单桩基础、四层海床地质剖面、地下隐蔽设施以及 690 V → 3.3 kV → 66 kV 全链路电线与动态电流走向**。

---

## 🌊 海上 10.0 MW 单桩风力发电机组（`offshore-live` · 新增）

### 工程核心亮点

- **全高程 1:1 海陆空一体建模（`Y = 0 m` 为平均海平面 MSL，总纵深 `249 m`：`+187 m` 叶尖至 `-62 m` 持力基岩）**：
  - **上部机组（`teardown/sims/offshore-shared/turbine.js`）**：`Ø164 m` 三叶片变桨叶轮、红白航空警示叶尖、可开启导流罩、`18.5 m` 机舱与直升机吊装平台（Helideck）、两级 `36.0 : 1` 行星中速齿轮箱、中速永磁同步发电机（PMSG）、全功率变流器、锥形钢塔与**塔底 `3.3 → 66 kV` 干式升压变压器 + `66 kV` GIS 开关柜**。
  - **海平面、单桩地基与海床地下设施（`teardown/sims/offshore-shared/marine.js`）**：风生动态波浪海面与单桩碎浪泡沫环、`30 m` 水深透明剖面水体盒（支持独立开关）、交通黄过渡段（Transition Piece）、灌浆连接段（Grout Joint）、靠船护舷与登乘爬梯（Boat Landing）、牺牲阳极、`Ø7.5 m` 厚壁单桩基础（贯通 `30 m` 海水并**深埋海床地下 `28 m`**，剖切可见桩内土塞）、泥面抛石**防冲刷保护层（Scour Protection）**、四层海洋岩土地质剖面（表层海相淤泥 / 中密粉细砂 / 密实砂砾硬黏土 / 强风化持力基岩）、外挂 **J 型管（J-Tube）与喇叭口**、铰接式电缆保护套管（CPS）、**地下 `2.2 m` 深埋电缆沟与混凝土压重盖板**、海底接续监测盒与阴极保护接地极。
  - **全链路电线与动态电流走向可视化（`teardown/sims/offshore-shared/electrical.js`）**：完整构建 6 段 3D 电缆与母排（`690 V` 发电机三相铜排 → 变流器 → `3.3 kV` 偏航螺旋**扭缆环 Drip Loop** → 塔筒垂缆与卡箍 → 塔底 `3.3→66 kV` 升压变压器与 GIS → `66 kV XLPE` J 型管穿海 → 地下 `2.2 m` 埋地阵列海缆外送至海上升压站 OSS），沿曲线切线渲染 **101 个动态发光方向脉冲箭头**，流速与亮度实时随输出功率联动。
- **单一物理源与 54 项全自动校验（`aero.js` / `check.mjs`）**：
  - 单一风速输入（`0–25 m/s`）统一驱动主动变桨（`0°→25°`，切出 `88°` 顺桨）、恒定 `10.000 MW` 并网出力（`11.5–25 m/s`）、三级电压/电流/损耗严格守恒（额定 `8,881 A @ 690 V` → `1,811 A @ 3.3 kV` → `89.26 A @ 66 kV`，综合效率 `91.2%`）、有效波高 `Hs (0.4→5.8 m)`、气动推力与泥面倾覆弯矩（额定 `197.8 MN·m`），以及两级行星齿轮 400 相位全周期 **0.00e+0 齿面穿透**校验。
- **中文工程控制台与 8 大视角（`console.js` / `tour.js` / `live.js`）**：
  - 左侧 6 张实时遥测卡 + 三级电气传输链路面板；右侧功率曲线、**8 大子系统机位**（`海陆全景` / `机舱传动` / `塔筒变电` / `海面过渡` / `单桩地基` / `地下设施` / `电流全链路` / `爆炸拆解`）、`实体/透视/剖切` 模式、`海面水体` 与 `电流走向` 独立图层开关、风速/爆炸/倍速滑块、40 秒自动导览与无缝 OrbitControls 自由旋转缩放。

### 多视角实机截图验收（Playwright + Chrome · 0 Console Errors）

| 海陆全景（`+187 m → -62 m`） | 电流全链路（`690 V → 3.3 kV → 66 kV → OSS`） |
|---|---|
| ![海陆全景](docs/assets/offshore/01-hero.png) | ![电流全链路](docs/assets/offshore/07-electrical.png) |

| 机舱传动链（两级行星 + 永磁发电机 + 扭缆环） | 塔筒变电（`3.3→66 kV` 干式升压变 + GIS） |
|---|---|
| ![机舱传动](docs/assets/offshore/02-nacelle.png) | ![塔筒变电](docs/assets/offshore/03-tower-elec.png) |

| 海面过渡段（波浪 + 灌浆连接 + 靠船梯 + J 型管） | 单桩地基（入泥 `28 m` + 四层地质 + 防冲刷层） |
|---|---|
| ![海面过渡](docs/assets/offshore/04-sea-tp.png) | ![单桩地基](docs/assets/offshore/05-foundation.png) |

| 地下隐蔽设施（CPS + 地下 `2.2 m` 电缆沟 + 接续盒） | 海陆空爆炸拆解 |
|---|---|
| ![地下设施](docs/assets/offshore/06-subsurface.png) | ![爆炸拆解](docs/assets/offshore/08-exploded.png) |

### 快速构建与校验（海上风机 `offshore-live`）

```bash
cd teardown
npm install
cd ..

# 1. 运行物理、电气三级守恒与两级行星齿轮 400 相位零干涉校验（54/54 断言）
node teardown/sims/offshore-shared/check.mjs

# 2. 打包单文件离线交互页面 → teardown-out/dist/offshore-live.html (~938 KB，双击即可离线打开)
node teardown/sims/build.mjs offshore-live

# 3. 运行 Playwright 9 视角自动化浏览器截图验收（需本机 Chrome/Edge 或 Playwright Chromium）
CHROMIUM="C:/Program Files/Google/Chrome/Application/chrome.exe" \
  node teardown/sims/offshore-shared/live-test.mjs teardown-out/offshore-qa
```

### 多会话并行拆解里程碑（GitHub Issues #1–#7）

| Issue | 模块文件 | 核心职责 |
|---|---|---|
| [#1](https://github.com/sunshu0/wind-turbine-teardown/issues/1) | `offshore-shared/aero.js`, `check.mjs` | 10 MW 气动-水动-两级行星齿轮-三级电气物理引擎与 54 项自检 |
| [#2](https://github.com/sunshu0/wind-turbine-teardown/issues/2) | `offshore-shared/turbine.js` | Ø164 m 叶轮、机舱、两级行星齿轮、PMSG、变流器、钢塔与塔底升压变电平台 |
| [#3](https://github.com/sunshu0/wind-turbine-teardown/issues/3) | `offshore-shared/marine.js` | 动态海平面波浪、水体剖面、过渡段、单桩深埋 28 m、防冲刷、四层地层与地下设施 |
| [#4](https://github.com/sunshu0/wind-turbine-teardown/issues/4) | `offshore-shared/electrical.js` | 6 段全链路高压电缆与 101 个动态方向电流脉冲可视化 |
| [#5](https://github.com/sunshu0/wind-turbine-teardown/issues/5) | `offshore-shared/stage.js` | 海陆空一体化 3D 渲染舞台、共享剖切平面、GTAO 同步与自适应阴影 |
| [#6](https://github.com/sunshu0/wind-turbine-teardown/issues/6) | `offshore-shared/console.js`, `tour.js`, `live.js`, `offshore-live/main.js` | 中文工程 HUD、8 视角、海面/电流独立开关、3D 标注引线与自动导览 |
| [#7](https://github.com/sunshu0/wind-turbine-teardown/issues/7) | `offshore-shared/live-test.mjs`, `docs/offshore-architecture.md`, `README.md` | 离线单文件打包、Playwright 9 视角浏览器验收与文档交付 |

---

## 🌬️ 陆上 Vestas V90-3.0 MW 风力发电机组（`wind-live` / `wind-film` · 原有）

- **True 1:1 scale geometry (`1 unit = 1 m`)**: Ø90 m 3-blade rotor (`43.85 m` blades), `80 m` hub height, `77 m` tapered steel tower, `9.5 × 3.7 × 3.8 m` nacelle, Ø2.45 m 151-tooth blade pitch slew bearings.
- **Physics-driven kinematics (`teardown/sims/wind-shared/aero.js`)**: Single wind-speed input (`0..25 m/s`) drives active pitch regulation (`0° → 24°`), constant `3.0 MW` rated output (`13.5..25 m/s`), and exact `104.812 : 1` 3-stage planetary + helical gearbox meshing.

```bash
# Build onshore interactive simulator → teardown-out/dist/wind-live.html
node teardown/sims/build.mjs wind-live
node teardown/sims/wind-shared/check.mjs
```
