// 核对剂量：目录（data/formulas.js）里的组成，与方后注所据那一本的组成行（text-*.js 的 herbs）。
// 两边剂量不同的，目录的附注（n）里要就这一味写明那一本的读法，否则方后注和组成摆在一起，读者看不出出入；
// 只在一边出现的药，附注里也要提到。组成行里认不成药名的小注、煎法，逐条列在 KNOWN 里，不许悄悄跳过。
// tools/verify.js 和 tests/data.test.js 都用这里的 undisclosed()。
'use strict';

const NUM = '(?:[一二三四五六七八九十千廿]|百(?!合))';   // “百合”是药名，不是“一百合”
const UNIT = '(?:方寸匕|钱匕|两|斤|升|合|枚|个|分|铢|茎|把|具|片|尺|寸|斗|钱|握|丸|粒|头|只|条|株)';
const AMOUNT = `(?:大者|小者)?(?:${NUM}+${UNIT}|半${UNIT})+(?:半(?!夏))?|如[^\\s]{1,4}?大|等分`;   // “半夏”不是剂量
const ITEM = new RegExp(`^(.+?)(各)?(${AMOUNT})`);
const BARE = new RegExp(`^(各)?(${AMOUNT})`);
const IN_PAREN = new RegExp(`（(${AMOUNT})）`, 'g');   // 剂量写在括号里，如“猪胆汁（半合）”
// 不是药名的片段：异文（“一法二分”）、小注（“深师有生姜二两”）、炮制（“炮”、“桃仁去皮、尖”的“尖”）
const SKIP = /^(?:一法|一云|一作|一本|深师)|^(?:炮|炙|灸|洗|熬|擘|切|碎|炒|尖|去[^\s]*)$/;
// 药名后面连写的炮制，如“牡丹去心”“桃仁去皮”
const PREP_TAIL = /(?:去(?:皮尖|皮|心|节|毛|子|核|芦|汗|翅足|足翅)|炮|炙|灸|熬|洗|擘|切|碎|炒)+$/;
// 同一味药的不同写法，统一成目录的写法；底本的错字也在这里对上，好照样比剂量
const NAME_FIX = [
  [/芎(?:藭|䓖|穷|劳)/, '川芎'], [/^川川芎/, '川芎'], [/栝楼|括蒌|栝萎|瓜蒌/, '栝蒌'], [/黄耆/, '黄芪'],
  [/芒消/, '芒硝'], [/防已/, '防己'], [/蟅虫/, '䗪虫'], [/署预|薯预|署蓣|^山药$/, '薯蓣'], [/^牡丹$/, '牡丹皮'],
  [/^黄岑$/, '黄芩'], [/^株茯苓$/, '茯苓'],   // 宋本底本：柴胡桂枝干姜汤等误作“黄岑”，五苓散衍“株”字
];
const fixName = (n) => NAME_FIX.reduce((s, [re, to]) => s.replace(re, to), n.replace(PREP_TAIL, '') || n);
// 剂量的几种写法归一：“两半”即一两半，“个”即“枚”，宋本“十八株”即“十八铢”。组成行和附注都先过这一道再比
const normAmounts = (s) => String(s || '')
  .replace(/(^|[^一二三四五六七八九十])两半/g, '$1一两半')
  .replace(/([一二三四五六七八九十百千廿半])个/g, '$1枚')
  .replace(/([一二三四五六七八九十百千廿半])株/g, '$1铢');

// 组成行 → Map(药名 → 剂量，没写剂量的为 null)。“各”字前面没写剂量的几味共用这一份。
function parseDoses(line) {
  const out = new Map();
  let pend = [];
  const segs = normAmounts(String(line || '').replace(IN_PAREN, '$1').replace(/（[^）]*）|\([^)]*\)/g, ''))
    .split(/[\s　，、；。]+/).filter((t) => t && !SKIP.test(t));
  for (let seg of segs) {
    while (seg) {
      const bare = pend.length && seg.match(BARE);  // 药名与剂量之间隔开了，如“甘草　二两”
      if (bare) {
        const amt = bare[2];
        for (const p of bare[1] ? pend : pend.slice(-1)) out.set(p, amt);
        pend = bare[1] ? [] : pend.slice(0, -1);
        seg = seg.slice(bare[0].length);
        continue;
      }
      const m = seg.match(ITEM);
      if (!m) { pend.push(fixName(seg)); break; }     // 只有药名，剂量在后面的“各”里或没写
      const name = fixName(m[1]), amt = m[3];
      if (m[2]) { for (const p of pend) out.set(p, amt); pend = []; }
      out.set(name, amt);
      seg = seg.slice(m[0].length);
    }
  }
  for (const p of pend) if (!out.has(p)) out.set(p, null);
  return out;
}

// 连写的几味（肾气丸“桂枝附子各一两”、己椒苈黄丸“葶苈大黄各一两”）按另一边的药名拆开，共用同一剂量
function splitJoined(M, lex) {
  const words = [...lex].sort((x, y) => y.length - x.length);
  const cut = (s) => {
    if (!s) return [];
    for (const w of words) {
      if (!s.startsWith(w)) continue;
      const rest = cut(s.slice(w.length));
      if (rest) return [w, ...rest];
    }
    return null;
  };
  const out = new Map();
  for (const [k, v] of M) {
    const parts = lex.has(k) ? null : cut(k);
    for (const p of parts && parts.length > 1 ? parts : [k]) out.set(p, v);
  }
  return out;
}

// 两行组成比剂量。diff：两边都有、剂量不同的药；onlyA / onlyB：只在目录 / 只在那一本认出的药名
function doseDiff(a, b) {
  let A = parseDoses(a), B = parseDoses(b);
  B = splitJoined(B, new Set(A.keys()));
  A = splitJoined(A, new Set(B.keys()));
  const diff = [], onlyA = [], onlyB = [];
  for (const [k, v] of A) {
    if (!B.has(k)) onlyA.push(k);
    else if (v !== B.get(k)) diff.push({ herb: k, cat: v, src: B.get(k) });
  }
  for (const k of B.keys()) if (!A.has(k)) onlyB.push(k);
  return { diff, onlyA, onlyB };
}

// 附注里的方名整个遮掉：“桂枝麻黄各半汤”“即麻黄汤加白术”里的麻黄不算说到了这一味
const maskNames = (n, names) => names.reduce((s, x) => s.split(x).join('＊'.repeat(x.length)), n);

// 附注里每一味写明的剂量。剂量要紧跟在药名后面才算，中间只许有炮制括号、“剂量”、“作/为/用”和左引号（“‘「『）：
// “生姜二两”“大枣作“二十枚””“作“五味子半斤””；并列的几味后跟“各”字，“各”后紧跟的剂量算到每一味：
// “葶苈（熬）、大黄各一两”；没有“各”字的只算最后一味。“当归未载剂量”记为缺（null）。
// 句子里别处的数字都不算：服量（“每服一两”）、方名后的剂量（“麻黄汤每服二两”）、别的药的剂量。
// 附注先遮掉方名、剂量写法归一，再传进来。返回 Map(药名 → Set(剂量))
const SAID = new RegExp(`^(?:剂量)?[作为用]?[“‘「『]?(?:(${AMOUNT})|(未载|缺))`);
function claims(note, herbs) {
  const words = [...herbs].sort((x, y) => y.length - x.length);
  const herbAt = (s) => words.find((w) => s.startsWith(w));
  const out = new Map();
  for (let i = 0; i < note.length; i++) {
    const first = herbAt(note.slice(i));
    if (!first) continue;
    const list = [first];
    let rest = note.slice(i + first.length).replace(/^（[^）]*）/, '');
    for (let next; (next = herbAt(rest.replace(/^[、，和及与]/, ''))); ) {
      list.push(next);
      rest = rest.replace(/^[、，和及与]/, '').slice(next.length).replace(/^（[^）]*）/, '');
    }
    const each = rest.startsWith('各');
    const m = (each ? rest.slice(1) : rest).match(SAID);
    if (!m) continue;
    for (const h of each ? list : list.slice(-1)) {
      if (!out.has(h)) out.set(h, new Set());
      out.get(h).add(m[1] || null);
    }
  }
  return out;
}

// 组成行里认不成药名、也不必在附注里说的片段，逐首写明原因。哪天对上了（比如改了勘误），这里要删掉
const KNOWN = {
  烧裈散: [['取烧作灰'], '原文“取烧作灰”是用法，目录放在括号里'],
  乌头汤: [['㕮咀', '以蜜', '煎取', '即出乌头）'], '原文川乌下的小注缺了左括号，“㕮咀，以蜜二升……”被拆成几段'],
  乌头桂枝汤: [['桂枝汤'], '原文组成行只列乌头，桂枝汤五合写在方后注里（“以桂枝汤五合解之”）'],
};

const ED = { shl: '宋本《伤寒论》', jg: '《金匮要略》', fl: '《金匮要略方论》' };

// 每首方的方后注所据那一本（伤寒方取宋本，只见于金匮的取 text-jingui.js 里标明的那一本），
// 与目录组成不同、附注里又没写明的，逐条列出（problems，带 msg）：
//   剂量不同：附注里这一味后面紧跟着那一本的剂量（见 claims）；那一本没写剂量的，写“X未载剂量”或“X缺”；
//   只在一边有的药：附注要提到它，或者列在 KNOWN 里。
function undisclosed(FORMULAS, TEXT_SHL, TEXT_JG) {
  const problems = [];
  let compared = 0, diffs = 0, known = 0;
  const jg = new Map((TEXT_JG.formulas || []).map((f) => [f.name, f]));
  const FNAMES = [...new Set(FORMULAS.flatMap((r) => [r[0], ...((r[4] && r[4].a) || [])]))].sort((x, y) => y.length - x.length);
  const seen = new Set();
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
    const all = [...new Set([...parseDoses(herbs).keys(), ...diff.map((d) => d.herb), ...onlyA, ...onlyB])];
    const n = normAmounts(maskNames(opt.n || '', FNAMES.filter((x) => !all.includes(x))));
    const said = claims(n, all);
    for (const d of diff) {
      if (!(said.get(d.herb) || new Set()).has(d.src)) {
        problems.push({ name, ed: ED[ed], ...d, msg: `${name}：组成“${d.herb}${d.cat || '（无剂量）'}”，方后注所据${ED[ed]}作“${d.herb}${d.src || '（未载剂量）'}”，附注里没有就这一味写明` });
      }
    }
    const [skip = [], why] = KNOWN[name] || [];
    if (KNOWN[name]) seen.add(name);
    for (const h of [...onlyA, ...onlyB]) {
      if (skip.includes(h)) { known++; continue; }
      if (n.includes(h)) continue;
      const side = onlyA.includes(h) ? '只见于目录组成' : `只见于${ED[ed]}的组成行`;
      problems.push({ name, ed: ED[ed], herb: h, cat: null, src: null, msg: `${name}：“${h}”${side}，附注里没有说明` });
    }
    for (const h of skip) {
      if (!onlyA.includes(h) && !onlyB.includes(h)) {
        problems.push({ name, ed: ED[ed], herb: h, cat: null, src: null, msg: `${name}：KNOWN 里的“${h}”现在已经对上了（${why}），请从 tools/doses.js 删掉` });
      }
    }
  }
  for (const k of Object.keys(KNOWN)) {
    if (!seen.has(k)) problems.push({ name: k, herb: null, cat: null, src: null, msg: `${k}：KNOWN 里有，但这首方没有比对到，请从 tools/doses.js 删掉` });
  }
  return { problems, compared, diffs, known };
}

module.exports = { parseDoses, doseDiff, undisclosed };
