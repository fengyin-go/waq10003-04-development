from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/chromium", headless=True, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = b.new_page(viewport={"width":1280,"height":800})
    pg.goto("about:blank")
    pg.set_content("<button id='x'>查看沿线剖面</button>")
    print("title/button:", pg.locator("#x").inner_text(), pg.evaluate("window.innerWidth+'x'+window.innerHeight"))
    b.close()
print("PLAYWRIGHT_OK")
