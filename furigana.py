"""Adds furigana. readings.txt holds word:reading pairs that override the dictionary."""
# python -m pip install fugashi unidic-lite jaconv
from pathlib import Path
import re, fugashi, jaconv

tag = fugashi.Tagger()
here = Path(__file__).resolve().parent
fix = dict(l.split(":") for l in (here / "readings.txt").read_text(encoding="utf8").split())
used = {}
KANJI = "[一-龯々]"

COUNTERS = dict(l.split(":") for l in (
    "箱:はこ 枚:まい 個:こ 段:だん 台:だい 期:き 品:ひん 室:しつ 回:かい 部屋:へや 文字:もじ 皿:さら 度:ど 名:めい "
    "円:えん 番:ばん 番目:ばんめ 段目:だんめ 倍:ばい 級:きゅう 類:るい 型:がた 冊:さつ 号室:ごうしつ 種類:しゅるい 方向:ほうこう 面:めん 組:くみ 点:てん "
    "人:にん 人用:にんよう 時間:じかん 時:じ 年:ねん 月:がつ 段以上:だんいじょう 歩:ほ 泊:はく 本:ほん 階:かい 分:ふん 日:にち").split())
DAYS = {"1": "いちにち", "2": "ふつか", "3": "みっか", "4": "よっか", "5": "いつか", "6": "むいか",
        "7": "なのか", "8": "ようか", "9": "ここのか", "10": "とおか", "14": "じゅうよっか", "20": "はつか", "24": "にじゅうよっか"}
number = r"(?<![\d.,])[\d,]+(?:\.\d+)?(?:" + "|".join(sorted(COUNTERS, key=len, reverse=True)) + ")"
known = "|".join(map(re.escape, sorted(fix, key=len, reverse=True)))
pat = re.compile(f"((?<!\\d)(?:{known})(?:(?<!\\d時)|(?!間))|{number})")


def mark(t, r):
    used[t] = r
    return f"<ruby>{t}<rt>{r}</rt></ruby>"


ALWAYS = {"者": "しゃ", "室": "しつ", "階": "かい", "空": "から", "札": "ふだ", "他": "ほか", "年": "ねん", "器": "き",
          "貫": "かん", "升": "しょう", "明日": "あした", "枚": "まい", "表": "ひょう", "庫": "こ", "乳": "にゅう", "鏡": "かがみ",
          "名": "めい"}
# Single kanji read one way after another kanji and another way elsewhere.
JOINED = {"数": ("すう", "かず"), "箱": ("ばこ", "はこ"), "品": ("ひん", "しな"), "後": ("ご", "あと"), "中": ("ちゅう", "なか"),
          "時": ("じ", "とき"), "物": ("ぶつ", "もの"), "車": ("しゃ", "くるま"), "店": ("てん", "みせ"), "人": ("にん", "ひと"),
          "日": ("び", "ひ"), "外": ("がい", "そと")}


def reading(t, w, before):
    if t in ALWAYS:
        return ALWAYS[t]
    if t in JOINED:
        joined = bool(re.search(KANJI + "$", before)) or (t in "数箱車店外" and bool(re.search("[ァ-ヶーA-Z]$", before)))
        return JOINED[t][0 if joined else 1]
    if t == "方" and not re.search("[左右上下前後]の$", before) and re.search("[たるのな]$|んだ$", before):
        return "かた"
    return jaconv.kata2hira(w.feature.kana or "")


def count(t):
    n, c = re.match(r"([\d,.]+)(.+)", t).groups()
    if c == "日" and n in DAYS:
        return mark(t, DAYS[n])
    if c in ("人", "人用") and n in "12":
        return mark(t, {"1": "ひとり", "2": "ふたり"}[n] + ("よう" if c == "人用" else ""))
    r, last = COUNTERS[c], n[-1]
    if c == "分" and last in "134680": r = "ぷん"
    if c == "本": r = "ぼん" if last == "3" else "ぽん" if last in "1680" else r
    if c == "階" and last == "3": r = "がい"
    if c == "泊" and last in "13680": r = "ぱく"
    return n + mark(c, r)


def ruby(s):
    out = before = ""
    for bit in pat.split(s):
        if bit in fix:
            out += mark(bit, fix[bit]) if re.search(KANJI, bit) else bit
        elif re.fullmatch(number, bit):
            out += count(bit)
        else:
            for w in tag(bit):
                t = str(w)
                out += mark(t, reading(t, w, before)) if re.search(KANJI, t) else t
                before += t
            continue
        before += bit
    return out


def pair(p):
    a, b = p.split("/", 1)
    return [ruby(a), b]


def row(s):
    return [pair(x) for x in s.split("|")]


def groups(path):
    """Each group is one @day line with three choices, then one question line per choice."""
    lines = Path(path).read_text(encoding="utf8").splitlines()
    assert len(lines) % 4 == 0, path
    found = []
    for i in range(0, len(lines), 4):
        head, *options = lines[i].split("|")
        assert head.startswith("@") and len(options) == 3, lines[i]
        found.append((head[1:], [question(options, k, l) for k, l in enumerate(lines[i + 1:i + 4])]))
    return found


def question(options, k, line):
    options = [pair(o) for o in options]
    prompt, why = row(line)
    if not prompt[0].endswith(("？", "か。")):
        prompt[0] += ruby("どうしますか。" if not is_noun(options) else "どれが合いますか。")
    if not prompt[1].endswith("?"):
        prompt[1] += " What fits best?"
    return [prompt, *options[k:], *options[:k], why]


def is_noun(options):
    plain = [re.sub("<rt>.*?</rt>|<[^>]+>", "", o[0]) for o in options]
    return not all(re.search("[うくぐすつぬぶむる]$", p) for p in plain)


def report(known=()):
    """Prints readings not seen before so a person can check them."""
    print(" ".join(f"{t}:{r}" for t, r in used.items() if t not in known and t not in fix))


def read_stories(path):
    """reading.txt: "#day", then story lines ">ja/en", then notes "title ja/en|body ja/en"."""
    days = []
    for line in Path(path).read_text(encoding="utf8").splitlines():
        if line.startswith("#"):
            assert int(line[1:]) == len(days) + 1, line
            days.append(dict(story=[], notes=[]))
        elif line.startswith(">"):
            days[-1]["story"].append(pair(line[1:]))
        elif line:
            title, body = line.split("|")
            days[-1]["notes"].append(pair(title) + pair(body))
    assert len(days) == 14 and all(len(d["story"]) == 2 for d in days)
    return days
