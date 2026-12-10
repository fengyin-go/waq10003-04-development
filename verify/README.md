# 验收验证脚本（S11 场景）

使用 `/opt/s11-browser` 虚拟环境中的 Playwright 1.59 + 系统 `/usr/bin/chromium`，
视口固定 **1280×800**。

## 主验收脚本

```bash
# 方式一：脚本自动在 8123 端口用静态服务器托管 ../frontend/dist（先 npm run build）
/opt/s11-browser/bin/python -I /workspace/verify/e2e_check.py

# 方式二：指向已启动的生产预览 / dev 服务
E2E_BASE=http://127.0.0.1:8124 /opt/s11-browser/bin/python -I /workspace/verify/e2e_check.py
E2E_BASE=http://127.0.0.1:5173 /opt/s11-browser/bin/python -I /workspace/verify/e2e_check.py
```

覆盖 63 项断言，最近一次结果：**63/63 PASS（静态 dist、`vite preview`、`npm run dev` 三种托管方式均通过）**。

关键验收口径：

- 全新上下文打开生产 Vue 草图页，点击「查看沿线剖面」前剖面资源请求为 0；
- 按测区「西台」检索只返回登记编号 `SK-W62` 一行；
- 从 SK-W62 行进入 `/desk.html?sketch=SK-W62`，点击按钮后第一个
  `profiles/profile-SK-W62-v3.json` 请求被 `route.abort()` 中断；
- 解除拦截后在**原页面**点「重试」，成功渲染西台四段（西台口/台心坪/西崖脚/西沟尾）
  与 SK-W62、第三版、资源文件名，且不含北坡/山脊/东谷；该资源共请求 2 次；
- 经 CTA 到质量检查受理西台补测：`usedProfiles` 恰为
  `["profiles/profile-SK-W62-v3.json"]`，回写 `QACH-XT-2026-062-HX1` 并关联原单；
- 北岭 `BC-BL-2026-014`（已领用）第三版意见 `RV-BL-0001` 可按 SK-B101 查回；
  确认第四版生效后标出缺第四版复核、草图台账版本同步、补测单仍只有 2 笔；
  迟到请求归档、切到西台再回原单继续、补登 v4 复核并办结；北岭/西台两单独立；
- 无参数 `/desk.html` 默认入口仍渲染 `北坡：116 至 238 米 / 山脊：238 至 351 米 /
  东谷：351 至 127 米`，且点击后才加载经典 `profile-*.js` 块。

## 其他探针

- `console_probe.py`：关键页面/交互无 console error（仅曾发现 favicon 404，已用内联 SVG 图标消除，现 `CONSOLE_PROBE_OK`）。
- `persist_probe.py`：刷新后场景状态与台账回写仍在，重复受理幂等不多开单（`PERSIST_PROBE_OK`）。
- `shots/`：关键步骤截图（01 点击前、02 中断、03 西台剖面、04 西台受理、05 北岭办结、06 默认图册）。

## 单元/构建

```bash
cd /workspace/frontend
npx vitest run            # business 5 + scenario 6，共 11 通过
npm run build             # vue-tsc 严格类型检查 + Vite 生产构建通过
```
