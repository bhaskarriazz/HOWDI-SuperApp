"""Q-012-B1 browser test: guest deep link -> sign-in -> return to the same Zen screen, signed in. Real App.jsx, fixture API.
Run: vite on ZEN_BASE, then python3 tests/zen-harness/app_return_test.py. Fixture responses are synthetic; no real backend."""
import json, os, sys
from playwright.sync_api import sync_playwright
BASE=os.environ.get("ZEN_BASE","http://127.0.0.1:5174")
USER={"id":"u-syn-1","public_username":"synthetic_asha","full_name":"Synthetic Asha","phone":"9000000001"}
STATE={"signed_in":False,"login_calls":0,"orders_calls":0,"login_bodies":[]}
results=[]
def check(name, ok, detail=""):
    results.append((name, bool(ok))); print(("PASS " if ok else "FAIL ")+name+("" if ok else f"  [{detail}]"))
def handle(route, request):
    path=request.url.split("://",1)[1].split("/",1)[1].split("?",1)[0]; path="/"+path
    if request.method=="POST" and path=="/api/auth/login":
        STATE["login_calls"]+=1; STATE["login_bodies"].append(json.loads(request.post_data or "{}"))
        STATE["signed_in"]=True
        return route.fulfill(status=200, content_type="application/json", body=json.dumps({"status":"success","user":USER,"token":"synthetic-token-1"}))
    if path=="/api/orders/me":
        STATE["orders_calls"]+=1
        if not STATE["signed_in"]: return route.fulfill(status=401, content_type="application/json", body=json.dumps({"status":"error","message":"Sign in first"}))
        return route.fulfill(status=200, content_type="application/json", body=json.dumps({"status":"success","orders":[]}))
    return route.fulfill(status=404, content_type="application/json", body=json.dumps({"status":"error","message":"no fixture "+path}))
def run(width):
    STATE.update({"signed_in":False,"login_calls":0,"orders_calls":0,"login_bodies":[]})
    with sync_playwright() as pw:
        b=pw.chromium.launch(); ctx=b.new_context(viewport={"width":width,"height":900}); p=ctx.new_page()
        errs=[]; p.on("pageerror", lambda e: errs.append(str(e)[:160])); p.route("**/api/**", handle)
        p.goto(BASE+"/#zenmod=home&zen=G22", wait_until="domcontentloaded")
        p.wait_for_selector('[data-testid="G22"]', state="attached", timeout=25000)
        p.wait_for_timeout(800)
        g22=p.locator('[data-testid="G22"]')
        check(f"[{width}] guest sees sign-in prompt on G22", g22.get_by_text("Sign in to see your orders and receipts.").count()>0)
        g22.get_by_role("button", name="Sign in", exact=True).first.click()
        dlg=p.get_by_role("dialog", name="Sign in to HOWDI")
        dlg.wait_for(state="visible", timeout=10000)
        dlg.get_by_placeholder("Mobile / Email / Username").fill("synthetic_asha")
        dlg.get_by_role("button", name="Continue", exact=False).first.click()
        pw_field=dlg.get_by_placeholder("Password")
        pw_field.wait_for(state="visible", timeout=10000)
        pw_field.fill("synthetic-pass-1")
        pw_field.press("Enter")
        p.wait_for_timeout(2500)
        check(f"[{width}] login request sent once with identifier and password", STATE["login_calls"]==1 and STATE["login_bodies"] and STATE["login_bodies"][0].get("username")=="synthetic_asha", str(STATE["login_bodies"]))
        check(f"[{width}] sign-in dialog closes after success", p.get_by_role("dialog", name="Sign in to HOWDI").count()==0 or not p.get_by_role("dialog", name="Sign in to HOWDI").is_visible())
        p.wait_for_timeout(1200)
        check(f"[{width}] G22 reloads signed-in (orders fetched with session)", STATE["orders_calls"]>=1 and g22.get_by_text("Sign in to see your orders and receipts.").count()==0, f"orders_calls={STATE['orders_calls']}")
        # Close the deep-link overlay: only the pillar host can still show G22, so this proves the return destination was reopened there.
        p.evaluate("history.replaceState(null, '', location.pathname + location.search)"); p.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")
        p.wait_for_timeout(1200)
        restored=p.locator('[data-zen-area="home"][data-zen-screen="G22"]').count()>0
        check(f"[{width}] after sign-in the home pillar itself is on G22 (exact screen restored)", restored, "pillar shows a different screen; no restoration")
        check(f"[{width}] no page errors", not errs, str(errs))
        p.screenshot(path=os.path.join(os.environ.get("SHOTS","/tmp"), f"app-return-{width}.png"))
        b.close()
for w in [390,768,1280,1440]: run(w)
failed=[n for n,ok in results if not ok]; print(f"\n{len(results)-len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
