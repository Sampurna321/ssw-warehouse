"""Uses the course like a student in a real browser. Usage: python verify.py [url]
The same file is used in every course."""
import json, sys
from pathlib import Path
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name("index.html").resolve().as_uri()

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome")
    errors = []

    def open_page(saved=None, width=390, calm=True):
        c = b.new_context(viewport=dict(width=width, height=800), reduced_motion="reduce" if calm else "no-preference")
        page = c.new_page()
        page.set_default_timeout(5000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(url)
        if saved is not None:
            page.evaluate("s=>{localStorage.setItem(site.key,JSON.stringify(s))}", saved)
            page.reload()
        return page

    def check(page, s):
        assert page.evaluate(s), s

    fits = "document.documentElement.scrollWidth<=innerWidth"
    page = open_page()
    key = page.evaluate("site.key")

    # A new student opens an exam before finishing any lesson
    check(page, "doneCount()===0")
    page.click(".ticket >> nth=6")
    page.click("text=Start exam")
    check(page, "run=state.runs[14], run.paper===6 && run.ids.length===36")
    page.keyboard.press("2")
    check(page, "Object.keys(state.runs[14].answers).length===1")
    page.keyboard.press("Enter")
    check(page, "state.runs[14].pos===1")
    page.click("[data-act=flag]")
    page.reload()
    check(page, "state.runs[14].pos===1 && state.runs[14].flags[1] && location.hash==='#quiz'")
    page.click(".leave")
    assert "still running" in page.inner_text("main")
    page.goto(url + "#exam-3")
    assert "deletes those answers" in page.inner_text("main")
    page.click("[data-act=resume]")

    # Every exam can be answered and passed; one wrong section means not passed
    for n in range(11 if page.evaluate("!!site.full") else 10):
        name = "full" if n == 10 else str(n)
        page.evaluate("n=>actions.exam(+n,{dataset:{n}})", name)
        page.evaluate("""()=>{const size=state.runs[14].ids.length;
          for(let i=0;i<size;i++){actions.pick(1); if(document.documentElement.scrollWidth>innerWidth)throw Error('wide '+state.runs[14].ids[i]); actions.next()}}""")
        check(page, "location.hash==='#check'")
        page.click("text=Submit exam")
        assert "You passed" in page.inner_text("h1"), name
        check(page, f"state.exams['{name}'].tries===1 && passed(state.exams['{name}'].s,'{name}'==='full'?'full':+'{name}')")
    page.evaluate("actions.exam(0,{dataset:{n:'0'}})")
    page.evaluate("()=>{const need=site.exam.sections[1].pass, a=site.exam.sections[0].n; for(let i=0;i<36;i++){actions.pick(i<a+need-1?1:2);actions.next()}; actions.submit()}")
    assert "Not passed yet" in page.inner_text("h1")
    check(page, "state.exams[0].tries===2 && sum(state.exams[0].s)===36")
    wrong = page.evaluate("state.miss.length")
    assert wrong == page.evaluate("site.exam.sections[1].n-site.exam.sections[1].pass+1")
    assert page.locator(".review li:visible").count() == wrong
    page.click("text=Only wrong ones")
    assert page.locator(".review li:visible").count() == 36

    # Mistakes disappear when answered correctly
    page.click("nav >> text=Mistakes")
    page.click("text=Practice mistakes")
    for _ in range(wrong):
        page.evaluate("actions.pick(1);actions.next()")
    check(page, "state.miss.length===0 && location.hash==='#result'")

    # Time runs out during an exam, and while the student is on another page
    page.evaluate("actions.exam(1,{dataset:{n:'1'}});state.runs[14].until=Date.now()-1;clock()")
    check(page, "location.hash==='#result' && !state.runs[14] && state.miss.length===36")
    page.evaluate("actions.exam(1,{dataset:{n:'1'}});go('words');state.runs[14].until=Date.now()-1;clock()")
    check(page, "location.hash==='#words' && !state.runs[14]")
    page.evaluate("localStorage.clear();state=load();go('')")

    # A new student can open every day
    for d in range(14):
        page.goto(url + f"#day-{d + 1}")
        assert page.locator(".story").is_visible()
        page.goto(url + "#")
        page.locator(".route li a").nth(d).click()
        check(page, f"location.hash==='#day-{d + 1}'")
    page.goto(url + "#")

    # The whole 14-day course
    for d in range(14):
        check(page, f"nextDay()==={d}")
        # Read, words, practice: the same three steps every day
        page.evaluate(f"go('day-{d + 1}')")
        check(page, fits)
        assert page.locator(".story p").count() == 2 and page.locator(".notes li").count() >= 7
        page.click("text=Go to words"); check(page, f"location.hash==='#words-{d + 1}'"); check(page, fits)
        page.click("text=Go to practice"); check(page, f"location.hash==='#practice-{d + 1}'"); check(page, fits)
        check(page, f"stepNow({d})==='practice'")
        page.evaluate(f"actions.begin({d})")
        page.evaluate("""d=>{for(let i=0;i<days[d].q.length;i++){
          actions.next(); if(state.runs[d].pos!==i)throw Error('skipped without an answer');
          actions.pick(d===0&&i===0?2:1); if(d===0&&i===0&&!document.querySelector('.explain a[href="#read-1"]'))throw Error('no reading link'); if(document.documentElement.scrollWidth>innerWidth)throw Error('wide '+d+'-'+i); actions.next()}}""", d)
        check(page, f"state.done[{d}] && !state.runs[{d}]")
    check(page, "nextDay()===-1 && state.miss.length===1")
    page.evaluate("go('')")
    assert "14 of 14" in page.inner_text("main")

    # Flashcards and search
    page.evaluate("go('cards-1')")
    page.click("text=Show meaning"); page.click("text=Again")
    for _ in range(page.evaluate("days[0].v.length")):
        page.click("text=Show meaning"); page.click("text=I know it")
    assert "You know all" in page.inner_text("h1")
    page.click("nav >> text=Words")
    for want in page.evaluate("""(()=>{const j=days[0].v[0][0];return [j.replace(/<rt>.*?<\\/rt>|<[^>]+>/g,''),
        j.replace(/<ruby>.*?<rt>(.*?)<\\/rt><\\/ruby>/g,'$1'), days[0].v[0][1].toUpperCase()]})()"""):
        page.fill("#find", want)
        assert page.locator(".words>div:visible").count() >= 1, want
    page.fill("#find", "zzzz")
    assert page.locator("#none").is_visible()

    # Switches, also inside a question
    page.evaluate("actions.begin(0)")
    page.click(".switches >> text=ふりがな"); page.click(".switches >> text=English")
    check(page, "getComputedStyle(document.querySelector('rt')).display==='none' && getComputedStyle(document.querySelector('.en')).display==='none'")
    page.reload(); check(page, "!state.ruby && !state.en")
    page.click(".switches >> text=ふりがな"); page.click(".switches >> text=English")

    # Every page fits every screen and has targets that are easy to press
    for width in (320, 390, 768, 1024, 1280):
        page.set_viewport_size(dict(width=width, height=800))
        for where in ("", "read-1", "read-5", "read-9", "words-1", "practice-3", "cards-2", "exams", "exam-1", "words", "mistakes", "quiz"):
            page.evaluate("w=>go(w)", where)
            check(page, fits)
            small = page.evaluate("[...document.querySelectorAll('a:not(.skip),button')].filter(e=>e.offsetParent&&!e.closest('footer')&&(e.getBoundingClientRect().height<43||e.getBoundingClientRect().width<43)).map(e=>e.outerHTML.slice(0,90))")
            assert not small, (width, where, small)

    # Normal motion: real clicks, browser Back, wrong addresses
    page = open_page(width=1280, calm=False)
    page.click("text=Start lesson"); page.click("text=Go to words"); page.click("text=Go to practice"); page.click("text=Start practice")
    page.locator(".choices button").first.click()
    page.click("[data-act=next]")
    page.wait_for_function("state.runs[0].pos===1")
    page.go_back(); page.wait_for_selector("text=Continue at question 2")
    page.goto(url + "#day-99"); page.wait_for_selector(".tickets")
    page.goto(url + "#result"); page.wait_for_selector(".tickets")

    # Progress saved by the earlier versions
    if key == "yado1-v1":
        old = open_page(dict(done=15, ruby=False, en=True, miss=["0-2", "14-50"], history=[[20, 4]],
                             papers=[["14-1"]], last=dict(ids=[f"14-{i}" for i in range(36)], answers={"0": 1}, until=1)))
        check(old, "doneCount()===14 && nextDay()===-1 && !state.ruby && state.miss.length===2 && !state.papers")
        old.evaluate("go('exams')"); assert "Passed" in old.inner_text(".past")
        old.evaluate("go('result')"); assert "earlier mock exam" in old.inner_text("h1")
        ids = [f"14-{i}" for i in range(36)]
        old = open_page(dict(done=1, miss=["0-2"], runs={
            "1": dict(ids=[f"1-{i}" for i in range(6)], orders=[[3, 2, 1]] * 6, pos=3, answers={"0": 1, "1": 1, "2": 1}),
            "14": dict(ids=ids, orders=[[3, 2, 1]] * 36, pos=5, answers={"0": 1}, until=9e15)}))
        check(old, "state.runs[1].pos===3 && state.runs[1].orders[0][0]===3 && state.runs[1].ids.length===days[1].q.length && state.done[0]")
        old.evaluate("go('exams')"); old.click("[data-act=resume]")
        check(old, "state.runs[14].pos===5")
        old.evaluate("actions.flag();go('check')"); old.click("text=Submit exam")
        check(old, "state.history.length===1 && !Object.keys(state.exams).length")
    else:
        old = open_page(dict(done={"0": True, "2": True, "12": True}, step={}, best={"12": 70, "13": 65}, f=False, e=True,
                             miss=["v:0:0", "p:1:2", "m:31"], quiz=None))
        check(old, "doneCount()===2 && state.done[2] && !state.ruby && state.miss.includes('1-2') && state.miss.includes('15-31')")
        check(old, "state.exams.full.s[0]===21 && state.exams.full.s[1]===13")
        old.reload(); check(old, "doneCount()===2 && state.v===2")
    broken = open_page(); broken.evaluate("localStorage.setItem(site.key,'broken')"); broken.reload()
    broken.wait_for_selector(".tickets")

    assert not errors, errors
    print("Passed:", key)
    b.close()
