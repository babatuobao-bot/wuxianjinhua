// 核对剂量：目录（data/formulas.js）里的组成，与方后注所据那一本的组成行（text-*.js 的 herbs）。
// 两边剂量不同的，目录的附注（n）里要写明那一本的读法，否则方后注和组成摆在一起，读者看不出出入。
// tools/verify.js 和 tests/data.test.js 都用这里的 undisclosed()。
'use strict';

const UNIT = '(?:方寸匕|钱匕|两|斤|升|合|枚|个|分|铢|茎|把|具|片|尺|寸|斗|钱|握|丸|粒|头|只|条|株)';
// “百合”是药名，不是“一百合”；“半夏”也不是“半”加单位
const AMOUNT = `(?:大者|小者)?(?:(?:[一二三四五六七八九十千廿]|百(?!合))+${UNIT}|半${UNIT})+(?:半(?!夏))?|如[^\\s]{1,4}?大|等分`;
const ITEM = new RegExp(`^(.+?)(各)?(${AMOUNT})`);
const BARE = new RegExp(`^(各)?(${AMOUNT})`);
const IN_PAREN = new RegExp(`（(${AMOUNT})）`, 'g');   // 剂量写在括号里，如“猪胆汁（半合）”
// 不是药名的片段：异文（“一法二分”）、炮制（“炮”）
const SKIP = /^(?:一法|一云|一作|一本)|^(?:炮|炙|灸|洗|熬|擘|切|碎|炒|去[^\s]*)$/;
// 同一味药的不同写法，统一成目录的写法
const NAME_FIX = [
  [/芎(?:藭|䓖|穷|劳)/, '川芎'], [/^川川芎/, '川芎'], [/栝楼|括蒌|栝萎|瓜蒌/, '栝蒌'], [/黄耆/, '黄芪'],
  [/芒消/, '芒硝'], [/防已/, '防己'], [/蟅虫/, '䗪虫'], [/署预|薯预|署蓣|^山药$/, '薯蓣'], [/^牡丹$/, '牡丹皮'],
];
const fixName = (n) => NAME_FIX.reduce((s, [re, to]) => s.replace(re, to), n);
const fixAmount = (a) => a && a.replace(/个/g, '枚').replace(/株/g, '铢');   // 宋本“十八株”即“十八铢”

// 组成行 → Map(药名 → 剂量，没写剂量的为 null)。“各”字前面没写剂量的几味共用这一份。
function parseDoses(line) {
  const out = new Map();
  let pend = [];
  const segs = String(line || '').replace(IN_PAREN, '$1').replace(/（[^）]*）|\([^)]*\)/g, '')
    .split(/[\s　，、；。]+/).filter((t) => t && !SKIP.test(t));
  for (let seg of segs) {
    while (seg) {
      const bare = pend.length && seg.match(BARE);  // 药名与剂量之间隔开了，如“甘草　二两”
      if (bare) {
        const amt = fixAmount(bare[2]);
        for (const p of bare[1] ? pend : pend.slice(-1)) out.set(p, amt);
        pend = bare[1] ? [] : pend.slice(0, -1);
        seg = seg.slice(bare[0].length);
        continue;
      }
      const m = seg.match(ITEM);
      if (!m) { pend.push(fixName(seg)); break; }     // 只有药名，剂量在后面的“各”里或没写
      const name = fixName(m[1]), amt = fixAmount(m[3]);
      if (m[2]) { for (const p of pend) out.set(p, amt); pend = []; }
      out.set(name, amt);
      seg = seg.slice(m[0].length);
    }
  }
  for (const p of pend) if (!out.has(p)) out.set(p, null);
  return out;
}

// 两行组成比剂量。diff：两边都有、剂量不同的药；onlyA / onlyB：只在一边认出的药名（多半是写法不同）
function doseDiff(a, b) {
  const A = parseDoses(a), B = parseDoses(b);
  const diff = [], onlyA = [], onlyB = [];
  for (const [k, v] of A) {
    if (!B.has(k)) onlyA.push(k);
    else if (v !== B.get(k)) diff.push({ herb: k, cat: v, src: B.get(k) });
  }
  for (const k of B.keys()) if (!A.has(k)) onlyB.push(k);
  return { diff, onlyA, onlyB };
}

const ED = { shl: '宋本《伤寒论》', jg: '《金匮要略》', fl: '《金匮要略方论》' };

// 每首方的方后注所据那一本（伤寒方取宋本，只见于金匮的取 text-jingui.js 里标明的那一本），
// 与目录组成剂量不同、附注里又没写明那一本读法的，逐条列出。附注要提到药名和那一本的剂量；
// 那一本没写剂量的，附注要提到药名并说明“缺”或“未载”。
function undisclosed(FORMULAS, TEXT_SHL, TEXT_JG) {
  const problems = [], unmatched = [];
  let compared = 0, diffs = 0;
  const jg = new Map((TEXT_JG.formulas || []).map((f) => [f.name, f]));
  for (const r of FORMULAS) {
    const [name, src, , herbs, opt = {}] = r;
    const names = [name, ...(opt.a || [])];
    let t, ed;
    if (src.includes('s')) {
      t = TEXT_SHL.formulas.find((f) => names.includes(f.name) || names.includes(f.name.replace(/方?（[^）]*）$/, '')));
      ed = 'shl';
    } else if (jg.has(name)) {
      t = jg.get(name);
      ed = t.ed;
    }
    if (!t || !t.herbs) continue;
    const { diff, onlyA, onlyB } = doseDiff(herbs, t.herbs);
    compared++;
    diffs += diff.length;
    if (onlyA.length || onlyB.length) unmatched.push({ name, ed: ED[ed], onlyA, onlyB });
    const n = opt.n || '';
    for (const d of diff) {
      const ok = n.includes(d.herb) && (d.src ? n.includes(d.src) : /缺|未载/.test(n));
      if (!ok) problems.push({ name, ed: ED[ed], ...d });
    }
  }
  return { problems, unmatched, compared, diffs };
}

module.exports = { parseDoses, doseDiff, undisclosed };
