// 五运六气推算测试：node --test tests/yunqi.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const YQ = require('../assets/js/yunqi.js');

test('干支纪年', () => {
  assert.equal(YQ.ganzhi(1984).name, '甲子');
  assert.equal(YQ.ganzhi(2020).name, '庚子');
  assert.equal(YQ.ganzhi(2026).name, '丙午');
  assert.equal(YQ.ganzhi(1).name, '辛酉', '公元 1 年不能因为负数取模而出错');
  assert.equal(YQ.ganzhi(3).name, '癸亥');
});

test('岁运：阳干太过，阴干不及', () => {
  assert.equal(YQ.year(2020).key, '金太过');   // 庚
  assert.equal(YQ.year(2023).key, '火不及');   // 癸
  assert.equal(YQ.year(2026).key, '水太过');   // 丙
  assert.equal(YQ.year(2029).key, '土不及');   // 己
});

test('司天在泉与客气六步', () => {
  // 子午之岁：初之气太阳寒水，二之气厥阴风木，三之气少阴君火（司天），四之气太阴湿土，五之气少阳相火，终之气阳明燥金（在泉）
  const y = YQ.year(2020);
  assert.equal(y.sitian, '少阴君火');
  assert.equal(y.zaiquan, '阳明燥金');
  assert.deepEqual(y.steps.map((s) => s.ke), ['太阳寒水', '厥阴风木', '少阴君火', '太阴湿土', '少阳相火', '阳明燥金']);
  // 寅申之岁初之气为少阴君火；卯酉之岁初之气为太阴湿土
  assert.equal(YQ.year(2022).steps[0].ke, '少阴君火');
  assert.equal(YQ.year(2023).steps[0].ke, '太阴湿土');
  // 每年：三之气客气即司天，终之气客气即在泉
  for (let yr = 2000; yr < 2012; yr++) {
    const x = YQ.year(yr);
    assert.equal(x.steps[2].ke, x.sitian, yr + ' 三之气');
    assert.equal(x.steps[5].ke, x.zaiquan, yr + ' 终之气');
  }
  assert.deepEqual(y.steps.map((s) => s.zhu), ['厥阴风木', '少阴君火', '少阳相火', '太阴湿土', '阳明燥金', '太阳寒水']);
});

test('交运：大寒以前属上一年', () => {
  assert.deepEqual(YQ.locate(1990, 1, 10), { year: 1989, step: 5 });
  assert.deepEqual(YQ.locate(1990, 1, 20), { year: 1990, step: 0 });
  assert.deepEqual(YQ.locate(1990, 7, 22), { year: 1990, step: 2 });
  assert.deepEqual(YQ.locate(1990, 7, 23), { year: 1990, step: 3 });
  assert.deepEqual(YQ.locate(1990, 12, 31), { year: 1990, step: 5 });
});

test('节气', () => {
  assert.equal(YQ.jieqi(1, 3), '冬至');
  assert.equal(YQ.jieqi(2, 4), '立春');
  assert.equal(YQ.jieqi(12, 16), '大雪');
});

test('运气数据齐全', () => {
  const w = {};
  vm.createContext(w);
  w.window = w;
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../data/yunqi-data.js'), 'utf8'), w);
  const D = w.YUNQI_DATA;
  for (const yun of ['木', '火', '土', '金', '水']) {
    for (const g of ['太过', '不及']) {
      assert.ok(D.YUN[yun + g] && D.TIZHI[yun + g] && D.QIHOU[yun + g], yun + g);
    }
    assert.ok(D.WUXING[yun] && D.ORGAN[yun] && D.GUANLIAN[yun] && D.YANGSHENG[yun], yun);
  }
  for (const q of YQ.LIUQI) assert.ok(D.SITIAN[q] && D.ZAIQUAN[q] && D.SITIAN_QIHOU[q] && D.ZAIQUAN_QIHOU[q], q);
});
