from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/chromium", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width":1280,"height":800})
    pg = ctx.new_page()
    pg.on("response", lambda r: print("404:", r.url) if r.status == 404 else None)
    for url in ["http://127.0.0.1:8124/", "http://127.0.0.1:8124/desk.html?sketch=SK-W62", "http://127.0.0.1:8124/review", "http://127.0.0.1:8124/qacheck"]:
        pg.goto(url, wait_until="networkidle")
        pg.wait_for_timeout(500)
    b.close()
