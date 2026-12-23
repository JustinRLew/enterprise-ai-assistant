"""Browser checks and captioned synthetic demo. No model service is used."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import tempfile
from threading import Thread
from playwright.sync_api import expect, sync_playwright

site = Path("site")
server = ThreadingHTTPServer(("127.0.0.1",0),partial(SimpleHTTPRequestHandler,directory=str(site)))
Thread(target=server.serve_forever,daemon=True).start()

with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
    page = browser.new_page(viewport={"width":1360,"height":920})
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto(f"http://127.0.0.1:{server.server_port}/")
    shots = []

    def capture(caption):
        page.screenshot(path=Path(tmp)/f"scene{len(shots)}.png")
        shots.append(caption)

    def click(name):
        page.get_by_role("button",name=name,exact=True).click()

    def switch(user):
        page.select_option("#identity",user)

    expect(page.locator("#thread")).to_contain_text("90 days")
    page.screenshot(path=site/"overview.png")
    capture("Maya gets a 90-day limit from the Harbor catalog, with the policy sources beside it.")
    click("Draft request")
    page.fill("#days","21")
    page.fill("#reason","Prepare the quarterly Finance dashboard for our reporting review.")
    capture("Maya requests 21 days and explains the business need. The draft stays private.")
    click("Save draft")
    expect(page.locator("#list")).to_contain_text("Draft")
    click("Submit for review")
    switch("liam")
    expect(page.locator("#list")).to_contain_text("No requests")
    switch("jon")
    expect(page.locator("#list")).to_contain_text("Pending")
    page.screenshot(path=site/"manager.png")
    capture("Jon can review the submitted request. A manager at Summit cannot see it.")
    click("Approve")
    switch("maya")
    expect(page.locator("#list")).to_contain_text("Reviewed by Jon Bell")
    capture("The decision returns to Maya. No external account or permission is changed.")
    click("Assistant")
    click("What are the Figma rules?")
    expect(page.locator(".warn")).to_contain_text("30 and 14")
    expect(page.get_by_role("button",name="Draft request")).to_have_count(0)
    page.screenshot(path=site/"conflict.png")
    capture("Two Figma policies disagree. Relay stops the draft and asks for clarification.")
    switch("nina")
    click("How do I get Tableau access?")
    expect(page.locator("#thread")).to_contain_text("30 days")
    expect(page.locator("#refs")).not_to_contain_text("Harbor")
    capture("The same question at Summit has a different answer and a different source set.")
    click("Helpful")
    expect(page.get_by_role("button",name="Helpful")).to_have_attribute("aria-pressed","true")
    page.set_viewport_size({"width":375,"height":820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    player=browser.new_page(viewport={"width":1360,"height":1020})
    for i,caption in enumerate(shots):
        html=Path(tmp)/"frame.html"
        html.write_text(f"""<!doctype html><meta charset="utf-8"><style>
        body{{margin:0;background:#103733;color:white;font:600 25px/1.25 Arial,sans-serif}}
        img{{display:block}}div{{height:100px;display:flex;align-items:center;padding:0 36px;gap:28px}}
        b{{color:#b4ecb5;white-space:nowrap}}</style><img src="scene{i}.png">
        <div><b>0{i+1} / 06</b>{caption}</div>""",encoding="utf8")
        player.goto(html.as_uri())
        player.screenshot(path=Path(tmp)/f"frame{i}.png")
    browser.close()
    subprocess.run([os.environ.get("FFMPEG","ffmpeg"),"-loglevel","error","-y","-framerate","1/6",
                    "-i",str(Path(tmp)/"frame%d.png"),"-vf","fps=24","-c:v","libx264",
                    "-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",
                    str(site/"walkthrough.mp4")],check=True)
server.shutdown()
