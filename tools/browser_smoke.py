"""Optional Chromium smoke test. Runs only against a disposable local sandbox."""

import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def smoke(browser, base, width):
    ctx = browser.new_context(viewport={"width": width, "height": 850})
    page = ctx.new_page()
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base)

    def click(action):
        page.locator(f'[data-action="{action}"]:visible').first.click()

    def no_overflow():
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def drawer(payout):
        page.locator(f'button[data-id="PAY-{payout}"]').click()
        expect(page.locator("dialog")).to_be_visible()

    expect(page.locator("h1")).to_have_text("Missed dispute withdrawal")
    no_overflow()
    click("evidence")
    expect(page.locator("dialog")).to_contain_text("Withdrawal ignored")
    click("close")
    click("lab")
    click("check")
    expect(page.locator("#lab-result")).to_contain_text("Reserved checks failed")
    page.locator("#guard").fill("true")
    click("experiment")
    expect(page.locator("#experiment")).to_contain_text("Verified a repair")
    page.locator("#guard").fill("window.alert(1)")
    click("check")
    expect(page.locator("#lab-result")).to_contain_text("Use true, false")
    click("close")
    click("run")
    expect(page.locator(".trace-step")).to_have_count(3)
    no_overflow()
    page.locator('[data-index="1"]').click()
    expect(page.locator(".verdict")).to_contain_text("debited twice")
    page.locator('[data-index="2"]').click()
    expect(page.locator(".verdict")).to_contain_text("256 / 256")
    click("payouts")
    expect(page.locator("tr[data-row]")).to_have_count(24)
    no_overflow()
    page.locator('button[data-filter="review"]').click()
    expect(page.locator("tr[data-row]")).to_have_count(6)
    drawer(1038)
    expect(page.locator('[data-action="approve"]')).to_have_count(0)
    click("close")
    page.locator('button[data-filter="all"]').click()
    page.get_by_role("searchbox").fill("Noah")
    expect(page.locator("tr[data-row]")).to_have_count(1)
    drawer(1041)
    expect(page.locator("dialog")).to_contain_text("Already corrected by hand")
    click("close")
    page.get_by_role("searchbox").fill("")
    drawer(1042)
    expect(page.locator('[data-action="approve"]')).to_be_disabled()
    page.locator("#resolution").select_option("split")
    expect(page.locator("#plan")).to_contain_text("−$30.00 / −$30.00 / −$30.00")
    click("approve")
    expect(page.locator(".receipt")).to_contain_text("Decision recorded")
    click("retry")
    expect(page.locator(".receipt")).to_contain_text("Duplicate prevented")
    click("close")
    drawer(1039)
    click("approve")
    expect(page.locator(".receipt")).to_contain_text("Credit next payout")
    click("close")
    drawer(1040)
    page.locator("#resolution").select_option("waive")
    click("approve")
    expect(page.locator(".receipt")).to_contain_text("Waive $60.00")
    page.locator('dialog [data-action="ledger"]').click()
    expect(page.locator("tr[data-row]")).to_have_count(3)
    with page.expect_download() as dl:
        click("export")
    data = json.loads(dl.value.path().read_text())
    assert sorted(e["amountCents"] for e in data["entries"]) == [-9000, 0, 1000]
    page.reload()
    click("repair")
    click("run")
    expect(page.locator(".trace-step")).to_have_count(3)
    click("ledger")
    expect(page.locator("tr[data-row]")).to_have_count(3)
    click("overview")
    click("tour")
    click("pause")
    for _ in range(12):
        click("next")
    expect(page.locator(".guide")).to_contain_text("One decision, one entry")
    expect(page.locator("tr[data-row]")).to_have_count(1)
    click("exit")
    click("ledger")
    expect(page.locator("tr[data-row]")).to_have_count(3)
    click("reset")
    click("new-space")
    expect(page.locator("h1")).to_have_text("Missed dispute withdrawal")
    click("ledger")
    expect(page.locator("tr[data-row]")).to_have_count(0)
    click("history")
    click("restore")
    click("ledger")
    expect(page.locator("tr[data-row]")).to_have_count(3)
    assert not errors, errors
    print("Passed browser workflow at width", width)
    ctx.close()


def main():
    docs = Path(__file__).resolve().parents[1] / "docs"
    with ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=docs)) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
            base = f"http://127.0.0.1:{server.server_port}/"
            for width in [1440, 390]:
                smoke(browser, base, width)
            browser.close()
        server.shutdown()


if __name__ == "__main__":
    main()
