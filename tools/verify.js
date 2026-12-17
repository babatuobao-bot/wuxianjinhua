#!/usr/bin/env node
// 核对 data/ 下的数据：
//   1. 方证引用的症状、方剂、条文、鉴别对象都存在；
//   2. 每条带出处的症状，引用的条文（或方后注）里确实写着该症状的关键词；
//   3. 伤寒论方的药味数与原文“上 X 味”一致（已知的例外逐条列出原因）；
//   4. 药物提示（HERB_NOTES）都能对上至少一味药（组成里的，或方后注加用的）；
//   5. 方后注所据那一本的组成剂量与目录不同的，附注里写明了那一本的读法（tools/doses.js）。
// 用法：node tools/verify.js        有错误时退出码为 1
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { undisclosed } = require('./doses.js');

const ROOT = path.join(__dirname, '..');
const win = {};
for (const f of ['features.js', 'formulas.js', 'patterns.js', 'text-shanghan.js', 'text-jingui.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'), { window: win }, { filename: f });
}
const { FEATURE_GROUPS, OPPOSITES, LIUJING, FORMULAS, HERB_NOTES, PATTERNS, TEXT_SHL, TEXT_JG } = win;

const errors = [];
const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);

// ── 症状 ──
const FEAT = new Map();
for (const g of FEATURE_GROUPS) {
  for (const [id, term, plain, kw, opt = {}] of g.items) {
    if (FEAT.has(id)) err(`症状 id 重复：${id}`);
    FEAT.set(id, { id, term, plain, kw, group: g.id, type: g.type, ...opt });
  }
}
for (const f of FEAT.values()) {
  if (f.parent && !FEAT.has(f.parent)) err(`症状 ${f.id} 的上位症状 ${f.parent} 不存在`);
  if (!f.normal && (!f.kw || !f.kw.length)) err(`症状 ${f.id} 没有关键词`);
}
// 症状的上下位关系与互斥（与 assets/js/engine.js 的判定一致）
const anc = (id) => { const out = []; for (let p = FEAT.get(id).parent; p; p = FEAT.get(p).parent) out.push(p); return out; };
const line = (id) => new Set([id, ...anc(id), ...[...FEAT.keys()].filter((x) => anc(x).includes(id))]);
const OPP = new Set(OPPOSITES.flatMap(([a, b]) => [a + '|' + b, b + '|' + a]));
function conflict(a, b) {
  if (!FEAT.has(a) || !FEAT.has(b)) return false;
  const A = FEAT.get(a), B = FEAT.get(b);
  if (A.group === B.group && A.type === 'single' && !line(a).has(b)) return true;
  return OPP.has(a + '|' + b);
}
for (const [a, b] of OPPOSITES) {
  if (!FEAT.has(a) || !FEAT.has(b)) err(`互斥项 ${a}/${b} 不存在`);
  else if (FEAT.get(a).group !== FEAT.get(b).group) err(`互斥项 ${a}/${b} 不在同一组`);
}
for (const l of LIUJING) for (const id of Object.keys(l.f)) if (!FEAT.has(id)) err(`六经 ${l.name} 用到不存在的症状 ${id}`);

// ── 原文 ──
const ART = new Map(TEXT_SHL.articles.map((a) => [a.n, a.text]));
const PARA = new Map();
for (const c of TEXT_JG.chapters) for (const p of c.paras) PARA.set(p.id, p.text);
// 方后注：伤寒论方取原文方后注（含“附加减法”等同名条目），金匮方取 text-jingui.js 整理的方后注，
// 以及 formulas.js 的煎服要点
const PREP = new Map();
for (const f of TEXT_SHL.formulas) {
  const base = f.name.replace(/方?（[^）]*）$/, '');
  PREP.set(base, (PREP.get(base) || '') + '\n' + f.prep);
}
for (const f of TEXT_JG.formulas || []) PREP.set(f.name, (PREP.get(f.name) || '') + '\n' + f.prep);
for (const r of FORMULAS) if (r[4] && r[4].p) PREP.set(r[0], (PREP.get(r[0]) || '') + '\n' + r[4].p);

// ── 方剂 ──
const FNAME = new Map();   // 方名或别名 → 正名
for (const r of FORMULAS) {
  const [name, src, cat, herbs, opt = {}] = r;
  if (FNAME.has(name)) err(`方名重复：${name}`);
  FNAME.set(name, name);
  for (const a of opt.a || []) {
    if (FNAME.has(a) && FNAME.get(a) !== name) err(`别名 ${a} 同时属于 ${FNAME.get(a)} 和 ${name}`);
    FNAME.set(a, name);
  }
  if (!['s', 'j', 'sj'].includes(src)) err(`${name}：出处应为 s/j/sj`);
  if (!herbs || !herbs.trim()) err(`${name}：没有组成`);
}

// 伤寒论方药味数核对
const CN = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const cnNum = (s) => {
  if (s === '十') return 10;
  if (s.startsWith('十')) return 10 + CN[s[1]];
  if (s.includes('十')) { const [a, b] = s.split('十'); return CN[a] * 10 + (b ? CN[b] : 0); }
  return CN[s];
};
const HERB_COUNT_EXCEPTIONS = {
  桂枝加葛根汤: '宋本误衍麻黄，按林亿校语删去，故比“上七味”少一味',
  烧裈散: '只一味，原文写法特殊',
  蜜煎导: '只一味食蜜',
  乌头桂枝汤: '乌头与桂枝汤合用',
};
let checkedCount = 0;
for (const r of FORMULAS) {
  const [name, src, , herbs] = r;
  if (src === 'j' || HERB_COUNT_EXCEPTIONS[name]) continue;
  const names = [name, ...((r[4] && r[4].a) || [])];
  const t = TEXT_SHL.formulas.find((f) => names.includes(f.name) || names.includes(f.name.replace(/方?（[^）]*）$/, '')));
  if (!t) { warn(`伤寒论方 ${name} 在原文方剂里找不到（可能是改了名）`); continue; }
  const m = (t.prep || '').match(/^上([一二三四五六七八九十]+)味/);
  if (!m) continue;
  const n = herbs.trim().split(/\s+/).length;
  checkedCount++;
  if (n !== cnNum(m[1])) err(`${name}：组成 ${n} 味，原文“上${m[1]}味”`);
}

// 金匮方的方后注：只给只见于金匮、又没有手写煎服要点的方；写了“上/右 X 味”的必须与组成相符
const jgPrep = { jg: 0, fl: 0 };
const JG_PREP = new Set();
for (const f of TEXT_JG.formulas || []) {
  const r = FORMULAS.find((x) => x[0] === f.name);
  if (!r) { err(`金匮方后注 ${f.name} 不在 formulas.js 里`); continue; }
  if (r[1] !== 'j') err(`金匮方后注 ${f.name} 不是只见于金匮的方（出处 ${r[1]}），应取伤寒论方后注`);
  if (r[4] && r[4].p) err(`金匮方后注 ${f.name} 与 formulas.js 的煎服要点重复`);
  if (JG_PREP.has(f.name)) err(`金匮方后注 ${f.name} 重复`);
  JG_PREP.add(f.name);
  if (!['jg', 'fl'].includes(f.ed)) err(`金匮方后注 ${f.name} 的底本标记应为 jg 或 fl`);
  else jgPrep[f.ed]++;
  // 所附条文必须存在，并且确实提到这首方（方名、别名，或原书的写法 as）；附方不挂条文，要注明所在的篇
  const said = [f.name, ...((r[4] && r[4].a) || []), ...(f.as ? [f.as] : [])];
  if (f.after === null) {
    if (!TEXT_JG.chapters.some((c) => c.no === f.fu)) err(`金匮方后注 ${f.name} 没挂条文，也没注明所在的篇（fu）`);
  } else if (!PARA.has(f.after)) err(`金匮方后注 ${f.name} 所附条文 ${f.after} 不存在`);
  else if (!said.some((n) => PARA.get(f.after).includes(n))) err(`金匮方后注 ${f.name} 所附条文 ${f.after} 没有提到这首方`);
  const m = (f.prep || '').match(/^[上右]([一二三四五六七八九十]+)味/);
  if (!f.prep) err(`金匮方后注 ${f.name} 为空`);
  else if (m && !HERB_COUNT_EXCEPTIONS[f.name] && cnNum(m[1]) !== r[3].trim().split(/\s+/).length) {
    err(`${f.name}：组成 ${r[3].trim().split(/\s+/).length} 味，方后注“${f.prep.slice(0, 4)}”`);
  }
  if (/[■□�～]/.test(f.prep)) err(`金匮方后注 ${f.name} 里有缺字或乱码：${f.prep}`);
}
const jgNoPrep = FORMULAS.filter((r) => r[1] === 'j' && !(r[4] && r[4].p) && !JG_PREP.has(r[0]));
for (const r of jgNoPrep) if (!(r[4] && r[4].n && r[4].n.includes('煎服法同'))) warn(`金匮方 ${r[0]} 没有方后注，附注里也没有说明煎服法`);

// 剂量：方后注和组成摆在一起，方后注所据那一本剂量不同的，附注里要写明（如越婢加术汤第五篇附方作“生姜二两”）
const dose = undisclosed(FORMULAS, TEXT_SHL, TEXT_JG);
for (const p of dose.problems) {
  err(`${p.name}：组成“${p.herb}${p.cat || '（无剂量）'}”，方后注所据${p.ed}作“${p.herb}${p.src || '（未载剂量）'}”，附注里没有说明`);
}

// 药物提示：对得上组成，或方后注里加用的药（如小青龙汤“加荛花”）
const allHerbs = FORMULAS.map((r) => r[3]).join(' ');
const allPrep = [...PREP.values()].join('\n');
for (const k of Object.keys(HERB_NOTES)) if (!allHerbs.includes(k) && !allPrep.includes(k)) warn(`药物提示“${k}”没有对应的方剂组成或方后注`);

// ── 方证 ──
const PAT = new Map();
for (const p of PATTERNS) {
  if (PAT.has(p.id)) err(`方证 id 重复：${p.id}`);
  PAT.set(p.id, p);
}
const stats = { pattern: PATTERNS.length, s: 0, j: 0, cite: 0, infer: 0, prep: 0 };
const used = new Set();

function citeText(c) {
  if (typeof c === 'number') return ART.get(c);
  if (typeof c === 'string' && c.startsWith('f:')) return PREP.get(c.slice(2));
  if (typeof c === 'string') return PARA.get(c);
  return undefined;
}
function checkCite(where, feats, c) {
  if (c === 0) { stats.infer++; return; }
  const text = citeText(c);
  if (text === undefined) { err(`${where}：出处 ${JSON.stringify(c)} 不存在`); return; }
  if (typeof c === 'string' && c.startsWith('f:')) stats.prep++; else stats.cite++;
  if (!feats) return;
  const kws = feats.flatMap((f) => (FEAT.get(f) || {}).kw || []);
  if (!kws.some((k) => text.includes(k))) {
    err(`${where}：出处 ${c} 的原文里没有“${feats.map((f) => FEAT.get(f) ? FEAT.get(f).term : f).join('/')}”的关键词（${kws.join('、')}）\n      原文：${text.slice(0, 80)}`);
  }
}
function checkFeat(where, f) {
  const fs_ = Array.isArray(f) ? f : [f];
  for (const x of fs_) {
    if (!FEAT.has(x)) err(`${where}：症状 ${x} 不存在`);
    used.add(x);
  }
  return fs_;
}
const refExists = (t) => PAT.has(t) || FNAME.has(t);

for (const p of PATTERNS) {
  const at = `[${p.id}]`;
  for (const k of ['id', 'name', 'fang', 'book', 'group', 'label', 'bj', 'zf']) if (!p[k]) err(`${at} 缺少 ${k}`);
  if (!['s', 'j'].includes(p.book)) err(`${at} book 应为 s 或 j`);
  stats[p.book]++;
  if (!FNAME.has(p.fang)) err(`${at} 方剂“${p.fang}”不在 formulas.js 里`);
  if (!!p.zhu === !!p.zhus) err(`${at} zhu 与 zhus 必须有且只有一个`);
  const sets = p.zhus ? p.zhus : [{ l: '', z: p.zhu || [] }];
  for (const s of sets) {
    if (!s.z || !s.z.length) err(`${at} 主症为空`);
    for (const [f, w, c] of s.z || []) {
      const fs_ = checkFeat(`${at} 主症`, f);
      if (![1, 2, 3].includes(w)) err(`${at} 主症 ${f} 的权重应为 1～3`);
      checkCite(`${at} 主症 ${f}`, fs_, c);
    }
  }
  for (const [f, w, c] of p.jian || []) {
    const fs_ = checkFeat(`${at} 兼症`, f);
    if (![1, 2, 3].includes(w)) err(`${at} 兼症 ${f} 的权重应为 1～3`);
    checkCite(`${at} 兼症 ${f}`, fs_, c);
  }
  for (const [f, why, c] of p.ex || []) {
    const fs_ = checkFeat(`${at} 排除`, f);
    if (!why) err(`${at} 排除 ${f} 缺少理由`);
    if (c === 0) err(`${at} 排除 ${f} 必须有原文出处`);
    else checkCite(`${at} 排除 ${f}`, fs_, c);
  }
  for (const t of p.tiao || []) if (citeText(t) === undefined) err(`${at} 相关条文 ${t} 不存在`);
  for (const [t, txt] of p.bian || []) {
    if (!refExists(t)) err(`${at} 鉴别对象 ${t} 不存在`);
    if (!txt) err(`${at} 鉴别 ${t} 缺少说明`);
  }
  for (const [f, c, txt, to] of p.jj || []) {
    const fs_ = f === null ? null : checkFeat(`${at} 加减`, f);
    checkCite(`${at} 加减 ${f}`, fs_, c);
    if (!txt) err(`${at} 加减缺少说明`);
    if (to !== undefined && !refExists(to)) err(`${at} 加减转用的 ${to} 不存在`);
  }
  // 一致性：同一种表现里的主症不能互相矛盾；兼症不该与主症互斥；排除症状不能是主症本身。
  // 两项之间也不能是同一症状或上下位关系：选了下位症状就具备其上位症状，一个症状会同时满足两项，
  // 让“至少两项主症具备”的门槛形同虚设。要接受更具体的写法，请写进同一项的“其一即可”。
  const rel = (xs, ys) => xs.some((a) => ys.some((b) => line(a).has(b)));
  const arr = (f) => (Array.isArray(f) ? f : [f]);
  for (const s of sets) {
    const zs = (s.z || []).map(([f]) => arr(f));
    for (let i = 0; i < zs.length; i++) {
      for (let j = i + 1; j < zs.length; j++) {
        if (zs[i].every((a) => zs[j].every((b) => conflict(a, b)))) err(`${at} 主症 ${zs[i]} 与 ${zs[j]} 互相矛盾`);
        if (rel(zs[i], zs[j])) err(`${at} 主症 ${zs[i]} 与 ${zs[j]} 相同或有上下位关系（选一个症状就算具备两项）`);
      }
      for (const [f] of p.jian || []) {
        const fs_ = arr(f);
        if (fs_.every((a) => zs[i].every((b) => conflict(a, b)))) warn(`${at} 兼症 ${fs_} 与主症 ${zs[i]} 互斥（选了兼症，主症就算矛盾）`);
        if (rel(fs_, zs[i])) err(`${at} 兼症 ${fs_} 与主症 ${zs[i]} 相同或有上下位关系（选一个症状就同时算主症和兼症）`);
      }
      for (const [f] of p.ex || []) if (zs[i].some((b) => line(b).has(f))) err(`${at} 排除症状 ${f} 与主症 ${zs[i]} 相同或有上下位关系`);
    }
  }
  const js = (p.jian || []).map(([f]) => arr(f));
  for (let i = 0; i < js.length; i++) {
    for (let j = i + 1; j < js.length; j++) if (rel(js[i], js[j])) err(`${at} 兼症 ${js[i]} 与 ${js[j]} 相同或有上下位关系`);
  }
  if (p.dan) {
    const zf = new Set(sets.flatMap((s) => s.z.flatMap(([f]) => (Array.isArray(f) ? f : [f]))));
    for (const f of p.dan) if (!zf.has(f)) err(`${at} dan 里的 ${f} 不是主症`);
  }
  // 粗查：相关条文和出处里至少有一条提到本方（方名或别名）
  const names = [p.fang, ...FORMULAS.filter((r) => r[0] === p.fang).flatMap((r) => (r[4] && r[4].a) || [])];
  const refs = [...(p.tiao || []), ...sets.flatMap((s) => s.z.map((z) => z[2]))].filter((c) => c !== 0);
  const shortNames = names.map((n) => n.replace(/[汤丸散]$/, ''));
  if (!refs.some((c) => { const t = citeText(c) || ''; return shortNames.some((n) => t.includes(n)); })) {
    warn(`${at} 相关条文里没有一条提到“${p.fang}”`);
  }
}

for (const f of FEAT.values()) if (!used.has(f.id) && !f.normal && !Object.values(LIUJING).some((l) => l.f[f.id])) warn(`症状 ${f.id}（${f.term}）没有被任何方证用到`);

// ── 报告 ──
console.log(`方剂 ${FORMULAS.length} 首（伤寒论方药味数核对 ${checkedCount} 首）；方证 ${stats.pattern} 个（伤寒 ${stats.s}、金匮 ${stats.j}）`);
console.log(`金匮方后注 ${JG_PREP.size} 首（取自《金匮要略》${jgPrep.jg}、《金匮要略方论》${jgPrep.fl}，其中附方 ${(TEXT_JG.formulas || []).filter((f) => f.fu).length}）；`
  + `另有 ${jgNoPrep.length} 首在附注里说明煎服法同某方`);
console.log(`剂量核对：${dose.compared} 首方与方后注所据那一本逐味比对，剂量不同 ${dose.diffs} 处，`
  + (dose.problems.length ? `其中 ${dose.problems.length} 处附注没有说明；` : '附注都已说明；')
  + `${dose.unmatched.length} 首有药名写法对不上（如原文“黄岑”），那几味没有比对`);
console.log(`症状出处：原文 ${stats.cite} 处，方后注 ${stats.prep} 处，推断 ${stats.infer} 处`);
for (const w of warns) console.log('提示：' + w);
for (const e of errors) console.log('错误：' + e);
if (errors.length) { console.log(`共 ${errors.length} 个错误`); process.exit(1); }
console.log('全部通过');
