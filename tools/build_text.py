#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 tools/source/ 下的维基文库原文整理成网页用的数据：

  data/text-shanghan.js  《伤寒论》宋本第五至十四篇，398 条，含各方原文
  data/text-jingui.js    《金匮要略》第一至二十二篇的条文，以及金匮方的方后注

用法：python3 tools/build_text.py
      python3 tools/build_text.py --check   只校验、打印报告，不写文件

说明：
- 伤寒论底本是维基文库《傷寒論（宋本）》（繁体），用 macOS 自带的 ICU 转换成简体，
  所以这个脚本只能在 macOS 上运行。生成的 data/*.js 已经提交进仓库，平时不用重跑。
- 金匮要略底本是维基文库《金匱要略》（繁体，段落较完整），转成简体；
  另用《金匱要略方論》（简体）逐段交叉比对，差异大的段落列在 tools/source/jingui-crosscheck.txt。
  两份底本的方剂部分都不完整，网页上的方剂组成以 data/formulas.js 为准；
  金匮方的方后注先取《金匱要略》，缺的据《金匱要略方論》补，药味数与目录不符的不收（见 jingui_preps）。
- 伤寒论 398 条按通行编号：每篇条数固定，原文第 62 条起自带的编号也逐条核对。
"""
import difflib
import json
import os
import re
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "source")
OUT = os.path.join(ROOT, "data")
CHECK_ONLY = "--check" in sys.argv

SOURCES = json.load(open(os.path.join(SRC, "SOURCES.json"), encoding="utf-8"))

# ---------------------------------------------------------------- 繁转简

# ICU 转不了或转得不合中医通行写法的字，转换后再替换
POST_MAP = [
    ("朮", "术"), ("蚘", "蛔"), ("麪", "面"), ("鍼", "针"), ("濇", "涩"), ("欬", "咳"),
    ("煖", "暖"), ("讝", "谵"), ("箇", "个"), ("黄蘗", "黄柏"), ("蘗", "柏"), ("檗", "柏"), ("黄耆", "黄芪"),
    ("鞕", "硬"), ("麤", "粗"), ("脇", "胁"), ("脅", "胁"), ("鬭", "斗"), ("顦", "憔"),
    ("嚥", "咽"), ("逺", "远"), ("𥆧", "瞤"),
    ("𬹼", "齘"),        # ICU 把“齘”转成扩展 E 区的类推简化字，多数字体显示不了
]
# 这些字转换前先保护起来，避免被转成意义不同的简体字
PROTECT = {"癥": ""}


def t2s(text):
    for k, v in PROTECT.items():
        text = text.replace(k, v)
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, "in.txt"), os.path.join(d, "out.txt")
        open(a, "w", encoding="utf-8").write(text)
        subprocess.run(["osascript", "-l", "JavaScript", os.path.join(ROOT, "tools", "t2s.jxa.js"), a, b],
                       check=True, capture_output=True)
        out = open(b, encoding="utf-8").read()
    for k, v in PROTECT.items():
        out = out.replace(v, k)
    for k, v in POST_MAP:
        out = out.replace(k, v)
    return out


def clean_wiki(s):
    s = re.sub(r"-\{([^}]*)\}-", r"\1", s)            # 防转换标记
    s = re.sub(r"\{\{\*\|([^}]*)\}\}", r"（\1）", s)   # 小字注
    s = re.sub(r"\{\{PUA\|([^}]*)\}\}", r"\1", s)
    s = re.sub(r"'''", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    return s


# ---------------------------------------------------------------- 伤寒论

CN_DIGIT = {"〇": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}

# 篇（宋本篇次）→ 简称、篇名、起止条号
SHL_CHAPTERS = [
    ("第五", "taiyang1", "辨太阳病脉证并治（上）", 1, 30),
    ("第六", "taiyang2", "辨太阳病脉证并治（中）", 31, 127),
    ("第七", "taiyang3", "辨太阳病脉证并治（下）", 128, 178),
    ("第八", "yangming", "辨阳明病脉证并治", 179, 262),
    ("第九", "shaoyang", "辨少阳病脉证并治", 263, 272),
    ("第十", "taiyin", "辨太阴病脉证并治", 273, 280),
    ("第十一", "shaoyin", "辨少阴病脉证并治", 281, 325),
    ("第十二", "jueyin", "辨厥阴病脉证并治", 326, 381),
    ("第十三", "huoluan", "辨霍乱病脉证并治", 382, 391),
    ("第十四", "chaihou", "辨阴阳易差后劳复病脉证并治", 392, 398),
]


def cn_number(s):
    if all(c in CN_DIGIT for c in s):
        n = 0
        for c in s:
            n = n * 10 + CN_DIGIT[c]
        return n
    return None


def is_formula_note(text):
    # 林亿等校注混排成段落的情况，例如“附子泻心汤，本云：加附子……”
    return bool(re.match(r"^[一-鿿]{2,10}[湯汤]，本云", text))


def parse_shanghan(report):
    raw = clean_wiki(open(os.path.join(SRC, "shanghan-songben.wiki"), encoding="utf-8").read())
    parts = re.split(r"^(={2,3}[^=\n]+={2,3})\s*$", raw, flags=re.M)
    bodies = {}
    for i in range(1, len(parts), 2):
        title = parts[i].strip("= ").strip()
        m = re.search(r"(第[一二三四五六七八九十]+)$", title)
        if m and title.startswith("辨"):
            bodies[m.group(1)] = parts[i + 1]

    chapters, articles, formulas = [], [], []
    for key, cid, cname, start, end in SHL_CHAPTERS:
        body = bodies[key]
        arts, cur = [], None
        for line in body.splitlines():
            if not line.strip():
                continue
            if re.match(r"^:+;", line):       # 方名行（个别写成“::;”）
                cur = {"name": re.sub(r"^:+;", "", line).strip(), "lines": [], "after": None, "_idx": len(arts)}
                formulas.append(cur)
                continue
            if line.startswith(":"):
                if cur is None:
                    # 原文漏了方名行：从上一条“……汤主之”推出方名
                    m = re.search(r"([一-鿿]{2,12}?[湯汤丸散])主之", arts[-1]) if arts else None
                    if not m:
                        report.append(f"[伤寒] {cname}：方剂行前面没有方名：{line[:30]}")
                        continue
                    cur = {"name": m.group(1), "lines": [], "after": None, "_idx": len(arts)}
                    formulas.append(cur)
                    report.append(f"[伤寒] {cname}：补出漏掉的方名行“{m.group(1)}”")
                cur["lines"].append(line.lstrip(":").strip())
                continue
            if re.match(r"^[ \t　]+\S", line):
                text = line.strip()
                if is_formula_note(text):
                    if cur is not None:
                        cur["lines"].append(text)
                    else:
                        report.append(f"[伤寒] {cname}：校注段落找不到所属方剂：{text[:30]}")
                    continue
                arts.append(text)
                cur = None
                continue
            if cur is not None:          # 没有缩进也没有冒号：方剂的续行
                cur["lines"].append(line.strip())
                continue
            report.append(f"[伤寒] {cname}：无法归类的行：{line[:40]}")

        expected = end - start + 1
        if len(arts) != expected:
            raise SystemExit(f"[伤寒] {cname} 条数 {len(arts)}，应为 {expected}，请检查原文格式")
        for k, text in enumerate(arts):
            n = start + k
            m = re.match(r"^([〇零一二三四五六七八九]+)、", text)
            if m:
                if cn_number(m.group(1)) != n:
                    raise SystemExit(f"[伤寒] 第 {n} 条原文自带编号是 {m.group(1)}，对不上")
                text = text[m.end():]
            articles.append({"n": n, "ch": cid, "text": text})
        for f in formulas:
            if f["after"] is None and "_idx" in f and f.get("_ch") is None:
                f["_ch"] = cid
                f["after"] = start + f["_idx"] - 1 if f["_idx"] > 0 else None
        chapters.append({"id": cid, "name": cname, "from": start, "to": end})

    out_formulas = []
    for f in formulas:
        name = re.sub(r"方$", "", f["name"]).strip()
        lines = [l for l in f["lines"] if l]
        out_formulas.append({
            "name": name,
            "after": f["after"],
            "herbs": lines[0] if lines else "",
            "prep": "\n".join(lines[1:]),
        })
    return chapters, articles, out_formulas


# ---------------------------------------------------------------- 金匮要略

def cn_small(s):
    """一至九十九的中文数字。"""
    if s == "十":
        return 10
    if s.startswith("十"):
        return 10 + CN_DIGIT[s[1]]
    if s.endswith("十"):
        return CN_DIGIT[s[0]] * 10
    if "十" in s:
        a, b = s.split("十")
        return CN_DIGIT[a] * 10 + CN_DIGIT[b]
    return CN_DIGIT[s]


def jingui_chapter_no(title):
    m = re.search(r"第([一二三四五六七八九十]+)$", title)
    return cn_small(m.group(1)) if m else None


def parse_jingui(report):
    """以繁体本《金匱要略》为条文底本（段落较完整）。方剂行从条文中剔除，组成以 data/formulas.js 为准，
    方后注由 jingui_preps 校验后采用。"""
    raw = clean_wiki(open(os.path.join(SRC, "jingui.wiki"), encoding="utf-8").read())
    # 维基文库编者混入正文的按语
    for pat, why in [(r"課本：宜作「[^」]*」", "胸痹篇按语"), (r"課本：一無蠶字", "水气篇按语")]:
        raw, k = re.subn(pat, "", raw)
        if not k:
            raise SystemExit(f"[金匮] 没找到要删除的按语（{why}），底本可能已经修改")
        report.append(f"[勘误] 金匮：删除维基文库编者按语（{why}）")
    parts = re.split(r"^(==[^=\n]+==)\s*$", raw, flags=re.M)
    # 方名行：方名后的说明一般不超过 40 字；带书名的附方（“《外臺》防己黃耆湯：治風水……”）说明可以更长
    header_re = re.compile(r"^(《[^》]{1,8}》)?([一-鿿]{1,14}?(?:湯|丸|散|煎|飲|酒|膏|方))方?\*?[：:](.*)$")
    # 单冒号缩进的方名行，如“:烏頭湯方：治腳氣疼痛……”“:《千金方》越婢加朮湯：……”，后面的说明可以很长
    indent_head_re = re.compile(r"^:(?![:;])\s*(《[^》]{1,8}》)?([一-鿿]{1,14}?(?:湯|丸|散|煎|飲|酒|膏))(?:（[^）]*）)?方?[：:](.*)$")
    # 任何写法的方名行，用来检查有没有漏认的方剂块
    any_head_re = re.compile(r"^[:;\s]*(?:《[^》]{1,8}》)?(?![上右])([一-鿿]{1,14}?(?:湯|丸|散|煎|飲|酒|膏))(?:（[^）]*）)?方?[：:]")
    chapters, formulas, missed = [], [], []
    for i in range(1, len(parts), 2):
        title = parts[i].strip("= ").strip()
        no = jingui_chapter_no(title)
        if no is None or no > 22:
            continue
        name = re.sub(r"第[一二三四五六七八九十]+$", "", title)
        paras, cur, fu, k = [], None, False, 0
        # 维基文库里“【附方】”小标题的位置并不可靠（其后常常仍是仲景原文），所以段落不按它区分
        for line in parts[i + 1].splitlines():
            if re.match(r"^===.*===\s*$", line.strip()):      # 篇内小标题（附方、附注等）
                cur = None
                continue
            s = line.strip()
            if not s or s.startswith("{{") or s.startswith("|") or s.startswith("}}"):
                continue
            if re.match(r"^（?[論论][^）]{0,20}(首|條|条)", s):      # 篇首“論十三首、脈證二條。”
                continue
            if re.match(r"^:+;", line):
                cur = {"name": re.sub(r"方?[：:]?$", "", re.sub(r"^:+;", "", line).strip()), "ch": no,
                       "after": paras[-1]["id"] if paras else None, "lines": [], "fu": fu}
                formulas.append(cur)
                continue
            im = indent_head_re.match(line)
            if im:
                cur = {"name": im.group(2), "ch": no, "after": paras[-1]["id"] if paras else None,
                       "lines": [], "fu": fu or bool(im.group(1)), "note": im.group(3).strip()}
                formulas.append(cur)
                continue
            if line.startswith(":"):
                if not line.startswith("::") and any_head_re.match(line):
                    missed.append(f"第{no}篇：{s[:30]}")
                if cur is not None:
                    cur["lines"].append(line.lstrip(":").strip())
                continue
            if re.match(r"^【?附方】?[：:]?$", s):     # “附方：”是小标题，不是方名
                cur = None
                continue
            hm = header_re.match(s)
            if hm and not s.endswith("主之。") and (len(hm.group(3)) <= 40 or hm.group(1)):
                cur = {"name": hm.group(2), "ch": no, "after": paras[-1]["id"] if paras else None,
                       "lines": [], "fu": fu or bool(hm.group(1)), "note": hm.group(3).strip()}
                formulas.append(cur)
                continue
            if cur is not None and (not cur["lines"] or re.match(r"^(右|上)[一二三四五六七八九十]+味", s) or s.startswith("（")):
                if any_head_re.match(s):
                    missed.append(f"第{no}篇：{s[:30]}")
                cur["lines"].append(s)
                continue
            if any_head_re.match(s):
                missed.append(f"第{no}篇：{s[:30]}")
            k += 1
            s = re.sub(r":+;", "；", s)     # 行中残留的维基缩进标记，原处是分句
            paras.append({"id": f"{no}.{k}", "k": k, "text": s})
            cur = None
        chapters.append({"no": no, "name": name, "paras": paras})
    if missed:
        raise SystemExit(f"[金匮] 有 {len(missed)} 行像方名标题却没认作方剂块（方后注会漏取）：\n  " + "\n  ".join(missed))
    out_f = []
    for f in formulas:
        lines = f["lines"]
        out_f.append({"name": f["name"], "ch": f["ch"], "after": f["after"], "fu": f["fu"],
                      "herbs": lines[0] if lines else "", "prep": "\n".join(lines[1:])})
    return chapters, out_f


def crosscheck_jingui(chapters, report):
    """用简体《金匱要略方論》逐段比对，列出差异较大的段落，供人工复核。"""
    raw = clean_wiki(open(os.path.join(SRC, "jingui-fanglun.wiki"), encoding="utf-8").read())
    parts = re.split(r"^(===[^=\n]+===)\s*$", raw, flags=re.M)
    alt = {}
    for i in range(1, len(parts), 2):
        no = jingui_chapter_no(parts[i].strip("= ").strip())
        if no:
            alt[no] = [l.strip() for l in parts[i + 1].splitlines() if l.strip()]
    norm = lambda s: re.sub(r"[，。；：、？！“”「」（）()\s'·]", "", s)
    low = []
    for ch in chapters:
        cands = [norm(x) for x in alt.get(ch["no"], [])]
        for p in ch["paras"]:
            a = norm(p["text"])
            if not cands or len(a) < 6:
                continue
            r = max(difflib.SequenceMatcher(None, a, c).ratio() for c in cands)
            if r < 0.9:
                low.append((p["id"], round(r, 2), p["text"][:50]))
    report.append(f"[金匮] 与简体本比对：相似度低于 0.9 的段落 {len(low)} 处，清单见 tools/source/jingui-crosscheck.txt")
    with open(os.path.join(SRC, "jingui-crosscheck.txt"), "w", encoding="utf-8") as fh:
        fh.write("# 繁体本段落与简体本最相近段落的相似度低于 0.9 的清单（多为分段不同、附方或异文）\n")
        for row in low:
            fh.write("\t".join(map(str, row)) + "\n")


# ---------------------------------------------------------------- 金匮方后注
#
# 金匮方的组成以 data/formulas.js 为准，这里只给缺煎服法的金匮方补上方后注：
# 先取《金匱要略》（条文底本），这一本没有的再取《金匱要略方論》（简体本，识别错字较多）。
# 写了“上/右 X 味”的，X 必须与目录的药味数相符才收；不写味数的（如“上锉麻豆大”）照收。
# 方后注挂在方剂块前面那段条文上；附方前面的条文讲的是别的方，就不挂条文，只注所在的篇（fu）。

# 方论本方名里的识别错字，只用来对照方名和条文
FL_NAME_FIX = [("扶零", "茯苓"), ("梔", "栀"), ("防已", "防己"), ("已椒", "己椒"), ("土瓜极", "土瓜根")]
# 原书方剂块的方名写法与目录不同的（只用来查找方剂块）
JG_SRC_NAMES = {"赤小豆当归散": ["赤豆当归散"], "乌头赤石脂丸": ["赤石脂丸"]}
# 药味数与目录写法不同、核对无误的方
WEI_EXCEPTIONS = {"乌头桂枝汤": "乌头一味煎好，另以桂枝汤五合解之，目录把桂枝汤也列作一项"}
ED_NAME = {"jg": "《金匱要略》", "fl": "《金匱要略方論》"}
# 方后注里核对后改正的错字（简体），注明针对哪一本。原字串找不到、或这首方改取了另一本，都直接报错，
# 便于发现底本或取用的版本已经改变。
ERRATA_JG_PREP = [
    ("大黄牡丹汤", "jg", "如先脓", "如无脓", "“无脓”误作“先脓”，据《金匮要略方论》改"),
    ("枳术汤", "jg", "即当。", "即当散也。", "句末脱“散也”，据《金匮要略方论》补"),
    ("下瘀血汤", "fl", "四九", "四丸", "“丸”误作“九”"),
    ("附子粳米汤", "fl", "三日服", "日三服", "“日三服”误倒为“三日服”，据通行本乙正"),
    ("橘枳姜汤", "fl", "■■", "愊愊", "方论本缺二字，据通行本补“愊愊”"),
    ("大黄附子汤", "fl", "分温三服 若", "分温三服；若", "补标点"),
]
WEI_RE = r"(上|右)([一二三四五六七八九十]+)味"


def base_name(n):
    return re.sub(r"方$", "", re.sub(r"[（(][^）)]*[）)]$", "", n.strip()))


def fix_fl(s):
    for a, b in FL_NAME_FIX:
        s = s.replace(a, b)
    return s


def load_catalog():
    """读 data/formulas.js：每首方一行 JSON 数组 [方名, 出处, 类别, 组成, 附注]。"""
    out = []
    for line in open(os.path.join(OUT, "formulas.js"), encoding="utf-8"):
        s = line.strip()
        if s.startswith('["'):
            out.append(json.loads(s.rstrip(",")))
    return out


def parse_fanglun_formulas(report):
    """《金匱要略方論》的方剂块：'''某某方''' 之后一行组成、一行“右X味……”（也有写在同一行的）。"""
    lines = open(os.path.join(SRC, "jingui-fanglun.wiki"), encoding="utf-8").read().splitlines()
    blocks, n_wei = [], 0
    for i, raw in enumerate(lines):
        m = re.match(r"^'''(.+?)'''", raw.strip())
        if not m:
            continue
        body, j = [], i + 1
        while j < len(lines) and len(body) < 2:
            t = lines[j].strip()
            j += 1
            if not t:
                continue
            if t.startswith("'''") or t.startswith("=="):
                break
            t, k = re.subn(r"(上|右)([一二三四五六七八九十]+)昧", r"\1\2味", clean_wiki(t))   # “味”误作“昧”
            n_wei += k
            body.append(t)
        herbs, prep = (body + ["", ""])[:2]
        mm = re.search(WEI_RE, herbs)
        if mm:                                    # 组成和方后注写在同一行
            herbs, prep = herbs[:mm.start()].strip(), herbs[mm.start():].strip()
        elif not re.match(r"^(上|右)", prep):
            prep = ""
        prev = [fix_fl(clean_wiki(t.strip())) for t in lines[max(0, i - 15):i] if t.strip()][::-1]
        blocks.append({"name": fix_fl(m.group(1)), "herbs": herbs, "prep": prep, "prev": prev})
    if n_wei:
        report.append(f"[勘误] 金匮方论本：方后注里“X昧”改“X味”{n_wei} 处")
    return blocks


def jingui_preps(jformulas, jchapters, report):
    paras = [p for ch in jchapters for p in ch["paras"]]
    norm = lambda s: re.sub(r"[，。；：、？！“”「」（）()\s'·]", "", s)

    def para_of(prev, names):
        """方论本里方剂块之前、提到这首方的那一条，对应到条文底本的段落号。"""
        art = next((t for t in prev if any(n in t for n in names) and not re.match(r"^(上|右)", t)), None)
        if not art:
            return None
        a, best, r0 = norm(art), None, 0.0
        for p in paras:
            sm = difflib.SequenceMatcher(None, a, norm(p["text"]))
            if sm.real_quick_ratio() > r0 and sm.quick_ratio() > r0:
                r = sm.ratio()
                if r > r0:
                    best, r0 = p["id"], r
        return best if r0 >= 0.6 else None

    primary, fl = {}, {}
    for f in jformulas:
        primary.setdefault(base_name(f["name"]), []).append(f)
    for b in parse_fanglun_formulas(report):
        fl.setdefault(base_name(b["name"]), []).append(b)

    ptext = {p["id"]: p["text"] for p in paras}
    out, missing, fallback = [], [], []
    for r in load_catalog():
        extra = r[4] if len(r) > 4 else {}
        if r[1] != "j" or extra.get("p"):
            continue
        name, n_herb = r[0], len(r[3].split())
        names = [base_name(x) for x in [name] + extra.get("a", []) + JG_SRC_NAMES.get(name, [])]

        def ok(prep):
            if not prep or not re.match(r"^(上|右)", prep):
                return False
            m = re.match(WEI_RE, prep)
            return m is None or cn_small(m.group(2)) == n_herb or name in WEI_EXCEPTIONS

        got = None
        f = next((f for n in names for f in primary.get(n, []) if ok(f["prep"])), None)
        if f:
            got = {"name": name, "after": f["after"], "herbs": f["herbs"], "prep": f["prep"], "ed": "jg"}
            if base_name(f["name"]) != base_name(name):
                got["as"] = base_name(f["name"])          # 原书方名的写法
            # 附方的方剂块前面那段条文讲的是别的方：不挂在那一段上，改注所在的篇
            if not any(n in ptext.get(f["after"], "") for n in names + [base_name(f["name"])]):
                got["after"], got["fu"] = None, f["ch"]
        else:
            if any(primary.get(n) for n in names):
                fallback.append(name)
            b = next((b for n in names for b in fl.get(n, []) if ok(b["prep"])), None)
            if b:
                got = {"name": name, "after": para_of(b["prev"], names + [base_name(b["name"])]),
                       "herbs": b["herbs"], "prep": b["prep"], "ed": "fl"}
                if base_name(b["name"]) != base_name(name):
                    got["as"] = base_name(b["name"])
        if got:
            out.append(got)
        else:
            missing.append(name)

    # 方论本是简体本，个别字仍是繁体，与条文底本一样统一转换一次
    fl_items = [o for o in out if o["ed"] == "fl"]
    conv = json.loads(t2s(json.dumps([[o["herbs"], o["prep"], o.get("as", "")] for o in fl_items], ensure_ascii=False)))
    for o, (herbs, prep, as_) in zip(fl_items, conv):
        o["herbs"], o["prep"] = herbs, prep
        if as_:
            o["as"] = as_
    for name, ed, old, new, why in ERRATA_JG_PREP:
        o = next((x for x in out if x["name"] == name), None)
        if o is None or o["ed"] != ed or old not in o["prep"]:
            now = ED_NAME[o["ed"]] if o else "（没有方后注）"
            raise SystemExit(f"勘误没有生效：{name} 方后注（{why}）。这条勘误针对{ED_NAME[ed]}，现在取的是{now}；"
                             "底本或取用的版本可能已经改变，请复核")
        o["prep"] = o["prep"].replace(old, new)
        report.append(f"[勘误] {name} 方后注：{why}")
    a = sum(o["ed"] == "jg" for o in out)
    report.append(f"[金匮] 方后注 {len(out)} 首（取自《金匮要略》{a} 首、《金匮要略方论》{len(out) - a} 首）；"
                  f"两本都没有的 {len(missing)} 首：{'、'.join(missing)}")
    if fallback:
        report.append(f"[金匮] 《金匮要略》有方剂块、但方后注不可用（没写“上/右 X 味”或味数不符），改取方论本的 "
                      f"{len(fallback)} 首：{'、'.join(fallback)}")
    fu = [f"{o['name']}（第{o['fu']}篇）" for o in out if o.get("fu")]
    if fu:
        report.append(f"[金匮] 方后注取自附方、不挂条文的 {len(fu)} 首：{'、'.join(fu)}")
    nolink = [o["name"] for o in out if not o["after"] and not o.get("fu")]
    if nolink:
        report.append(f"[金匮] 方后注找不到所属条文的 {len(nolink)} 首：{'、'.join(nolink)}")
    return out


# ---------------------------------------------------------------- 输出

def write_js(path, var, obj, header):
    js = (f"// {header}\n// 本文件由 tools/build_text.py 自动生成，请勿手工修改。\n"
          f"window.{var} = " + json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + ";\n")
    js = js.replace('},{"n"', '},\n{"n"').replace('},{"id"', '},\n{"id"').replace('},{"name"', '},\n{"name"')
    if CHECK_ONLY:
        return
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write(js)


def nongb(text):
    bad = {}
    for c in text:
        if "一" <= c <= "鿿" or "㐀" <= c <= "䶿":
            try:
                c.encode("gb2312")
            except UnicodeEncodeError:
                bad[c] = bad.get(c, 0) + 1
    return sorted(bad.items(), key=lambda x: -x[1])


# 底本的方剂部分没有校订过。下面是核对后发现的明显错误，生成时修正（简体）。
# 找不到要改的原字串会直接报错，便于发现底本已经改动。
ERRATA_SHL = [
    ("小柴胡汤", "herbs", "黄芩三两了", "黄芩三两", "衍“了”字"),
    ("吴茱萸汤", "herbs", re.compile(r"(大枣十二枚（擘）).+$"), r"\1", "组成后混入与原文无关的文字"),
    ("干姜附子汤", "prep", "去滓，顿服。上二味，以水三升，煮取一升，去滓，", "去滓，顿服。", "煎服法重复"),
    ("桂技甘草汤", "name", "桂技", "桂枝", "方名“桂枝”误作“桂技”"),
    ("白头翁汤", "herbs", "两柏三两，黄连", "黄柏三两　黄连", "“黄柏”误作“两檗”"),
]


def apply_errata(formulas, errata, report):
    for name, field, old, new, why in errata:
        hit = 0
        for f in formulas:
            if f["name"] != name:
                continue
            before = f[field]
            f[field] = old.sub(new, before) if hasattr(old, "sub") else before.replace(old, new)
            hit += f[field] != before
        if not hit:
            raise SystemExit(f"勘误没有生效：{name} {field}（{why}），底本可能已经修改，请复核")
        report.append(f"[勘误] {name}：{why}")


def main():
    report = []
    chapters, articles, formulas = parse_shanghan(report)
    # 统一转简体（整体转换一次）
    blob = json.dumps({"articles": articles, "formulas": formulas}, ensure_ascii=False)
    conv = json.loads(t2s(blob))
    articles, formulas = conv["articles"], conv["formulas"]
    apply_errata(formulas, ERRATA_SHL, report)
    src = SOURCES["shanghan-songben.wiki"]
    write_js(os.path.join(OUT, "text-shanghan.js"), "TEXT_SHL", {
        "book": "伤寒论", "edition": "宋本（明赵开美刻本）",
        "source": {"site": "维基文库", "title": src["title"], "revid": src["revid"], "url": src["url"], "license": src["license"]},
        "chapters": chapters, "articles": articles, "formulas": formulas,
    }, "《伤寒论》宋本 398 条及方剂原文。底本：维基文库《傷寒論（宋本）》，CC BY-SA 4.0。")
    report.append(f"[伤寒] 条文 {len(articles)} 条，方剂原文 {len(formulas)} 首")
    report.append("[伤寒] 转换后仍不在 GB2312 内的字：" + " ".join(f"{c}×{n}" for c, n in nongb(json.dumps(conv, ensure_ascii=False))[:40]))

    jchapters, jformulas = parse_jingui(report)
    conv = json.loads(t2s(json.dumps({"c": jchapters, "f": jformulas}, ensure_ascii=False)))
    jchapters, jformulas = conv["c"], conv["f"]
    crosscheck_jingui(jchapters, report)
    for ch in jchapters:
        for p in ch["paras"]:
            p.pop("xcheck", None)
    jfang = jingui_preps(jformulas, jchapters, report)
    src, src2 = SOURCES["jingui.wiki"], SOURCES["jingui-fanglun.wiki"]
    write_js(os.path.join(OUT, "text-jingui.js"), "TEXT_JG", {
        "book": "金匮要略", "edition": "《金匮要略》",
        "source": {"site": "维基文库", "title": src["title"], "revid": src["revid"], "url": src["url"], "license": src["license"]},
        "fanglun": {"site": "维基文库", "title": src2["title"], "revid": src2["revid"], "url": src2["url"], "license": src2["license"]},
        "chapters": jchapters,
        "formulas": jfang,
    }, "《金匮要略》第一至二十二篇条文，以及金匮方的方后注。底本：维基文库《金匱要略》，CC BY-SA 4.0。\n"
       "// 方后注（formulas）先取《金匱要略》，缺的据《金匱要略方論》补（ed: jg / fl）；方剂组成见 data/formulas.js。\n"
       "// after 是方后注所附的条文；取自附方的不挂条文（after: null），fu 是附方所在的篇；as 是原书方名的写法。\n"
       "// herbs 是同一本里这首方的组成行，用来核对剂量：与 formulas.js 不同处要在那边的附注里说明（tools/doses.js）。")
    n = sum(len(c["paras"]) for c in jchapters)
    report.append(f"[金匮] {len(jchapters)} 篇，条文 {n} 段（方剂行 {len(jformulas)} 处已从条文中剔除）")
    report.append("[金匮] 不在 GB2312 内的字：" + " ".join(f"{c}×{k}" for c, k in nongb(json.dumps(jchapters, ensure_ascii=False))[:40]))
    print("\n".join(report))


if __name__ == "__main__":
    main()
