# Q-012B default Zen V2 route checks (no ?legacy=1). Fixture browser: the backend at localhost:5000 is mocked per bearer token.
# NOT authenticated HTTP or PostgreSQL evidence.
#   (cd apps/customer && npx vite --host 127.0.0.1 --port 5174 --strictPort &)   then   python3 run_zen_default.py
# Optional: BASE=http://127.0.0.1:5174/  WIDTHS=390,768,1280,1440
import json, os, re, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:5174/")
WIDTHS = [int(w) for w in os.environ.get("WIDTHS", "390,768,1280,1440").split(",")]
USERS = {"t-A": {"full_name": "Asha Rao", "public_username": "asha_a"}, "t-B": {"full_name": "Bilal Khan", "public_username": "bilal_b"}}
DOCK = ["Open Connect", "Open Shop", "Open Spark", "Open Move", "Open Work", "Open Learn"]
results = []
def ok(w, name, cond, extra=""):
    results.append(bool(cond)); print(f"{'PASS' if cond else 'FAIL'} [{w}] {name}{(' | ' + extra) if extra else ''}")

def mock(route):
    req = route.request; p = req.url.split("localhost:5000", 1)[1].split("?")[0]; body = req.post_data or ""
    m = re.search(r"t-[AB]", req.headers.get("authorization", "")); tok = m.group(0) if m else None
    j = lambda b, s=200: route.fulfill(status=s, content_type="application/json", body=json.dumps(b))
    if p == "/api/auth/login":
        t = "t-A" if "a@example.com" in body else "t-B" if "b@example.com" in body else None
        return j({"status": "success", "user": USERS[t], "token": t}) if t and '"password":"right"' in body else j({"status": "error", "message": "Invalid credentials"}, 401)
    if p == "/api/profile/me": return j({"status": "success", "user": USERS[tok], "profile": USERS[tok]}) if tok else j({"status": "error"}, 401)
    if p == "/api/auth/logout": return j({"status": "success"})
    return j({"status": "success", "items": [], "posts": [], "products": [], "sections": {}, "stories": [], "notifications": []})

def sign_in(pg, email):
    card = pg.locator("[data-howdi-auth] .hauth-card"); card.wait_for(timeout=6000)
    card.locator("input[placeholder='Mobile / Email / Username']").fill(email); card.locator(".hauth-primary").click()
    card.locator("h2", has_text="Enter your password").wait_for(timeout=6000)
    card.locator("input[type='password']").fill("right"); card.locator(".hauth-primary").click(); pg.wait_for_timeout(1500)

def open_my_howdi(pg):
    # Zen modules load lazily (Suspense, no fallback): the first open of a module can take more than a second on the dev server.
    pg.locator("header .howdi-global-account").click()
    try: pg.locator('[data-testid="G06"]').wait_for(state="attached", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(300)

def zen_text(pg): return pg.evaluate("() => (document.querySelector('.zk-page') || document.body).innerText")
def overflow(pg): return pg.evaluate("() => document.documentElement.scrollWidth > window.innerWidth + 1")

with sync_playwright() as pw:
    browser = pw.chromium.launch(args=["--no-sandbox"])
    for w in WIDTHS:
        ctx = browser.new_context(viewport={"width": w, "height": 900}); pg = ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("**/fonts.g*/**", lambda r: r.abort()); pg.route("http://localhost:5000/**", mock)
        pg.goto(BASE); pg.locator(".howdi-dock-v2").wait_for(timeout=20000); pg.wait_for_timeout(800)
        ok(w, "default route is Zen V2 (no ?legacy=1 in the URL)", "legacy=1" not in pg.url)
        labels = pg.evaluate("() => [...document.querySelectorAll('.howdi-dock-v2 button, .howdi-dock-v2 a')].map(b => (b.getAttribute('aria-label') || b.innerText || '').trim()).filter(Boolean)")
        ok(w, "dock: exactly six pillars in order Connect, Shop, Spark, Move, Work, Learn (Spark in the centre slot)", labels == DOCK, str(labels))
        ok(w, "dock: Home is not a dock item", not any("home" in l.lower() for l in labels))
        pg.locator("header .brand").first.click(); pg.locator('[data-testid="G01"]').wait_for(state="attached", timeout=6000)
        ok(w, "brand opens HOWDI Home (Zen G01)", pg.locator('[data-testid="G01"]').count() == 1)
        ok(w, "guest Home asks the visitor to sign in", "Sign in to see your Home" in zen_text(pg))
        pg.locator("header .howdi-global-account").click(); pg.locator("[data-howdi-auth] .hauth-card").wait_for(timeout=6000)
        # The approved tablet layout stacks the hero above the card, so the card may start below the fold: bring it into view first,
        # then require that the element at its centre belongs to the auth screen (not the Zen page or the dock beneath it).
        pg.locator("[data-howdi-auth] .hauth-card").evaluate("e => e.scrollIntoView({ block: 'center' })"); pg.wait_for_timeout(300)
        top = pg.evaluate("() => { const c = document.querySelector('[data-howdi-auth] .hauth-card').getBoundingClientRect(); const e = document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2); return !!(e && e.closest('[data-howdi-auth]')); }")
        ok(w, "sign-in screen opens from the header and is on top of the Zen page", top)
        sign_in(pg, "a@example.com")
        ok(w, "password sign-in as A closes the sign-in screen", pg.locator("[data-howdi-auth]").count() == 0)
        open_my_howdi(pg)
        ok(w, "header account opens My HOWDI (Zen G06) for A", pg.locator('[data-testid="G06"]').count() == 1 and "Asha" in zen_text(pg))
        so = pg.get_by_role("button", name=re.compile(r"^Sign out"));
        ok(w, "My HOWDI offers Sign out to a signed-in member", so.count() >= 1)
        if so.count():
            so.first.scroll_into_view_if_needed(); so.first.click(); pg.wait_for_timeout(400)
            dlg = pg.get_by_role("dialog", name="Log out of HOWDI")
            ok(w, "Sign out asks for confirmation (Log out of HOWDI?)", dlg.count() == 1)
            with pg.expect_navigation(timeout=10000): dlg.get_by_role("button", name=re.compile("Log out|Sign out")).last.click()
            pg.locator(".howdi-dock-v2").wait_for(timeout=20000); pg.wait_for_timeout(1000)
            stored = pg.evaluate("() => [localStorage.getItem('howdiSessionToken'), localStorage.getItem('howdiUser')]")
            ok(w, "after sign-out the session token and stored user are gone", stored == [None, None], str(stored))
            ok(w, "after sign-out A's name is not shown", "Asha" not in pg.evaluate("() => document.body.innerText"))
            if pg.locator("[data-howdi-auth] .hauth-card").count() == 0: pg.locator("header .howdi-global-account").click()
            sign_in(pg, "b@example.com")
            open_my_howdi(pg)
            t = zen_text(pg)
            ok(w, "account switch A -> B through sign-out: My HOWDI shows B and never A", "Bilal" in t and "Asha" not in pg.evaluate("() => document.body.innerText"))
        ok(w, "no horizontal overflow", not overflow(pg))
        ok(w, "no page errors", not errs, " | ".join(errs)[:200])
        ctx.close()
    # Theme: Zen tokens follow the system scheme unless data-theme="light" is set.
    tok = {}
    for scheme in ("light", "dark"):
        ctx = browser.new_context(viewport={"width": 1280, "height": 900}, color_scheme=scheme); pg = ctx.new_page()
        pg.route("**/fonts.g*/**", lambda r: r.abort()); pg.route("http://localhost:5000/**", mock)
        pg.goto(BASE); pg.locator(".howdi-dock-v2").wait_for(timeout=20000); pg.locator("header .brand").first.click(); pg.locator('[data-testid="G01"]').wait_for(state="attached", timeout=6000)
        tok[scheme] = pg.evaluate("() => getComputedStyle(document.querySelector('.zk')).getPropertyValue('--z-page').trim()"); ctx.close()
    ok("theme", "Zen page token differs between light and dark system schemes", tok["light"] and tok["dark"] and tok["light"] != tok["dark"], json.dumps(tok))
    browser.close()
failed = results.count(False)
print(f"RESULT: {len(results) - failed}/{len(results)} passed")
sys.exit(1 if failed else 0)
