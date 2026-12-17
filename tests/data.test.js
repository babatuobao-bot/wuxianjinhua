'use strict';
// 数据核对：方后注所据那一本的组成剂量与目录不同处，附注里都有说明（tools/doses.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { parseDoses, doseDiff, undisclosed } = require('../tools/doses.js');

const ROOT = path.join(__dirname, '..');
const win = {};
for (const f of ['formulas.js', 'text-shanghan.js', 'text-jingui.js']) {
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'), { window: win }, { filename: f });
}
const obj = (m) => Object.fromEntries(m);

test('拆组成：“各”字共用剂量，药名以数字开头的（五味子、半夏）不拆错', () => {
  assert.deepEqual(obj(parseDoses('麻黄（去节）　芍药　细辛　干姜　甘草（炙）　桂枝（去皮）各三两　五味子半升　半夏（洗）半升')), {
    麻黄: '三两', 芍药: '三两', 细辛: '三两', 干姜: '三两', 甘草: '三两', 桂枝: '三两', 五味子: '半升', 半夏: '半升',
  });
});

test('拆组成：剂量写在括号后、括号里，或与下一味连写', () => {
  assert.deepEqual(obj(parseDoses('甘草（炙）二两　猪胆汁（半合）　白术四两大枣十五枚　杏仁七十个')), {
    甘草: '二两', 猪胆汁: '半合', 白术: '四两', 大枣: '十五枚', 杏仁: '七十枚',
  });
  // 宋本“十八株”即“十八铢”；“芎藭”即目录的“川芎”；异文“一法……”不算一味药
  assert.deepEqual(obj(parseDoses('知母十八株　芎藭二两　蜀椒一两，一法二分')), { 知母: '十八铢', 川芎: '二两', 蜀椒: '一两' });
  // “百合”的“百”“合”像数字和单位，不能当成上一味的剂量
  assert.deepEqual(obj(parseDoses('芍药　百合七枚')), { 芍药: null, 百合: '七枚' });
});

test('比剂量：越婢加术汤目录作生姜三两，第五篇附方作二两', () => {
  const r = win.FORMULAS.find((x) => x[0] === '越婢加术汤');
  const t = win.TEXT_JG.formulas.find((f) => f.name === '越婢加术汤');
  assert.deepEqual(doseDiff(r[3], t.herbs).diff, [{ herb: '生姜', cat: '三两', src: '二两' }]);
});

test('方后注所据那一本剂量不同的，附注里都写明了那一本的读法', () => {
  const { problems, compared } = undisclosed(win.FORMULAS, win.TEXT_SHL, win.TEXT_JG);
  assert.ok(compared > 150, `只比对了 ${compared} 首`);
  assert.deepEqual(problems, []);
});

test('附注没写的会被查出来', () => {
  const strip = (names) => win.FORMULAS.map((r) => (names.includes(r[0]) ? [...r.slice(0, 4), { ...r[4], n: '' }] : r));
  const { problems } = undisclosed(strip(['越婢加术汤', '赤小豆当归散']), win.TEXT_SHL, win.TEXT_JG);
  assert.deepEqual(problems.map((p) => [p.name, p.herb, p.src]).sort(), [['赤小豆当归散', '当归', null], ['越婢加术汤', '生姜', '二两']]);
});
