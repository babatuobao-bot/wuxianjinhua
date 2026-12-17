'use strict';
// 数据核对：方后注所据那一本的组成与目录不同处，附注里都就这一味写明了（tools/doses.js）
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
const row = (name) => win.FORMULAS.find((r) => r[0] === name);
const jgHerbs = (name) => win.TEXT_JG.formulas.find((f) => f.name === name).herbs;
// 把目录里某一首方换掉，看核对能不能查出来
const withRow = (name, fn) => win.FORMULAS.map((r) => (r[0] === name ? fn(r) : r));
const withNote = (name, n) => withRow(name, (r) => [...r.slice(0, 4), { ...r[4], n }]);
const withHerbs = (name, herbs) => withRow(name, (r) => [r[0], r[1], r[2], herbs, ...r.slice(4)]);
const probs = (F) => undisclosed(F, win.TEXT_SHL, win.TEXT_JG).problems.map((p) => [p.name, p.herb, p.src]).sort();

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

test('拆组成：药名后连写的炮制、小注、底本错字和“两半”', () => {
  assert.deepEqual(obj(parseDoses('牡丹去心　桃仁去皮、尖　深师有生姜二两')), { 牡丹皮: null, 桃仁: null });
  assert.deepEqual(obj(parseDoses('黄岑三两　株茯苓十八铢　干姜两半，人参一两')), { 黄芩: '三两', 茯苓: '十八铢', 干姜: '一两半', 人参: '一两' });
});

test('比剂量：越婢加术汤目录作生姜三两，第五篇附方作二两', () => {
  assert.deepEqual(doseDiff(row('越婢加术汤')[3], jgHerbs('越婢加术汤')).diff, [{ herb: '生姜', cat: '三两', src: '二两' }]);
});

test('连写的药拆开比对：肾气丸“桂枝附子各一两”、己椒苈黄丸“葶苈大黄各一两”', () => {
  for (const name of ['肾气丸', '己椒苈黄丸']) {
    assert.deepEqual(doseDiff(row(name)[3], jgHerbs(name)), { diff: [], onlyA: [], onlyB: [] }, name);
  }
  // 改了其中一味的剂量，附注又没写，就要报出来
  assert.deepEqual(probs(withHerbs('肾气丸', row('肾气丸')[3].replace('附子一两', '附子二两'))), [['肾气丸', '附子', '一两']]);
  assert.deepEqual(probs(withHerbs('己椒苈黄丸', '防己一两 椒目一两 葶苈一两（熬） 大黄二两')), [['己椒苈黄丸', '大黄', '一两']]);
});

test('方后注所据那一本组成不同的，附注里都写明了', () => {
  const { problems, compared } = undisclosed(win.FORMULAS, win.TEXT_SHL, win.TEXT_JG);
  assert.ok(compared > 150, `只比对了 ${compared} 首`);
  assert.deepEqual(problems, []);
});

test('附注没写的会被查出来', () => {
  const strip = (names) => win.FORMULAS.map((r) => (names.includes(r[0]) ? [...r.slice(0, 4), { ...r[4], n: '' }] : r));
  assert.deepEqual(probs(strip(['越婢加术汤', '赤小豆当归散'])), [['赤小豆当归散', '当归', null], ['越婢加术汤', '生姜', '二两']]);
  // 只在一边有的药：宋本桂枝加葛根汤多“麻黄三两”，附注要提到
  assert.deepEqual(probs(withNote('桂枝加葛根汤', '')), [['桂枝加葛根汤', '麻黄', null]]);
});

test('附注要就这一味写明剂量，借别的药的剂量不算', () => {
  // 麻黄加术汤：方后注所据本甘草作“二两”。附注里的“二两”说的是麻黄，不算写明了甘草
  assert.deepEqual(probs(withNote('麻黄加术汤', '甘草剂量诸本不一；方论本麻黄作“二两”。')), [['麻黄加术汤', '甘草', '二两']]);
  assert.deepEqual(probs(withNote('麻黄加术汤', '甘草作“一两”，麻黄作“二两”。')), [['麻黄加术汤', '甘草', '二两']]);
  // “十二两”“二两半”里的“二两”也不算
  assert.deepEqual(probs(withNote('麻黄加术汤', '甘草诸本作“十二两”或“二两半”。')), [['麻黄加术汤', '甘草', '二两']]);
  // 那一本没写剂量的，“未载”也要说在这一味上
  assert.deepEqual(probs(withNote('赤小豆当归散', '当归据方论本作三两；赤小豆底本未载浸法。')), [['赤小豆当归散', '当归', null]]);
});

test('附注里方名中的药名不算说到了这一味', () => {
  // 宋本桂枝加葛根汤多“麻黄三两”：附注只提“桂枝麻黄各半汤”，不算说明了麻黄
  assert.deepEqual(probs(withNote('桂枝加葛根汤', '此证与桂枝麻黄各半汤不同。')), [['桂枝加葛根汤', '麻黄', null]]);
  // 剂量也一样：“甘草汤”里的甘草不算
  assert.deepEqual(probs(withNote('麻黄加术汤', '与甘草汤作“二两”不同。')), [['麻黄加术汤', '甘草', '二两']]);
});

test('附注里并列的几味后跟“各”字，剂量算到每一味', () => {
  const jiao = (n) => withRow('己椒苈黄丸', (r) => [r[0], r[1], r[2], '防己一两 椒目一两 葶苈二两（熬） 大黄二两', { n }]);
  assert.deepEqual(probs(jiao('方论底本葶苈、大黄各一两，目录所据本各二两。')), []);
  assert.deepEqual(probs(jiao('方论底本葶苈（熬）大黄各一两。')), []);
  // 没有“各”字就不共用
  assert.deepEqual(probs(jiao('方论底本葶苈、大黄一两。')), [['己椒苈黄丸', '葶苈', '一两']]);
});

test('附注照录原文的写法（“两半”“十八株”）也算写明，别的剂量不算', () => {
  const sini = (n) => withRow('四逆加人参汤', (r) => [r[0], r[1], r[2], r[3].replace('干姜一两半', '干姜三两'), { n }]);
  assert.deepEqual(probs(sini('宋本干姜作“两半”，目录据另一版本作三两。')), []);
  assert.deepEqual(probs(sini('宋本干姜作“二两半”。')), [['四逆加人参汤', '干姜', '一两半']]);
  const wuling = withRow('五苓散', (r) => [r[0], r[1], r[2], r[3].replace('白术十八铢', '白术一两'), { n: '宋本白术作“十八株”。' }]);
  assert.deepEqual(probs(wuling), []);
});

test('剂量要紧跟在这一味后面：服量、方名后的剂量、隔着别的话的剂量都不算', () => {
  const jiao = (n) => withRow('己椒苈黄丸', (r) => [r[0], r[1], r[2], '防己一两 椒目一两 葶苈二两（熬） 大黄二两', { n }]);
  // “各”后紧跟的是二两；后面的“每服一两”是服量
  assert.deepEqual(probs(jiao('方论底本葶苈、大黄各二两，每服一两。')), [['己椒苈黄丸', '大黄', '一两'], ['己椒苈黄丸', '葶苈', '一两']]);
  // “麻黄汤每服二两”说的是另一首方
  assert.deepEqual(probs(withNote('麻黄加术汤', '甘草剂量诸本不一，麻黄汤每服二两。')), [['麻黄加术汤', '甘草', '二两']]);
  // 药名和剂量之间隔着别的话
  assert.deepEqual(probs(withNote('麻黄加术汤', '甘草剂量诸本不一：方后注所据《金匮要略》作“二两”。')), [['麻黄加术汤', '甘草', '二两']]);
});

test('附注里剂量前的左引号，双引号、单引号、直角引号都认', () => {
  const gz = (n) => withRow('桂枝汤', (r) => [r[0], r[1], r[2], r[3].replace('大枣十二枚', '大枣十枚'), { ...r[4], n }]);
  // README 示例的写法：“大枣作‘二十枚’”
  for (const q of ['“十二枚”', '‘十二枚’', '「十二枚」', '『十二枚』']) {
    assert.deepEqual(probs(gz(`宋本大枣作${q}。`)), [], q);
  }
  // 引号里写的不是那一本的剂量，照样报
  assert.deepEqual(probs(gz('宋本大枣作‘十枚’。')), [['桂枝汤', '大枣', '十二枚']]);
});

test('KNOWN 里列的跳过项过时了要报出来', () => {
  const F = win.FORMULAS.filter((r) => r[0] !== '烧裈散');
  assert.ok(undisclosed(F, win.TEXT_SHL, win.TEXT_JG).problems.some((p) => p.name === '烧裈散'));
});
