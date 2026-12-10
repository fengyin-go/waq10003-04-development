#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
按任务末段验收口径，用 1280x800 Chromium 验证生产构建（dist）：
1. 外业草图按测区查西台只命中 SK-W62；
2. 点击「查看沿线剖面」之前剖面资源请求为 0；
3. 第一次剖面加载中断，恢复后在原页面重试，仍打开西台 SK-W62 原件；
4. 办理西台补测并回写质量检查台账、关联原单，完成时只保留实际用过的那份剖面；
5. 北岭已领用原单：第三版意见按原件查回、第四版生效后标出缺复核、迟到请求归档、
   从原单继续办结且不多开单；北岭原单与西台新单独立；
6. 默认现场路线图册入口仍渲染北坡/山脊/东谷三段。
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

DIST = Path("/workspace/frontend/dist")
SHOTS = Path("/workspace/verify/shots")
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = int(os.environ.get("E2E_PORT", "8123"))
BASE = os.environ.get("E2E_BASE", f"http://127.0.0.1:{PORT}")
CHROMIUM = "/usr/bin/chromium"

failures = []
checks = 0


def is_profile_resource(url: str) -> bool:
    """剖面数据/剖面脚本资源：public/profiles 下的 JSON，或经典懒加载 profile 块。"""
    u = url.lower().split("?", 1)[0]
    if "/profiles/" in u:
        return True
    if u.endswith("/profile.js") or "/assets/profile-" in u:
        return True
    if "profile-" in u and u.endswith(".json"):
        return True
    return False


def check(name, condition, detail=""):
    global checks
    checks += 1
    status = "PASS" if condition else "FAIL"
    print(f"[{status}] {name}" + (f" — {detail}" if detail and not condition else ""))
    if not condition:
        failures.append(f"{name}: {detail}")


def wait_for_server(timeout=20):
    import urllib.request
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(BASE + "/desk.html", timeout=2) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.4)
    raise RuntimeError("static server did not start")


def main():
    external = bool(os.environ.get("E2E_BASE"))
    server = None
    if not external:
        server = subprocess.Popen(
            [sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", str(DIST)],
            stdout=open("/workspace/verify/static-server.log", "wb"),
            stderr=subprocess.STDOUT,
        )
    try:
        wait_for_server()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(
                executable_path=CHROMIUM,
                headless=True,
                args=["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
            )

            # ---------- 严格零请求检查：全新上下文打开生产 Vue 草图页 ----------
            ctx0 = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
            p0 = ctx0.new_page()
            prof_reqs_0 = []
            p0.on("request", lambda req: prof_reqs_0.append(req.url) if is_profile_resource(req.url) else None)
            p0.goto(BASE + "/", wait_until="networkidle")
            p0.get_by_role("link", name="外业草图", exact=True).click()
            p0.wait_for_url("**/sketchbook", timeout=15000)
            p0.wait_for_selector("[data-testid='filter-测区名称']", timeout=15000)
            p0.wait_for_timeout(800)
            check("Vue 草图页点击前剖面资源请求为 0", prof_reqs_0 == [], f"requests={prof_reqs_0}")
            ctx0.close()

            # ---------- 主流程上下文 ----------
            ctx = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
            page = ctx.new_page()
            profile_urls = []
            failed_profile = []
            page.on("request", lambda req: profile_urls.append(req.url) if is_profile_resource(req.url) else None)
            page.on("requestfailed", lambda req: failed_profile.append(req.url) if is_profile_resource(req.url) else None)

            # 1) 工作台 → 外业草图 → 按测区查西台
            page.goto(BASE + "/", wait_until="networkidle")
            page.get_by_role("link", name="外业草图", exact=True).click()
            page.wait_for_url("**/sketchbook", timeout=15000)
            page.wait_for_selector("[data-testid='filter-测区名称']", timeout=15000)
            page.fill("[data-testid='filter-测区名称']", "西台")
            page.click("[data-testid='query']")
            page.wait_for_timeout(600)
            row_ids = page.eval_on_selector_all(
                "tbody tr[data-testid^='row-']", "els => els.map(e => e.getAttribute('data-testid'))"
            )
            # 登记编号是第 4 个字段列（草图名称/测区名称/绘制日期/登记编号 …）
            reg_cells = page.eval_on_selector_all(
                "tbody tr[data-testid^='row-'] td:nth-child(4)", "els => els.map(e => e.innerText.trim())"
            )
            row_texts = page.eval_on_selector_all(
                "tbody tr[data-testid^='row-']", "els => els.map(e => e.innerText)"
            )
            check("按测区查西台只返回 1 行", len(row_ids) == 1, f"rows={row_ids}")
            check("唯一命中的登记编号是 SK-W62", reg_cells == ["SK-W62"], f"reg_cells={reg_cells}")
            check("结果登记编号列不含北岭 SK-B101", "SK-B101" not in reg_cells, str(reg_cells))
            check("结果行包含 SK-W62 业务数据", any("SK-W62" in t for t in row_texts), str(row_texts)[:200])
            w62_row = page.locator("tr[data-testid='row-4']")
            check("SK-W62 行存在从草图查看剖面入口", w62_row.locator("[data-testid='sketch-profile-4']").count() == 1)

            # 2) 从实际草图进入图册（草图模式）
            profile_urls.clear()
            w62_row.locator("button.profile-entry").click()
            page.wait_for_url("**/desk.html?sketch=SK-W62**", timeout=15000)
            page.wait_for_selector("#open", timeout=15000)
            page.wait_for_selector("#atlas-context:not([hidden])", timeout=10000)
            page.wait_for_timeout(500)
            check("图册页展示 SK-W62 原件身份", "SK-W62" in page.inner_text("#atlas-context"))
            check("图册页标明西台测区", "西台测区" in page.inner_text("#atlas-context"))
            check("图册页提示同名 SK-B101 不得顶替", "SK-B101" in page.inner_text("#atlas-context"))

            pre_click_profile = [u for u in profile_urls if is_profile_resource(u)]
            check("点击「查看沿线剖面」之前剖面资源请求为 0 次", pre_click_profile == [], f"urls={pre_click_profile}")
            page.screenshot(path=str(SHOTS / "01-desk-before-click.png"), full_page=False)

            # 3) 第一次剖面加载中断（只中止第一个 W62 v3 资源请求）
            abort_state = {"aborted": False}

            def abort_first(route):
                url = route.request.url
                if "/profiles/profile-SK-W62-v3.json" in url and not abort_state["aborted"]:
                    abort_state["aborted"] = True
                    route.abort("failed")
                else:
                    route.continue_()

            page.route("**/profiles/**", abort_first)
            page.click("#open")
            page.wait_for_selector("#retry:not([hidden])", timeout=15000)
            page.wait_for_selector("#profile-status.error", timeout=10000)
            err_text = page.inner_text("#profile-status")
            check("首次加载被中断并给出重试入口", abort_state["aborted"] and "中断" in err_text and "重试" in err_text, err_text[:160])
            check("中断的是 W62 剖面资源", any("profile-SK-W62-v3.json" in u for u in failed_profile), str(failed_profile))
            page.screenshot(path=str(SHOTS / "02-first-load-aborted.png"))

            # 4) 连接恢复 → 原页面重试 → 打开西台原件
            page.unroute("**/profiles/**")
            page.click("#retry")
            page.wait_for_selector("#profile .sketch-profile", timeout=15000)
            page.wait_for_selector("#profile-status.ok", timeout=10000)
            body_profile = page.inner_text("#profile")
            for token in ["SK-W62", "西台测区", "第三版", "西台口", "台心坪", "西崖脚", "西沟尾", "profile-SK-W62-v3.json"]:
                check(f"重试后西台原件包含「{token}」", token in body_profile, body_profile[:300])
            for forbidden in ["北坡", "山脊", "东谷"]:
                check(f"西台剖面不含北岭段名「{forbidden}」", forbidden not in body_profile)
            w62_json_requests = [u for u in profile_urls if "profile-SK-W62-v3.json" in u]
            check("W62 剖面资源共请求 2 次（中断 1 + 重试 1）", len(w62_json_requests) == 2, str(w62_json_requests))
            ok_status = page.inner_text("#profile-status")
            check("成功提示记录重试成功", "重试成功" in ok_status or "第 2 次尝试加载成功" in ok_status, ok_status[:160])
            check("前往质量检查 CTA 出现", page.locator("#go-qa:not([hidden])").count() == 1)
            page.screenshot(path=str(SHOTS / "03-xitai-profile-loaded.png"))

            # 5) 到质量检查办理西台补测，回写台账并关联原单
            page.click("#go-qa")
            page.wait_for_url("**/qacheck?**", timeout=15000)
            page.wait_for_selector("[data-testid='qa-ledger-panel']", timeout=15000)
            page.wait_for_timeout(800)
            form_reg = page.input_value("[data-testid='supplement-sketch']")
            form_profile = page.input_value("[data-testid='supplement-profile']")
            form_original = page.input_value("[data-testid='supplement-original']")
            check("QA 面板带入 SK-W62 上下文", form_reg == "SK-W62", form_reg)
            check("QA 面板只带实际使用的 W62 v3 剖面", form_profile == "profiles/profile-SK-W62-v3.json", form_profile)
            check("关联西台原单 QACH-XT-2026-062", form_original == "QACH-XT-2026-062", form_original)
            check("复核意见已预填", len(page.input_value("[data-testid='supplement-opinion']")) > 10)

            page.click("[data-testid='create-supplement']")
            page.wait_for_selector("[data-testid='supplement-message']", timeout=10000)
            msg = page.inner_text("[data-testid='supplement-message']")
            check("西台补测受理成功", "BC-XT" in msg and "已受理" in msg, msg)
            page.wait_for_timeout(800)

            state = page.evaluate("() => window.SurveyScenario.getState()")
            xt_orders = [o for o in state["supplements"] if o["sketchRegNo"] == "SK-W62"]
            check("西台补测单恰好 1 笔", len(xt_orders) == 1, json.dumps([o["id"] for o in xt_orders], ensure_ascii=False))
            xt = xt_orders[0]
            check("西台单只保留实际用过的那份剖面", xt["usedProfiles"] == ["profiles/profile-SK-W62-v3.json"], str(xt["usedProfiles"]))
            check("西台单关联原单", xt["originalQaNo"] == "QACH-XT-2026-062")
            check("台账回写记录 1 条并关联补测单", len(state["ledgerWrites"]) == 1 and state["ledgerWrites"][0]["orderId"] == xt["id"])
            qa_text = page.evaluate("() => document.body.innerText")
            check("质量检查台账表出现回写编号 HX", "QACH-XT-2026-062-HX1" in qa_text)
            check("台账页面能查到西台补测单号", xt["id"] in qa_text)
            page.screenshot(path=str(SHOTS / "04-xt-supplement-accepted.png"), full_page=True)

            # 完成西台补测
            complete_xt = f"[data-testid='complete-{xt['id']}']"
            page.click(complete_xt)
            page.wait_for_timeout(500)
            state = page.evaluate("() => window.SurveyScenario.getState()")
            xt_after = next(o for o in state["supplements"] if o["id"] == xt["id"])
            check("西台补测已办结", xt_after["status"] == "已办结", xt_after["status"])
            check("办结后实际剖面仍只有 1 份", xt_after["usedProfiles"] == ["profiles/profile-SK-W62-v3.json"])
            check("办结后没有混入北岭剖面", not any("SK-B101" in p for p in xt_after["usedProfiles"]))

            # 6) 北岭叙事：已领用原单 + 第三版意见 + 第四版生效 + 缺复核 + 迟到请求 + 原单办结
            bl_card = page.locator("[data-testid='order-BC-BL-2026-014']")
            check("北岭已领用补测单在台账中独立保留", bl_card.count() == 1)
            bl_text = bl_card.inner_text()
            check("北岭单显示实际核对版本为第三版", "第三版" in bl_text and "受理时生效版本" in bl_text)
            lookup_text = page.inner_text("[data-testid='lookup-results']")
            check("已写入的第三版意见能按 SK-B101 原件查回", "RV-BL-0001" in lookup_text and "北坡 116 至 238" in lookup_text, lookup_text[:200])

            page.click("[data-testid='activate-v4']")
            page.wait_for_selector("[data-testid='order-BC-BL-2026-014'] [data-testid='missing-reviews']", timeout=10000)
            bl_missing = page.locator("[data-testid='order-BC-BL-2026-014'] [data-testid='missing-reviews']").inner_text()
            check("第四版生效后标出还缺第四版复核", "第四版" in bl_missing and "尚缺" in bl_missing, bl_missing[:160])
            state = page.evaluate("() => window.SurveyScenario.getState()")
            bl = next(o for o in state["supplements"] if o["id"] == "BC-BL-2026-014")
            check("北岭单实际核对版本仍锁定第三版", bl["versionCode"] == "v3")
            check("版本更正没有多开补测单（共 2 笔）", len(state["supplements"]) == 2,
                  json.dumps([(o["id"], o["sketchRegNo"]) for o in state["supplements"]], ensure_ascii=False))
            sketch_row = page.evaluate(
                "() => JSON.parse(localStorage.getItem('survey-station:entries'))['sketchbook']"
                ".find(r => r['登记编号'] === 'SK-B101')['生效版本']"
            )
            check("草图台账 SK-B101 生效版本同步为第四版", sketch_row == "第四版", sketch_row)

            page.click("[data-testid='late-BC-BL-2026-014']")
            page.wait_for_selector("[data-testid='order-BC-BL-2026-014'] [data-testid='late-requests']", timeout=10000)
            late_text = page.locator("[data-testid='order-BC-BL-2026-014'] [data-testid='late-requests']").inner_text()
            check("北岭旧请求迟到已归档到原单", "迟到" in late_text and "BC-BL-2026-014" in late_text or "北岭" in late_text, late_text[:160])

            # 经办人已另行打开西台（进入复核工作台选 SK-W62），再回质量检查从原北岭单继续
            page.get_by_role("link", name="剖面复核台账", exact=True).click()
            page.wait_for_url("**/review", timeout=10000)
            page.click("[data-testid='sketch-card-SK-W62']")
            page.wait_for_timeout(300)
            check("工作台当前上下文切到西台 SK-W62", page.locator(".profile-viewer").first.get_attribute("data-reg") == "SK-W62")
            page.get_by_role("link", name="质量检查", exact=True).click()
            page.wait_for_url("**/qacheck", timeout=10000)
            page.wait_for_selector("[data-testid='qa-ledger-panel']", timeout=15000)
            page.wait_for_timeout(500)
            bl_card_2 = page.locator("[data-testid='order-BC-BL-2026-014']")
            check("切回后北岭原单与意见仍在", "RV-BL-0001" in bl_card_2.inner_text())
            check("切回后第四版缺复核仍可查清", "第四版" in bl_card_2.locator("[data-testid='missing-reviews']").inner_text())

            # 补登第四版复核并办结原北岭单
            page.fill("[data-testid='extra-review-input-BC-BL-2026-014-v4']", "已补看 SK-B101 第四版剖面，北坡 116→239、山脊 239→352、东谷 352→130 修正值核对无误。")
            page.click("[data-testid='add-review-BC-BL-2026-014-v4']")
            page.wait_for_timeout(500)
            check("登记第四版复核后缺复核标记清除", page.locator("[data-testid='order-BC-BL-2026-014'] [data-testid='missing-reviews']").count() == 0)
            lookup_after = page.inner_text("[data-testid='lookup-results']")
            check("按原件查回同时含第三版与第四版意见", "RV-BL-0001" in lookup_after and "第四版" in lookup_after)
            page.click("[data-testid='complete-BC-BL-2026-014']")
            page.wait_for_timeout(500)

            state = page.evaluate("() => window.SurveyScenario.getState()")
            bl_final = next(o for o in state["supplements"] if o["id"] == "BC-BL-2026-014")
            xt_final = next(o for o in state["supplements"] if o["id"] == xt["id"])
            check("北岭原单已办结", bl_final["status"] == "已办结")
            check("北岭原单实际使用剖面仍为第三版那份", bl_final["usedProfiles"] == ["profiles/profile-SK-B101-v3.json"])
            check("北岭原单与西台新单独立保留（仍 2 笔）", len(state["supplements"]) == 2)
            check("西台新单办结状态不受北岭操作影响", xt_final["status"] == "已办结" and xt_final["usedProfiles"] == ["profiles/profile-SK-W62-v3.json"])
            bl_opinions = [r for r in state["reviews"] if r["sketchRegNo"] == "SK-B101"]
            check("北岭原件意见按登记号查回共 2 条（v3 种子 + v4 补登）", len(bl_opinions) == 2,
                  json.dumps([(r["id"], r["versionCode"]) for r in bl_opinions], ensure_ascii=False))
            page.screenshot(path=str(SHOTS / "05-beiling-order-completed.png"), full_page=True)
            ctx.close()

            # 7) 默认图册入口照常：无参数 desk.html 仍是北岭三段 + 经典懒加载 profile chunk
            ctxd = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
            dp = ctxd.new_page()
            classic_profile_requested = {"url": None}
            dp.on("request", lambda req: classic_profile_requested.__setitem__("url", req.url) if "/assets/profile-" in req.url or req.url.endswith("/profile.js") else None)
            dp.goto(BASE + "/desk.html", wait_until="networkidle")
            check("默认图册副标题仍是北岭三段", "北岭步道 · 三段观察路线" in dp.inner_text("#atlas-subtitle"))
            dp.click("#open")
            dp.wait_for_selector("#profile ol li", timeout=15000)
            classic_text = dp.inner_text("#profile")
            for token in ["北坡：116 至 238 米", "山脊：238 至 351 米", "东谷：351 至 127 米"]:
                check(f"默认入口渲染经典段「{token}」", token in classic_text, classic_text[:200])
            dp.wait_for_timeout(500)
            check("默认入口点击后才加载经典 profile 资源", classic_profile_requested["url"] is not None, str(classic_profile_requested["url"]))
            dp.screenshot(path=str(SHOTS / "06-default-atlas.png"))
            ctxd.close()
            browser.close()
    finally:
        if server is not None:
            server.terminate()
            try:
                server.wait(timeout=5)
            except Exception:
                server.kill()

    print(f"\n==== {checks - len(failures)}/{checks} 项通过 ====")
    if failures:
        print("失败项：")
        for f in failures:
            print(" -", f)
        sys.exit(1)
    print("ALL_E2E_CHECKS_PASSED")


if __name__ == "__main__":
    main()
