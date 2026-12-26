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
        page.set_default_timeout(5000); page.set_default_navigation_timeout(30000)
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
    page.click("text=Choose an exam")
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
    page.click("nav >> text=Review")
    page.click("[data-act=review]")
    for _ in range(wrong):
        page.evaluate("actions.pick(1);actions.next()")
    check(page, "state.miss.length===0 && location.hash==='#result'")

    # Fixed mistakes come back after 1 day, again after 4 days, and then stay away
    check(page, f"Object.keys(state.later).length==={wrong}")
    page.evaluate("wake()"); check(page, "state.miss.length===0")
    for left in (wrong, 0):
        page.evaluate("()=>{for(const x of Object.values(state.later))x[1]=1;state.runs={};go('mistakes')}")
        check(page, f"state.miss.length==={wrong}")
        page.evaluate("()=>{for(const id of [...state.miss])mark(id,1);save()}")
        check(page, f"Object.keys(state.later).length==={left} && state.miss.length===0")

    # Time runs out during an exam, and while the student is on another page
    # Only answered questions count: a blank exam leaves no mistakes and no result
    page.evaluate("()=>{window.had=state.history.length;actions.exam(1,{dataset:{n:'1'}});actions.pick(2);state.runs[14].until=Date.now()-1;clock()}")
    check(page, "location.hash==='#result' && !state.runs[14] && state.miss.length===1 && state.history.length===had+1")
    page.evaluate("()=>{state.miss=[];actions.exam(2,{dataset:{n:'2'}});go('');state.runs[14].until=Date.now()-1;clock()}")
    check(page, "state.miss.length===0 && state.history.length===had+1 && state.expired")
    assert "Time ran out" in page.inner_text("main")
    page.click("main .alert a"); check(page, "location.hash==='#result' && !state.expired")

    # A running exam can be stopped
    page.evaluate("actions.exam(2,{dataset:{n:'2'}});go('exams')")
    page.once("dialog", lambda d: d.accept()); page.click("[data-act=stop]")
    check(page, "!state.runs[14] && state.history.length===had+1")

    # Exams start without English; using it is remembered
    page.evaluate("actions.exam(3,{dataset:{n:'3'}})")
    check(page, "state.en && document.body.classList.contains('noen') && !state.runs[14].en")
    page.click(".switches >> text=English"); check(page, "state.runs[14].en && !document.body.classList.contains('noen')")
    page.click(".switches >> text=English"); check(page, "state.runs[14].en && document.body.classList.contains('noen')")
    page.evaluate("actions.pick(1);actions.submit()")
    check(page, "state.history.at(-1).en && !document.body.classList.contains('noen')")

    # The keyboard keeps its place after every answer
    page.evaluate("()=>{state.runs={};actions.begin(0)}")
    page.keyboard.press("1"); check(page, "document.activeElement.matches('.explain h2')")
    page.keyboard.press("Enter"); check(page, "state.runs[0].pos===1 && document.activeElement.matches('.ask h1')")

    # Two tabs: the older tab takes over the newer progress and does not erase it
    page.evaluate("localStorage.clear();state=load();go('')")
    second = page.context.new_page(); second.goto(url)
    second.evaluate("()=>{state.done[0]=true;save()}")
    page.wait_for_function("state.done[0]===true")
    page.evaluate("go('words')")
    check(second, "JSON.parse(localStorage.getItem(site.key)).done[0]===true")
    second.close()

    # The student is told when progress cannot be saved
    page.evaluate("()=>{window.real=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('full')};state.steps[3]={};go('')}")
    assert "not saving" in page.inner_text("main")
    page.evaluate("()=>{Storage.prototype.setItem=real;state.steps={};go('exams');go('')}")
    assert "not saving" not in page.inner_text("main")

    # Three questions with the same choices are not next to each other
    check(page, """days.slice(0,14).every((_,d)=>{const ids=spread(d),g=ids.map(id=>question(id).slice(1,4).map(o=>o[0]).sort().join());
      return new Set(ids).size===days[d].q.length && ids.length===days[d].q.length && g.every((x,i)=>i<1||x!==g[i-1])})""")

    # All choices are visible on a short phone, in the exam as it starts
    page.set_viewport_size(dict(width=360, height=640))
    for n in (["0", "full"] if page.evaluate("!!site.full") else ["0", "5"]):
        page.evaluate("n=>{state.runs={};actions.exam(+n,{dataset:{n}})}", n)
        hidden = page.evaluate("""()=>{let n=0;const r=state.runs[14];for(let i=0;i<r.ids.length;i++){r.pos=i;render();scrollTo(0,0);
          if([...document.querySelectorAll('.choices button')].pop().getBoundingClientRect().bottom>document.querySelector('.quiz-foot').getBoundingClientRect().top+1)n++}return n}""")
        print("choices below the buttons, exam", n, hidden)
        assert hidden <= 5, hidden
    page.set_viewport_size(dict(width=390, height=800))
    page.evaluate("localStorage.clear();state=load();go('')")

    # Daily goal: answers and flashcards count once, and a day without study is only empty
    page.evaluate("()=>{localStorage.clear();state=load();go('')}")
    assert "Answer 10" in page.inner_text(".goal") and page.locator(".week li").count() == 7
    page.evaluate("()=>{actions.begin(0);for(let i=0;i<9;i++){actions.pick(1);actions.pick(2);actions.next()};go('')}")
    assert "1 more answer to go" in page.inner_text(".goal"), page.inner_text(".goal")
    page.evaluate("go('cards-1')"); page.click("text=Show meaning"); page.click("text=I know it"); page.evaluate("go('')")
    assert "goal is done" in page.inner_text(".goal") and page.locator(".week .full.now").count() == 1
    page.evaluate("()=>{for(let i=60;i>0;i--)state.days[dayKey(-i)]=1;count()}"); check(page, "Object.keys(state.days).length<=15 && studied()===11")
    page.evaluate("()=>{localStorage.clear();state=load();go('')}")

    # After an answer the question stays on screen, and the right answer can always be read
    for size in ((360, 640), (390, 800), (1280, 800)):
        page.set_viewport_size(dict(width=size[0], height=size[1]))
        bad = page.evaluate("""()=>{const bad=[];for(const d of [0,6,13]){state.runs={};start(d);go('');actions.begin(d);const r=state.runs[d];
          for(let i=0;i<r.ids.length;i++){scrollTo(0,999);actions.pick(2);const f=document.querySelector('.quiz-foot').getBoundingClientRect(),h=document.querySelector('.ask h1 [lang]').getBoundingClientRect(),
            y=document.querySelector('.choices .yes').getBoundingClientRect(),a=document.querySelector('.answer');
            if(h.top<50||h.bottom>f.top||f.bottom>innerHeight+1||(y.bottom>f.top+1&&!a.offsetHeight))bad.push([d,i,h.top|0,h.bottom|0,f.top|0,y.bottom|0]);actions.next()}}return bad}""")
        assert not bad, (size, bad[:6], len(bad))
    page.evaluate("()=>{localStorage.clear();state=load();go('')}")
    page.set_viewport_size(dict(width=390, height=800))

    # On phones the top bar is one row; it leaves while reading down and comes back
    page.evaluate("go('read-1')")
    assert page.evaluate("document.querySelector('header').offsetHeight") <= 60
    assert page.evaluate("document.querySelector('.story').getBoundingClientRect().top") <= 230
    page.mouse.move(200, 400); page.mouse.wheel(0, 900); page.wait_for_function("document.querySelector('header').getBoundingClientRect().bottom<=0")
    assert page.locator("nav >> text=Words").is_visible()
    page.mouse.wheel(0, -200); page.wait_for_function("document.querySelector('header').getBoundingClientRect().top===0")

    # Dark mode: follows the device, a choice wins and is remembered, and choosing the device setting clears it
    check(page, "theme()==='light'")
    page.emulate_media(color_scheme="dark"); page.wait_for_function("theme()==='dark'")
    page.click("#theme"); page.reload(); check(page, "theme()==='light' && localStorage.getItem('machi-theme')==='light'")
    page.click("#theme"); check(page, "theme()==='dark' && !localStorage.getItem('machi-theme')")

    # Text is easy to read in both modes (WCAG AA)
    CONTRAST = """()=>{const lum=c=>{const v=c.slice(0,3).map(x=>(x/=255)<=.03928?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2]},
      num=s=>(s.match(/[\d.]+/g)||[]).map(Number),out=[];
      for(const e of document.querySelectorAll('body *')){if(!e.offsetParent||e.closest('.sr,.skip,:disabled:not(.choices button),svg,img,noscript')||![...e.childNodes].some(n=>n.nodeType===3&&n.data.trim()))continue;
        const s=getComputedStyle(e),fg=num(s.color);let p=e,bg;while(p){const c=getComputedStyle(p).backgroundColor,v=num(c);if(v.length===3||v[3]===1){bg=v;break}p=p.parentElement}
        const a=lum(fg),b=lum(bg||[255,255,255]),k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05),px=parseFloat(s.fontSize),big=px>=24||(px>=18.6&&s.fontWeight>=700);
        if(k<(big?3:4.5))out.push([k.toFixed(2),e.className||e.tagName,e.textContent.slice(0,20)])}return out}"""
    for mode in ("light", "dark"):
        page.emulate_media(color_scheme=mode); page.wait_for_function("m=>theme()===m", arg=mode)
        page.evaluate("()=>{state.done={0:true,1:true};state.steps={2:{read:true}};state.exams={0:{s:site.exam.sections.map(x=>x.n),tries:1,at:1}};state.miss=['0-1'];for(let i=0;i<9;i++)state.ok['0-'+i]=i%2;state.days={[dayKey()]:4};state.history=[h0=({s:[0,0],paper:0})]}")
        for where in ("", "read-3", "words-1", "practice-1", "cards-1", "exams", "exam-1", "words", "mistakes"):
            page.evaluate("w=>go(w)", where); low = page.evaluate(CONTRAST); assert not low, (mode, where, low[:5])
        for v in (1, 2):
            page.evaluate("v=>{state.runs={};actions.begin(4);actions.pick(v)}", v); low = page.evaluate(CONTRAST); assert not low, (mode, "answer", v, low[:5])
        page.evaluate("()=>{actions.exam(1,{dataset:{n:'1'}});actions.pick(1);actions.flag();state.runs[14].until=Date.now()+2e5;clock()}"); low = page.evaluate(CONTRAST); assert not low, (mode, "exam", low[:5])
        page.evaluate("go('check')"); low = page.evaluate(CONTRAST); assert not low, (mode, "check", low[:5])
        page.evaluate("actions.submit()"); low = page.evaluate(CONTRAST); assert not low, (mode, "result", low[:5])
    page.emulate_media(color_scheme="light")
    page.evaluate("()=>{localStorage.clear();state=load();go('')}")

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

    # Today's review: the mistake is included, ten different questions, no exam questions
    page.evaluate("go('mistakes')")
    assert page.locator(".levels li").count() == 14
    page.click("[data-act=today]")
    check(page, "new Set(state.runs.today.ids).size===10 && state.runs.today.ids.includes(state.miss[0]) && state.runs.today.ids.every(id=>parseInt(id)<14)")
    page.evaluate("()=>{for(let i=0;i<10;i++){actions.pick(1);actions.next()}}")
    assert "review finished" in page.inner_text("h1")
    page.evaluate("go('mistakes')"); assert "review is done" in page.inner_text(".today")
    # The mistake was answered right today, but the score waits for later days
    check(page, "Object.keys(state.later).length===1 && levels()[0].d===0 && levels()[0].right===levels()[0].n-1")
    check(page, "state.miss.length===0 && !state.runs.today && !('today' in state.done)")

    # Listening: every Japanese text can be read, with no furigana read twice and no symbols left
    page.evaluate("go('read-1')")
    bad = page.evaluate("""days.flatMap(d=>[...(d.story||[]),...(d.notes||[]).flatMap(n=>[[n[0]],[n[2]]]),...d.v,...d.q.flat()].map(x=>spoken(x[0]))).filter(t=>/[<>−＋÷×＝㎡㎥]/.test(t))""")
    assert not bad, bad[:5]
    page.evaluate("""()=>{window.said=[];window.SpeechSynthesisUtterance=function(t){this.text=t};
      Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{cancel(){},getVoices:()=>[{lang:'ja-JP',name:'Test'}],speak(u){said.push(u.text);if(said.length<99)setTimeout(u.onend,1)}}});findVoice()}""")
    page.click(".story [data-act=say]")
    page.wait_for_function("said.length>3 && !document.querySelector('.talking')")
    page.evaluate("speechSynthesis.getVoices=()=>[];findVoice()")
    assert not page.locator("[data-act=say]").first.is_visible() and page.locator(".needvoice").is_visible()

    # Flashcards and search
    page.evaluate("go('cards-1')")
    page.click("text=Show meaning"); page.click("text=Again")
    for _ in range(page.evaluate("days[0].v.length")):
        page.click("text=Show meaning"); page.click("text=I know it")
    assert "You know all" in page.inner_text("h1")
    page.evaluate("go('cards-due')"); assert "No words" in page.inner_text("h1")
    page.evaluate("()=>{for(const x of Object.values(state.cards))x[1]=1;go('mistakes')}")
    page.click("a[href='#cards-due']")
    for _ in range(page.evaluate("days[0].v.length")):
        page.click("text=Show meaning"); page.click("text=I know it")
    assert "Finished" in page.inner_text("h1")
    check(page, "dueWords().length===0 && Object.values(state.cards).every(x=>x[0]>=1&&x[1]>Date.now())")

    # Readiness: only new exams without English count
    page.evaluate("""()=>{window.h=(paper,more)=>({s:site.exam.sections.map(x=>x.n),paper,fresh:true,en:false,...more});
      state.history=[h(0),h(1),h(1,{fresh:false}),h(2,{en:true})];go('exams')}""")
    assert "2 of 3" in page.inner_text(".ready")
    page.evaluate("()=>{state.history.push(h(5));go('exams')}")
    assert "good shape" in page.inner_text(".ready")
    page.evaluate("()=>{state.history.push(h(6,{s:[0,0]}));go('exams')}")
    assert "0 of 3" in page.inner_text(".ready")
    page.evaluate("""()=>{state.history=[];state.exams={};for(const n of [3,3]){actions.exam(n,{dataset:{n}});for(let i=0;i<36;i++){actions.pick(1);actions.next()};actions.submit()}}""")
    check(page, "state.history[0].fresh && !state.history[1].fresh && streak()===1")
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
        for where in ("", "read-1", "read-5", "read-9", "words-1", "practice-3", "cards-2", "cards-due", "exams", "exam-1", "words", "mistakes", "quiz"):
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
    page.goto(url + "#day-99"); page.wait_for_selector(".route")
    page.goto(url + "#result"); page.wait_for_selector(".route")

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
    # Works without internet after the first visit
    if url.startswith("file:"):
        import functools, http.server, threading
        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a): pass
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(Path(__file__).parent)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        web = f"http://localhost:{server.server_port}/"
    else:
        web = url
    c = b.new_context(); off = c.new_page(); off.goto(web)
    off.evaluate("navigator.serviceWorker.ready.then(()=>1)")
    c.set_offline(True)
    if url.startswith("file:"): server.shutdown(); server.server_close()
    off.reload(); off.wait_for_selector(".route"); off.evaluate("go('read-3')"); off.wait_for_selector(".notes"); assert off.locator(".notes li").count() >= 7
    c.close()

    broken = open_page(); broken.evaluate("localStorage.setItem(site.key,'broken')"); broken.reload()
    broken.wait_for_selector(".route")

    assert not errors, errors
    print("Passed:", key)
    b.close()
