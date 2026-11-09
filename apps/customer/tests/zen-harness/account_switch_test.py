"""Q-012-B-R1 regression: account switch, logout, pending requests and dirty forms in the Zen modules.

Run (from apps/customer, with the Vite dev server on ZEN_BASE and Playwright's Chromium installed):
    npx vite --host 127.0.0.1 --port 5174 --strictPort &
    ZEN_BASE=http://127.0.0.1:5174 python3 tests/zen-harness/account_switch_test.py
    SHAPE=server ZEN_BASE=http://127.0.0.1:5174 python3 tests/zen-harness/account_switch_test.py   # accounts without an id, as the server sends them

Every /api/* call is answered by an account-aware fixture server: the account is read from the X-Test-User header the
harness sends, exactly as a session-scoped backend would. Requests can be held open to model slow or stale responses.
"""
import json, os, re, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("ZEN_BASE", "http://127.0.0.1:5174")
# SHAPE=server: accounts reach ZenHost without an internal id, exactly as sign-in responses send them (Q-012B). Default: harness ids.
SHAPE = os.environ.get("SHAPE", "")
DATA = {
    "u-a": {
        "sessions": [{"id": "s-a", "device_name": "A-laptop", "device_type": "DESKTOP", "browser": "Chrome", "os": "Windows", "is_current": True, "is_active": True}],
        "activity": [{"id": 1, "title": "A-signed-in", "activity_type": "SESSION", "created_at": "2026-11-01T10:00:00Z"}],
        "addresses": [{"id": "adr-a1", "label": "Home", "full_name": "Asha Rao", "phone": "9000000001", "address_line1": "A-1 MG Road", "city": "Bengaluru", "state": "KA", "pincode": "560001", "is_default": True}],
        "prefs": {"profile_visibility": "PRIVATE", "analytics_enabled": True},
        "teacher": {"display_name": "A-teacher-draft", "languages": ["English"], "skills": ["crochet"], "application_status": "DRAFT"},
    },
    "u-b": {
        "sessions": [{"id": "s-b", "device_name": "B-phone", "device_type": "MOBILE", "browser": "Chrome Mobile", "os": "Android", "is_current": True, "is_active": True}],
        "activity": [{"id": 9, "title": "B-signed-in", "activity_type": "SESSION", "created_at": "2026-11-01T11:00:00Z"}],
        "addresses": [{"id": "adr-b1", "label": "Work", "full_name": "Bala Iyer", "phone": "9000000002", "address_line1": "B-9 Anna Nagar", "city": "Chennai", "state": "TN", "pincode": "600040", "is_default": True}],
        "prefs": {"profile_visibility": "HOWDI_ONLY", "analytics_enabled": False},
        "teacher": None,
    },
}
SEEN_WRITES = []  # (account, method, path, body) for every write that reached the server
HELD = []         # requests held open: dicts with route, account, method, path, body
HOLD = set()      # (account, method, path-prefix) rules that hold a request

def compute(account, method, path, body):
    d = DATA.get(account)
    if d is None:
        return 401, {"status": "error", "message": "Sign in with your HOWDI account"}
    if path == "/api/security/sessions/me": return 200, {"status": "success", "sessions": d["sessions"]}
    if path.startswith("/api/security/activity/me"): return 200, {"status": "success", "activity": d["activity"]}
    if path == "/api/addresses/me": return 200, {"status": "success", "addresses": d["addresses"]}
    if path == "/api/addresses" and method == "POST":
        a = {**body, "id": f"new-{account}", "is_default": False}
        d["addresses"].append(a); return 201, {"status": "success", "address": a}
    if path == "/api/privacy/preferences/me":
        if method == "PUT":
            d["prefs"].update({k: v for k, v in body.items() if k in d["prefs"]})
            return 200, {"status": "success", "preferences": d["prefs"]}
        return 200, {"status": "success", "preferences": d["prefs"]}
    if path == "/api/teacher/portal":
        return 200, {"status": "success", "teacher": d["teacher"], "modes": [{"code": "ONLINE", "name": "Online live"}]}
    if path == "/api/teacher/profile" and method == "PUT":
        d["teacher"] = {**body, "application_status": "DRAFT"}; return 200, {"status": "success", "teacher": d["teacher"]}
    if path == "/api/teacher/profile/submit": return 200, {"status": "success", "teacher": d["teacher"]}
    return 404, {"status": "error", "message": f"no fixture for {method} {path}"}

def handle(route, request):
    account = request.headers.get("x-test-user", "")
    path = request.url.split("://", 1)[1].split("/", 1)[1]
    path = "/" + path.split("?", 1)[0]
    body = json.loads(request.post_data) if request.post_data else None
    if request.method != "GET":
        SEEN_WRITES.append((account, request.method, path, body))
    for (a, m, prefix) in list(HOLD):
        if a == account and m == request.method and path.startswith(prefix):
            HELD.append({"route": route, "account": account, "method": request.method, "path": path, "body": body})
            return
    status, payload = compute(account, request.method, path, body)
    route.fulfill(status=status, content_type="application/json", body=json.dumps(payload))

def release(account, method, prefix):
    """Answer every held request that matches, using the server state as it is now."""
    keep = []
    for h in HELD:
        if h["account"] == account and h["method"] == method and h["path"].startswith(prefix):
            status, payload = compute(h["account"], h["method"], h["path"], h["body"])
            h["route"].fulfill(status=status, content_type="application/json", body=json.dumps(payload))
        else:
            keep.append(h)
    HELD[:] = keep

results = []
def check(name, cond, detail=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else f"  [{detail}]"))

def open_page(page, module, screen, account="A", params=None):
    q = f"?m={module}&s={screen}&u={account}" + (f"&p={json.dumps(params)}" if params else "") + ("&shape=server" if SHAPE == "server" else "")
    page.goto(f"{BASE}/tests/zen-harness/harness.html{q}", wait_until="domcontentloaded")
    page.wait_for_selector(f'[data-testid="{screen}"]', state="attached", timeout=20000)

def settle(page, selector, ms=10000):
    """Wait for a selector, but never abort the run: a missing element is reported by the check that follows."""
    try:
        page.wait_for_selector(selector, timeout=ms)
    except Exception:
        pass

def text(page):
    return page.locator("body").inner_text(timeout=5000)

def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.route("**/api/**", handle)

        # T1 — switch A→B while B's data is still loading: no A data may appear during or after the switch.
        HOLD.add(("u-b", "GET", "/api/security/sessions/me"))
        open_page(page, "home", "G20", "A")
        page.wait_for_selector("text=A-laptop", timeout=10000)
        page.evaluate("window.__setUser('B')")
        page.wait_for_timeout(200)
        t = text(page)
        check("T1 switch A→B: A's device is gone at once", "A-laptop" not in t, "A-laptop still shown after switch")
        check("T1 switch A→B: B's data is not shown before it loads", "B-phone" not in t)
        release("u-b", "GET", "/api/security/sessions/me")
        page.wait_for_selector("text=B-phone", timeout=10000)
        check("T1 switch A→B: B's data loads", "B-phone" in text(page))
        check("T1 switch A→B: A's data never returns", "A-laptop" not in text(page))
        HOLD.clear()

        # T2 — stale response: A's request is still pending when the account switches; its late answer must be ignored.
        HOLD.add(("u-a", "GET", "/api/security/sessions/me"))
        open_page(page, "home", "G20", "A")
        page.wait_for_timeout(300)
        page.evaluate("window.__setUser('B')")
        settle(page, "text=B-phone")
        release("u-a", "GET", "/api/security/sessions/me")
        page.wait_for_timeout(600)
        check("T2 stale A response is ignored after switch", "A-laptop" not in text(page) and "B-phone" in text(page))
        HOLD.clear()

        # T3 — logout with a request in flight: no account data, sign-in prompt only.
        HOLD.add(("u-a", "GET", "/api/privacy/preferences/me"))
        open_page(page, "home", "G21", "A")
        page.wait_for_timeout(300)
        page.evaluate("window.__setUser('none')")
        settle(page, "text=Sign in to change your privacy settings")
        release("u-a", "GET", "/api/privacy/preferences/me")
        page.wait_for_timeout(600)
        t = text(page)
        check("T3 logout shows the sign-in prompt and no privacy switches", "Sign in to change your privacy settings" in t and page.locator('[data-testid="G21"] button[role="switch"]').count() == 0)
        HOLD.clear()

        # T4 — dirty address form A→B: A's typed text must not survive into B's account.
        open_page(page, "home", "ADR1", "A")
        page.wait_for_selector("text=A-1 MG Road", timeout=10000)
        page.get_by_role("button", name="Add address", exact=True).click()
        page.get_by_label("Full name").fill("A-typed-name")
        page.evaluate("window.__setUser('B')")
        settle(page, "text=B-9 Anna Nagar")
        t = text(page)
        check("T4 dirty address form: A's typed name is gone after switch", "A-typed-name" not in t)
        check("T4 dirty address form: B sees only B's addresses", "A-1 MG Road" not in t and "B-9 Anna Nagar" in t)

        # T5 — dirty teacher form A→B: A's draft must not show, and nothing from A is sent under B.
        before = len(SEEN_WRITES)
        open_page(page, "work", "TA01", "A")
        settle(page, "input[value='A-teacher-draft']")
        page.get_by_label("Display name").fill("A-edit-in-progress")
        page.evaluate("window.__setUser('B')")
        page.wait_for_timeout(800)
        t_input = page.locator("input[aria-label='Display name'], label:has-text('Display name') input").first.input_value()
        check("T5 dirty teacher form: A's draft is gone after switch", "A-" not in t_input, f"input shows {t_input!r}")
        save = page.get_by_role("button", name="Save draft")
        if save.is_enabled(): save.click()
        page.wait_for_timeout(500)
        new_writes = SEEN_WRITES[before:]
        check("T5 nothing from A's form reaches the server under B", not any(acc == "u-b" and "A-" in json.dumps(body or {}) for acc, _, _, body in new_writes), json.dumps(new_writes)[:200])

        # T6 — write in flight A→B: A's late write response must not show A's new address under B.
        open_page(page, "home", "ADR1", "A")
        page.wait_for_selector("text=A-1 MG Road", timeout=10000)
        HOLD.add(("u-a", "POST", "/api/addresses"))
        page.get_by_role("button", name="Add address", exact=True).click()
        page.get_by_label("Full name").fill("Asha Rao")
        page.get_by_label("Mobile number").fill("9000000001")
        page.get_by_label("House, flat or building").fill("A-new-flat 12")
        page.get_by_label("City").fill("Bengaluru")
        page.get_by_label("State").fill("KA")
        page.get_by_label("Pincode").fill("560002")
        page.get_by_role("button", name="Save address").click()
        page.wait_for_timeout(300)
        page.evaluate("window.__setUser('B')")
        settle(page, "text=B-9 Anna Nagar")
        release("u-a", "POST", "/api/addresses")
        page.wait_for_timeout(800)
        t = text(page)
        check("T6 in-flight A write does not appear in B's address book", "A-new-flat" not in t and "B-9 Anna Nagar" in t)
        HOLD.clear()

        browser.close()
    failed = [n for n, ok in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} account-switch checks passed")
    sys.exit(1 if failed else 0)

if __name__ == "__main__":
    main()
