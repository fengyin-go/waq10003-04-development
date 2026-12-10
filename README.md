# 测绘数据台

工程测绘队管理控制网与观测数据，沿导线核对待检与复测结果。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 控制点 | `cpoint` | 控制点 | 点名、等级、所在区域 |
| 水准路线 | `leveling` | 水准路线 | 起点点名、终点点名、测段长度 |
| 导线测站 | `traverse_st` | 导线测站 | 测站编号、仪器型号、观测日期 |
| GNSS基线 | `gnss` | GNSS基线 | 起点站名、终点站名、基线长度 |
| 全站仪读数 | `tsreading` | 全站仪读数 | 水平角、垂直角、斜距 |
| 水准标石 | `benchmark` | 水准标石 | 标石编号、标石类型、埋设日期 |
| 测量标志 | `monument` | 测量标志 | 标志类型、所在地点、保管人 |
| 平差计算 | `adjustment` | 平差计算 | 计算方案、自由度数、验后中误差 |
| 坐标转换 | `transform` | 坐标转换 | 源坐标系、目标坐标系、转换参数 |
| 误差预算 | `errorbudget` | 误差预算 | 预算项目、容许误差、实测误差 |
| 仪器校准 | `calibration` | 仪器校准 | 仪器编号、校准项目、校准日期 |
| 观测组 | `observset` | 观测组 | 组名、观测员、记录员 |
| 网平差 | `networkadj` | 网平差 | 网名、起算数据、平差方法 |
| 基准定义 | `datum` | 基准定义 | 基准名称、椭球参数、投影方式 |
| 投影参数 | `projection` | 投影参数 | 投影名称、中央子午线、投影面高程 |
| 外业草图 | `sketchbook` | 外业草图 | 草图名称、测区名称、绘制日期 |
| 质量检查 | `qacheck` | 质量检查 | 检查项、检查结论、检查日期 |
| 数据交付 | `datapack` | 数据交付 | 交付内容、接收单位、交付日期 |

## 草图剖面核对与补测台账场景

外业草图中，西台测区 `SK-W62` 与北岭测区 `SK-B101` 是**同名草图**（均名「沿线剖面核对草图」）。
现场路线图册默认入口 `/desk.html` 保持原样：点击「查看沿线剖面」才动态加载 `profile.js`，
仍渲染北岭步道的北坡、山脊、东谷三段。

新增的「从实际草图查看沿线剖面」能力按 **登记编号 + 生效版本** 锁定原件：

- 外业草图模块按「测区名称 = 西台」检索只命中 `SK-W62`；每行新增「查看沿线剖面」入口，
  跳到 `/desk.html?sketch=SK-W62&version=第三版` 的草图模式。
- 草图模式按需 `fetch` `public/profiles/profile-<登记号>-<版本>.json`
  （点击前剖面资源请求为 0）；首次加载中断会显示「重试」，在原页面重试同一原件资源，
  失败尝试不留档，补测单只记录实际成功使用的那一份剖面。
- 剖面复核与补测台账在 `/review`（侧栏「剖面复核台账」）与质量检查模块内嵌面板
  （`src/scenario/`）：
  - 受理补测时严格校验登记号/测区/名称，同名的另一测区草图不能顶替；
  - 复核意见绑定 `登记号 + 版本 + 剖面资源`，可按草图原件查回（`retrieveOpinionsByOriginal`）；
  - 北岭原单 `BC-BL-2026-014` 为「已领用」，已带第三版意见 `RV-BL-0001`；
    绘图员确认第四版生效后，原单实际核对版本仍锁定第三版，并标出「缺第四版复核」，
    版本更正只追加复核要求，**不会多开补测单**；
  - 北岭原单与西台新单 `BC-XT-*` 独立保留；迟到的旧请求只归档到原北岭单；
  - 剖面复核结果通过 `createSupplement` 回写 `qacheck` 质量检查台账
    （更新原单 `QACH-XT-2026-062` / `QACH-BL-2026-031` 并新增 `-HXn` 回写记录），
    台账记录与补测单、原单双向关联。
- 场景状态持久化在 localStorage `survey-station:scenario-v1`，剖面加载回执在
  `survey-station:profile-receipts`，跨页上下文在 `survey-station:pending-qa`；
  验收脚本也可通过 `window.SurveyScenario` 读取/驱动上述流程。
- 规则测试：`cd frontend && npx vitest run tests/scenario.test.ts`。
- 1280×800 Chromium 端到端验收脚本（自动起静态服务器指向 `dist`）：
  `/opt/s11-browser/bin/python -I /workspace/verify/e2e_check.py`
  （可用 `E2E_BASE=http://127.0.0.1:5173` 指向已启动的 dev / preview 服务）。

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `survey-station:entries` 这一项，或调用 `resetModule(模块)`。
