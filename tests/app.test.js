// 页面部件测试（方剂块、方后注）：node --test tests/app.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
// app.js 只在事件处理和页面渲染里碰 DOM：给 document 一个什么都接受的空壳，就能在 Node 里加载
const stub = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : stub),
  apply: () => stub,
  set: () => true,
});
const win = { addEventListener() {} };
const ctx = vm.createContext({ window: win, document: stub, localStorage: stub, setTimeout, clearTimeout });
for (const f of ['features.js', 'formulas.js', 'patterns.js', 'text-shanghan.js', 'text-jingui.js']) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'), ctx, { filename: f });
}
win.BZ = require(path.join(ROOT, 'assets/js/engine.js'));
vm.runInContext(fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8'), ctx, { filename: 'app.js' });
const A = win.App;

const fm = (name) => {
  const f = A.E.formula(name);
  assert.ok(f, `目录里没有 ${name}`);
  return f;
};
const block = (name) => A.fangBlock(fm(name));
// 毒药提示：[药名, 附加说明]，按显示顺序
const toxList = (html) => [...html.matchAll(/<li><b>([^<]+)<\/b>([^：<]*)：/g)].map((m) => [m[1], m[2]]);
const herbsOf = (html) => (html.match(/<div class="herbs">([\s\S]*?)<\/div>/) || [])[1] || '';

// ── 方后注里加用的毒药 ──
test('越婢汤：方后注“恶风者加附子一枚”，提示附子并注明见方后注，但不列进组成', () => {
  const h = block('越婢汤');
  assert.deepEqual(toxList(h).find(([k]) => k === '附子'), ['附子', '（见方后注）']);
  assert.ok(!herbsOf(h).includes('附子'));
});

test('小青龙汤：方后注“加荛花”提示荛花并注明见方后注，不列进组成，也不当成芫花', () => {
  const h = block('小青龙汤');
  assert.deepEqual(toxList(h).find(([k]) => k === '荛花'), ['荛花', '（见方后注）']);
  assert.ok(!herbsOf(h).includes('荛花'));
  assert.ok(!toxList(h).some(([k]) => k === '芫花'));
});

const ADDED = [
  ['越婢加术汤', ['附子']],
  ['防己黄芪汤', ['麻黄', '细辛']],
  ['厚朴七物汤', ['半夏']],
  ['己椒苈黄丸', ['芒硝']],
  ['竹叶汤', ['半夏']],
  ['小青龙汤', ['附子', '杏仁', '荛花']],
  ['大柴胡汤', ['大黄']],
  ['大陷胸丸', ['甘遂']],
  ['四逆散', ['附子']],
  ['理中丸', ['附子']],
  ['枳实栀子豉汤', ['大黄']],
];
for (const [name, herbs] of ADDED) {
  test(`${name}：方后注加用的 ${herbs.join('、')} 有毒药提示`, () => {
    const got = toxList(block(name)).filter(([, why]) => why === '（见方后注）').map(([k]) => k);
    for (const k of herbs) assert.ok(got.includes(k), `${name} 缺 ${k}：${got.join('、')}`);
  });
}

test('只是提到、没有加用的不算：别的方、比喻、煮法', () => {
  // 生姜泻心汤方后注“附子泻心汤，本云：加附子”说的是另一首方
  assert.ok(!toxList(block('生姜泻心汤')).some(([k]) => k === '附子'));
  // 茵陈蒿汤“尿如皂荚汁状”是比喻
  assert.ok(!toxList(block('茵陈蒿汤')).some(([k]) => k === '皂荚'));
  // 桂枝加葛根汤“先煮麻黄”，林亿已按麻黄是误入，目录不收
  assert.ok(!toxList(block('桂枝加葛根汤')).some(([k]) => k === '麻黄'));
});

test('组成里的毒药照旧提示，排在方后注加用的前面，也不重复', () => {
  const t = toxList(block('小青龙汤'));
  const names = t.map(([k]) => k);
  assert.equal(new Set(names).size, names.length);
  for (const k of ['麻黄', '细辛', '半夏']) assert.deepEqual(t.find(([x]) => x === k), [k, '']);
  const firstAdded = t.findIndex(([, why]) => why);
  assert.ok(t.slice(firstAdded).every(([, why]) => why === '（见方后注）'));
});

// ── 金匮方后注取哪一本 ──
test('底本《金匮要略》里有的方后注不改取方论本：缩进的方名行、写法不同的方名都要认出', () => {
  for (const name of ['乌头汤', '桂枝加龙骨牡蛎汤', '赤小豆当归散', '乌头赤石脂丸']) {
    assert.equal(A.fangPrep(fm(name)).ed, 'jg', name);
  }
  // 底本作“赤石脂丸”，方后注没有方论本的“不知，稍加服”
  const pr = A.fangPrep(fm('乌头赤石脂丸'));
  assert.equal(pr.as, '赤石脂丸');
  assert.ok(!pr.prep.includes('稍加服'));
});

test('越婢加术汤的方后注取自第五篇附方，不挂在前面讲乌头汤的条文上', () => {
  const pr = A.fangPrep(fm('越婢加术汤'));
  assert.equal(pr.ed, 'jg');
  assert.equal(pr.after, null);
  assert.equal(pr.fu, 5);
  assert.ok(pr.prep.startsWith('上六味'));
  assert.match(block('越婢加术汤'), /见第五篇（[^）]+）附方/);
});

test('越婢加术汤：组成与第五篇附方剂量不同（生姜三两、二两），附注紧接方后注写明', () => {
  const h = block('越婢加术汤');
  assert.ok(herbsOf(h).includes('生姜三两'));
  const i = h.indexOf('<b>方后注</b>'), j = h.indexOf('<b>附注</b>');
  assert.ok(i >= 0 && j > i, '附注应在方后注之后');
  assert.match(h.slice(j), /第五篇附方作“生姜二两”/);
});

test('取自方论本的方后注注明出处', () => {
  const pr = A.fangPrep(fm('射干麻黄汤'));
  assert.equal(pr.ed, 'fl');
  assert.ok(block('射干麻黄汤').includes('据《金匮要略方论》'));
});
