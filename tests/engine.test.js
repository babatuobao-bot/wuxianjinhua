// 辨证引擎测试：node --test tests/engine.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const win = {};
for (const f of ['features.js', 'formulas.js', 'patterns.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'), { window: win }, { filename: f });
}
const { createEngine } = require(path.join(ROOT, 'assets/js/engine.js'));
const E = createEngine(win);

const top = (sel, unknown) => E.score(sel, unknown || []);
const find = (res, id) => res.find((r) => r.id === id);
const rank = (res, id) => res.findIndex((r) => r.id === id);

// ── 典型方证 ──
const CLASSIC = [
  ['麻黄汤', 'mahuang', ['fare_wuhan', 'wuhan', 'shenteng', 'chuan', 'mai_fu', 'mai_jin']],
  ['麻黄汤（不诊脉）', 'mahuang', ['fare_wuhan', 'wuhan', 'shenteng', 'chuan']],
  ['桂枝汤', 'guizhi', ['fare_wuhan', 'zihan', 'toutong', 'mai_fu', 'mai_huan']],
  ['桂枝汤（不诊脉）', 'guizhi', ['fare_wuhan', 'zihan', 'toutong']],
  ['小柴胡汤', 'xiaochaihu', ['wanglai', 'xiongxie', 'buyushi', 'xinfan', 'ou']],
  ['大柴胡汤', 'dachaihu', ['wanglai', 'xinxiaji', 'ou', 'bubian']],
  ['大承气汤', 'dachengqi', ['chaore', 'bubian', 'fushitong', 'zhanyu', 'shouzuhan']],
  ['四逆汤', 'sini', ['wure_wuhan', 'qinggu', 'sini', 'mai_wei']],
  ['理中汤', 'lizhong', ['xiali', 'buke', 'ou', 'shitong', 'fuman']],
  ['五苓散', 'wuling', ['fare_wuhan', 'kouke', 'xb_buli', 'mai_fu']],
  ['真武汤', 'zhenwu', ['xinji', 'touxuan', 'shenrun', 'fahan_hou']],
  ['生姜泻心汤', 'shengjiang_xiexin', ['piying', 'aiqi', 'changming', 'xiali']],
  ['当归四逆汤', 'danggui_sini', ['jueyu', 'mai_xi']],
  ['湿家身烦疼', 'mahuang_jiazhu', ['fare_wuhan', 'wuhan', 'shenteng']],
  ['小青龙汤（伤寒表不解，干呕发热而咳）', 'xiaoqinglong', ['fare_wuhan', 'wuhan', 'kesou', 'ganou', 'mai_fu', 'mai_jin']],
];
for (const [name, id, sel] of CLASSIC) {
  test(`典型：${name} 排第一且契合`, () => {
    const r = top(sel);
    assert.equal(r[0].id, id, `第一是 ${r[0].p.name}`);
    assert.equal(r[0].level, 'qihe');
  });
}

test('典型：大热大汗大渴脉洪大，白虎加人参汤或白虎汤在前两名', () => {
  const r = top(['danre', 'dahan', 'dake', 'mai_hong']);
  const ids = r.slice(0, 2).map((x) => x.id);
  assert.ok(ids.includes('baihu_renshen') || ids.includes('baihu'), ids.join());
  assert.equal(r[0].set, '大烦渴不解', '应选中“大烦渴不解”这种表现，而非“中暍”');
});

// ── 否定与矛盾 ──
test('否定：无汗时桂枝汤不契合，并列出第 16 条的禁忌', () => {
  const r = top(['fare_wuhan', 'wuhan', 'toutong', 'mai_fu', 'mai_huan']);
  const g = find(r, 'guizhi');
  assert.ok(!g || g.level !== 'qihe');
  if (g) {
    assert.ok(g.ex.some((e) => e.f === 'wuhan' && e.cite === 16));
    assert.ok(g.items.some((it) => it.f === 'zihan' && it.st === 'contra' && it.by.includes('wuhan')));
  }
  assert.notEqual(r[0].id, 'guizhi');
});

test('否定：发热无汗时白虎汤列出第 170 条的禁忌', () => {
  const r = E.score(['danre', 'wuhan', 'kouke'], [], { all: true });
  const b = find(r, 'baihu');
  assert.ok(b.ex.some((e) => e.f === 'wuhan' && e.cite === 170));
  assert.equal(b.alive, false);
});

test('否定：脉沉与方证要求的脉浮相反', () => {
  const r = E.score(['fare_wuhan', 'wuhan', 'shenteng', 'chuan', 'mai_chen'], [], { all: true });
  const m = find(r, 'mahuang');
  const it = m.items.find((x) => x.f === 'mai_fu');
  assert.equal(it.st, 'contra');
  assert.notEqual(m.level, 'qihe');
});

test('否定：腹满时痛（虚）与腹满痛拒按（实）互斥', () => {
  const r = E.score(['chaore', 'bubian', 'shitong', 'zhanyu'], [], { all: true });
  const d = find(r, 'dachengqi');
  assert.equal(d.items.find((x) => x.f === 'fushitong').st, 'contra');
});

test('否定：所选正常所见（大便如常）与要求的症状相反', () => {
  const r = E.score(['chaore', 'bian_zc', 'zhanyu'], [], { all: true });
  assert.equal(find(r, 'dachengqi').items.find((x) => x.f === 'bubian').st, 'contra');
});

// ── 上下位、不清楚 ──
test('上下位：只选“呕吐”时，小青龙汤要求的“干呕”记部分具备', () => {
  const r = E.score(['ou', 'kesou', 'fare_wuhan'], [], { all: true });
  const it = find(r, 'xiaoqinglong').items.find((x) => x.f === 'ganou');
  assert.equal(it.st, 'partial');
  assert.equal(it.via, 'ou');
});

test('上下位：同时选了上位和另一个下位症状时，不算部分具备', () => {
  const r = E.score(['ou', 'kesou', 'fare_wuhan', 'shirujitu'], [], { all: true });
  assert.equal(find(r, 'xiaoqinglong').items.find((x) => x.f === 'ganou').st, 'partial', '食入即吐不是呕的下位，不影响');
  const r2 = E.score(['futong', 'shitong'], [], { all: true });
  assert.equal(find(r2, 'dachengqi').items.find((x) => x.f === 'fushitong').st, 'contra');
});

test('上下位：选了“下利清谷”，要求“下利”的方证算具备，但多出的“清谷”算解释不了', () => {
  const r = E.score(['qinggu'], [], { all: true });
  const h = find(r, 'huangqin');
  assert.equal(h.items.find((x) => x.f === 'xiali').st, 'full');
  assert.ok(h.extra.includes('qinggu'));
  assert.ok(!find(r, 'sini').extra.includes('qinggu'));
});

test('上下位：单选“手足厥寒”，当归四逆汤排在四逆散之前', () => {
  const r = top(['jueyu']);
  assert.ok(rank(r, 'danggui_sini') < rank(r, 'sini_san'));
});

test('不清楚：汗出情况标为不清楚，不再判相反', () => {
  const r = E.score(['fare_wuhan', 'toutong', 'wuhan'], ['han'], { all: true });
  const g = find(r, 'guizhi');
  assert.equal(g.items.find((x) => x.f === 'zihan').st, 'unknown');
  assert.equal(g.ex.length, 0, '不清楚组里的选择应被忽略');
});

test('不清楚：一个脉象都没选时，脉象自动算不清楚', () => {
  const r = E.score(['fare_wuhan', 'zihan'], [], { all: true });
  assert.equal(find(r, 'guizhi').items.find((x) => x.f === 'mai_fu').st, 'unknown');
});

// ── 但见一证 ──
test('但见一证：只有胸胁苦满，小柴胡汤排第一', () => {
  const r = top(['xiongxie']);
  assert.equal(r[0].id, 'xiaochaihu');
  assert.ok(r[0].dan);
  assert.notEqual(r[0].level, 'qihe', '只凭一证不应算契合');
});

test('但见一证：已见心下急等大柴胡汤证时不再适用', () => {
  const r = top(['wanglai', 'xinxiaji', 'ou', 'bubian']);
  const x = find(r, 'xiaochaihu');
  assert.ok(!x || !x.dan);
  assert.ok(rank(r, 'dachaihu') < (x ? rank(r, 'xiaochaihu') : Infinity));
  assert.ok(x.jj.some((j) => j.hit && j.to === 'dachaihu'), '应提示转用大柴胡汤');
});

test('但见一证：有相反症状时不适用', () => {
  const r = E.score(['xiongxie', 'chaore'], [], { all: true });
  assert.equal(find(r, 'xiaochaihu').dan, false);
});

// ── 全面自检：每个方证每种表现，只选其主症时应排第一（可与他证并列） ──
test('自检：每个方证每种表现的主症都能让它排第一', () => {
  const bad = [];
  for (const p of win.PATTERNS) {
    for (const s of p.zhus || [{ l: '', z: p.zhu }]) {
      const sel = s.z.map(([f]) => (Array.isArray(f) ? f[0] : f));
      const r = top(sel);
      const me = find(r, p.id);
      if (!me || me.score < r[0].score - 1e-9) bad.push(p.name + (s.l ? '〔' + s.l + '〕' : ''));
    }
  }
  assert.deepEqual(bad, []);
});

test('自检：主症不止一项的方证，主症齐备时达到契合', () => {
  const bad = [];
  for (const p of win.PATTERNS) {
    for (const s of p.zhus || [{ l: '', z: p.zhu }]) {
      if (s.z.length < 2) continue;
      const sel = s.z.map(([f]) => (Array.isArray(f) ? f[0] : f));
      if (find(top(sel), p.id).level !== 'qihe') bad.push(p.name);
    }
  }
  assert.deepEqual(bad, []);
});

// ── 六经定位 ──
test('六经：脉浮、头项强痛、发热恶寒定位太阳', () => {
  assert.equal(E.liujing(['mai_fu', 'xiangqiang', 'fare_wuhan'])[0].name, '太阳');
});
test('六经：口苦、咽干、目眩定位少阳', () => {
  assert.equal(E.liujing(['kouku', 'yangan', 'touxuan'])[0].name, '少阳');
});

// ── 向导 ──
function simulate(p) {
  const s = (p.zhus || [{ z: p.zhu }])[0];
  const truth = new Set(s.z.map(([f]) => (Array.isArray(f) ? f[0] : f)));
  const sel = [];
  const asked = [];
  const unknown = [];
  let g;
  let n = 0;
  while ((g = E.nextGroup(sel, unknown, asked)) && n < 16) {
    n++;
    const ans = E.group(g).items.map(([id]) => id).filter((id) => truth.has(id));
    if (g === 'mai' && !ans.length) unknown.push(g);
    else { asked.push(g); sel.push(...ans); }
  }
  return { n, res: top(sel, unknown) };
}

test('向导：先问寒热，再问汗', () => {
  assert.equal(E.nextGroup([], [], []), 'hanre');
  assert.equal(E.nextGroup(['fare_wuhan'], [], ['hanre']), 'han');
  assert.equal(E.nextGroup([], ['hanre'], []), 'han', '寒热答不清楚也算问过');
});

test('向导：问过的组不再问，问完返回 null', () => {
  const all = E.groups.map((g) => g.id);
  assert.equal(E.nextGroup([], [], all), null);
  const g = E.nextGroup(['fare_wuhan', 'wuhan'], [], ['hanre', 'han']);
  assert.ok(g && g !== 'hanre' && g !== 'han');
});

test('向导：如实作答时，绝大多数方证最后排第一，平均不超过 10 问', () => {
  let first = 0;
  let steps = 0;
  for (const p of win.PATTERNS) {
    const { n, res } = simulate(p);
    steps += n;
    if (res[0] && res[0].id === p.id) first++;
  }
  assert.ok(first / win.PATTERNS.length >= 0.95, `排第一的 ${first}/${win.PATTERNS.length}`);
  assert.ok(steps / win.PATTERNS.length <= 10, `平均 ${(steps / win.PATTERNS.length).toFixed(1)} 问`);
});

// ── 方名识别 ──
test('方名：长名优先，别名指向正名，按书筛选', () => {
  const { re, map } = E.formulaMatcher('s');
  const hits = (t) => [...t.matchAll(re)].map((m) => map.get(m[0]).name);
  assert.deepEqual(hits('桂枝汤主之'), ['桂枝汤']);
  assert.deepEqual(hits('宜通脉四逆汤，四逆汤亦主之'), ['通脉四逆汤', '四逆汤']);
  assert.deepEqual(hits('与理中汤'), ['理中丸']);
  assert.deepEqual(hits('白虎加人参汤主之'), ['白虎加人参汤']);
  assert.deepEqual(E.formulaMatcher('j').re.test('肾气丸主之'), true);
  assert.deepEqual(hits('肾气丸'), [], '金匮方不在伤寒论里标注');
});

// ── 健壮性 ──
test('健壮：空选择返回空，未知症状忽略', () => {
  assert.deepEqual(E.score([], []), []);
  assert.deepEqual(E.score(['不存在的症状'], []), []);
  assert.equal(E.score(['fare_wuhan', '不存在的症状'], [])[0].extra.length, 0);
});

test('健壮：所有方证都能算分，分数在 0～1 之间且按分数排序', () => {
  const r = E.score(['fare_wuhan', 'zihan', 'kouke', 'xiali', 'ou', 'mai_fu'], [], { all: true });
  assert.equal(r.length, win.PATTERNS.length);
  for (let i = 0; i < r.length; i++) {
    assert.ok(r[i].score >= 0 && r[i].score <= 1);
    if (i) assert.ok(r[i - 1].score >= r[i].score);
  }
  assert.equal(E.score(['fare_wuhan'], [], { book: 'j' }).every((x) => x.p.book === 'j'), true);
});

test('互斥关系传给下位：选了“结胸”，要求“心下痞硬”的方证记相反', () => {
  assert.equal(E.opposed('piying', 'jiexiong'), true);
  assert.equal(E.opposed('jiexiong', 'piying'), true);
  assert.equal(E.opposed('xinxiapi', 'jiexiong'), true);
  assert.equal(E.opposed('piying', 'xinxiapi'), false);
  assert.equal(E.opposed('mai_fu', 'mai_huan'), false);
  const r = find(E.score(['jiexiong'], [], { all: true }), 'shengjiang_xiexin');
  const it = r.items.find((x) => [].concat(x.f).includes('piying'));
  assert.equal(it.st, 'contra');
  assert.deepEqual(it.by, ['jiexiong']);
});

test('第 149 条：柴胡证误下成痞，宜半夏泻心汤，小柴胡汤记禁忌', () => {
  const pi = E.score(['ou', 'danre', 'xia_hou', 'xinxiapi'], []);
  assert.equal(pi[0].id, 'banxia_xiexin');
  assert.equal(pi[0].level, 'qihe');
  const xc = find(pi, 'xiaochaihu');
  assert.notEqual(xc.level, 'qihe');
  assert.ok(xc.ex.some((e) => e.f === 'xinxiapi' && e.cite === 149));
  // “柴胡证仍在者，复与柴胡汤”：没有心下痞，仍是小柴胡汤
  const still = E.score(['ou', 'danre', 'xia_hou'], []);
  assert.equal(still[0].id, 'xiaochaihu');
  assert.equal(still[0].level, 'qihe');
  // 满而硬痛为结胸：小柴胡汤同样记禁忌
  const xj = find(E.score(['ou', 'danre', 'xia_hou', 'jiexiong'], []), 'xiaochaihu');
  assert.notEqual(xj.level, 'qihe');
  assert.ok(xj.ex.some((e) => e.f === 'jiexiong'));
});

test('一个症状不能同时满足两项：只选一个症状，任何方证都不到“契合”', () => {
  const hits = [];
  for (const g of E.groups) {
    for (const [id] of g.items) {
      for (const r of E.score([id], [])) if (r.level === 'qihe') hits.push(`${id} → ${r.id}`);
    }
  }
  assert.deepEqual(hits, []);
  // 当归生姜羊肉汤证（金匮 10.19）：只选“腹中急痛”不够，腹痛或腹中急痛加胁痛才契合
  assert.notEqual(find(E.score(['jitong'], []), 'dangguishengjiang').level, 'qihe');
  assert.equal(top(['futong', 'xiongxie'])[0].id, 'dangguishengjiang');
  assert.equal(find(top(['jitong', 'xiongxie']), 'dangguishengjiang').level, 'qihe');
});
