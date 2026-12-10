from playwright.sync_api import sync_playwright
BASE="http://127.0.0.1:8124"
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="/usr/bin/chromium", headless=True, args=["--no-sandbox"])
    ctx = b.new_context(viewport={"width":1280,"height":800}, locale="zh-CN")
    pg = ctx.new_page()
    pg.goto(BASE+"/qacheck", wait_until="networkidle")
    pg.wait_for_selector("[data-testid='qa-ledger-panel']")
    res = pg.evaluate("""() => window.SurveyScenario.createSupplement({
        regNo:'SK-W62', version:'v3',
        opinion:'持久化探针意见：西台四段高程一致',
        profileResource:'profiles/profile-SK-W62-v3.json'
    })""")
    oid = res['order']['id']
    print("created", oid, "createdFlag", res['created'])
    # 全量刷新
    pg.reload(wait_until="networkidle")
    pg.wait_for_selector("[data-testid='qa-ledger-panel']")
    state = pg.evaluate("() => window.SurveyScenario.getState()")
    orders = [o['id'] for o in state['supplements']]
    xt = [o for o in state['supplements'] if o['sketchRegNo']=='SK-W62']
    print("after reload orders:", orders)
    print("xt usedProfiles:", xt[0]['usedProfiles'], "status:", xt[0]['status'])
    entries = pg.evaluate("() => JSON.parse(localStorage.getItem('survey-station:entries'))")
    hx = [r['登记编号'] for r in entries['qacheck'] if str(r['登记编号']).startswith('QACH-XT-2026-062-HX')]
    sketches = [(r['登记编号'], r['测区名称'], r['生效版本']) for r in entries['sketchbook']]
    print("hx rows:", hx)
    print("sketch rows:", sketches)
    assert oid in orders and xt[0]['usedProfiles']==['profiles/profile-SK-W62-v3.json']
    assert hx and any(s[0]=='SK-W62' and s[1]=='西台测区' for s in sketches)
    # 幂等：刷新后再提交一次不新增
    again = pg.evaluate("""(oid) => window.SurveyScenario.createSupplement({
        regNo:'SK-W62', version:'v3', opinion:'重复提交',
        profileResource:'profiles/profile-SK-W62-v3.json'
    })""", oid)
    state2 = pg.evaluate("() => window.SurveyScenario.getState()")
    print("second submit created:", again['created'], "xt count:", len([o for o in state2['supplements'] if o['sketchRegNo']=='SK-W62']))
    assert again['created'] is False
    assert len([o for o in state2['supplements'] if o['sketchRegNo']=='SK-W62']) == 1
    b.close()
print("PERSIST_PROBE_OK")
