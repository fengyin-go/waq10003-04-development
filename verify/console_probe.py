#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""扫描关键页面/交互的 console error 与未捕获异常，并补测 Vue 侧剖面查看器。"""
import sys
from playwright.sync_api import sync_playwright

BASE = "http://127.0.0.1:8124"
CHROMIUM = "/usr/bin/chromium"
errors = []

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=CHROMIUM, headless=True,
                                 args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = browser.new_context(viewport={"width": 1280, "height": 800}, locale="zh-CN")
    page = ctx.new_page()
    page.on("console", lambda msg: errors.append(f"console.{msg.type}: {msg.text}") if msg.type == "error" else None)
    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
    page.on("response", lambda r: errors.append(f"http {r.status}: {r.url}") if r.status >= 400 else None)

    # 1) 工作台首页 + 外业草图
    page.goto(BASE + "/", wait_until="networkidle")
    page.get_by_role("link", name="外业草图", exact=True).click()
    page.wait_for_selector("[data-testid='filter-测区名称']")
    page.fill("[data-testid='filter-测区名称']", "北岭")
    page.click("[data-testid='query']")
    page.wait_for_timeout(400)
    assert page.locator("tr[data-testid='row-5']").count() == 1

    # 2) /review 工作台：Vue 侧查看 SK-B101 第三版剖面
    page.goto(BASE + "/review", wait_until="networkidle")
    page.wait_for_selector("[data-testid='sketch-card-SK-B101']")
    page.click("[data-testid='sketch-card-SK-B101']")
    page.click("[data-testid='review-view-profile']")
    page.wait_for_selector("[data-testid='profile-artifact']", timeout=15000)
    art = page.inner_text("[data-testid='profile-artifact']")
    assert "北坡：116 至 238 米" in art and "SK-B101" in art
    # 切换到第四版并加载
    page.select_option("[data-testid='profile-version-select']", "v4")
    page.click("[data-testid='review-view-profile']")
    page.wait_for_timeout(800)
    art4 = page.inner_text("[data-testid='profile-artifact']")
    assert "东谷：352 至 130 米" in art4, art4[:200]

    # 3) QA 面板内嵌查看器（西台）
    page.goto(BASE + "/qacheck", wait_until="networkidle")
    page.wait_for_selector("[data-testid='qa-ledger-panel']")
    page.select_option("[data-testid='supplement-sketch']", "SK-W62")
    page.click("[data-testid='qa-profile-view']")
    page.wait_for_selector("[data-testid='qa-ledger-panel'] [data-testid='profile-artifact']", timeout=15000)
    assert "西沟尾" in page.inner_text("[data-testid='qa-ledger-panel'] [data-testid='profile-artifact']")

    # 4) 直接打开未知草图参数页（不应抛未捕获异常）
    page.goto(BASE + "/desk.html?sketch=SK-NOPE", wait_until="networkidle")
    page.wait_for_timeout(500)
    assert "没有登记编号" in page.inner_text("main")

    # 5) 默认图册
    page.goto(BASE + "/desk.html", wait_until="networkidle")
    page.click("#open")
    page.wait_for_selector("#profile ol li")
    page.wait_for_timeout(300)

    # 过滤掉无害的 favicon 404 类网络噪声（console error 文本通常不含）
    real = [e for e in errors if "favicon" not in e.lower()]
    print("CONSOLE_ERRORS:", json_dumps := __import__("json").dumps(real, ensure_ascii=False, indent=2))
    browser.close()

if real:
    print("CONSOLE_PROBE_FAILED")
    sys.exit(1)
print("CONSOLE_PROBE_OK")
