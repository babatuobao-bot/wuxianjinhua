// 五运六气推算：只做计算、不碰页面。浏览器里是 window.YQ，Node 里 require 后同样使用。
//
//   岁运   年干定五运：甲己土、乙庚金、丙辛水、丁壬木、戊癸火；阳干太过，阴干不及
//   司天   年支定六气：子午少阴君火、丑未太阴湿土、寅申少阳相火、
//          卯酉阳明燥金、辰戌太阳寒水、巳亥厥阴风木；在泉与司天阴阳相对
//   客气   按三阴三阳之序（厥阴、少阴、太阴、少阳、阳明、太阳）轮转，司天为三之气，在泉为终之气
//   主气   每年相同，按五行相生之序：厥阴风木、少阴君火、少阳相火、太阴湿土、阳明燥金、太阳寒水
//   交运   运气年从大寒开始，大寒以前仍属上一年；六步以大寒、春分、小满、大暑、秋分、小雪为界
//   节气日期取近似值（前后可差一天）。
(function (root) {
  'use strict';

  const TIANGAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  const DIZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  const SHENGXIAO = ['鼠', '牛', '虎', '兔', '龙', '蛇', '马', '羊', '猴', '鸡', '狗', '猪'];
  const YUN = { 甲: '土', 乙: '金', 丙: '水', 丁: '木', 戊: '火', 己: '土', 庚: '金', 辛: '水', 壬: '木', 癸: '火' };
  const LIUQI = ['厥阴风木', '少阴君火', '太阴湿土', '少阳相火', '阳明燥金', '太阳寒水'];
  const ZHUQI = ['厥阴风木', '少阴君火', '少阳相火', '太阴湿土', '阳明燥金', '太阳寒水'];
  const SITIAN = { 子: 1, 午: 1, 丑: 2, 未: 2, 寅: 3, 申: 3, 卯: 4, 酉: 4, 辰: 5, 戌: 5, 巳: 0, 亥: 0 };
  const STEPS = [
    { name: '初之气', from: '大寒', m: 1, d: 20 },
    { name: '二之气', from: '春分', m: 3, d: 21 },
    { name: '三之气', from: '小满', m: 5, d: 21 },
    { name: '四之气', from: '大暑', m: 7, d: 23 },
    { name: '五之气', from: '秋分', m: 9, d: 23 },
    { name: '终之气', from: '小雪', m: 11, d: 22 },
  ];
  const JIEQI = [
    ['小寒', 1, 6], ['大寒', 1, 20], ['立春', 2, 4], ['雨水', 2, 19], ['惊蛰', 3, 6], ['春分', 3, 21],
    ['清明', 4, 5], ['谷雨', 4, 20], ['立夏', 5, 6], ['小满', 5, 21], ['芒种', 6, 6], ['夏至', 6, 21],
    ['小暑', 7, 7], ['大暑', 7, 23], ['立秋', 8, 8], ['处暑', 8, 23], ['白露', 9, 8], ['秋分', 9, 23],
    ['寒露', 10, 8], ['霜降', 10, 23], ['立冬', 11, 7], ['小雪', 11, 22], ['大雪', 12, 7], ['冬至', 12, 22],
  ];

  const mod = (a, n) => ((a % n) + n) % n;

  function ganzhi(year) {
    const g = mod(year - 4, 10);
    const z = mod(year - 4, 12);
    return { gan: TIANGAN[g], zhi: DIZHI[z], name: TIANGAN[g] + DIZHI[z], shengxiao: SHENGXIAO[z], yang: g % 2 === 0 };
  }

  // 某一运气年的岁运、司天在泉与六步主客气
  function year(y) {
    const gz = ganzhi(y);
    const yun = YUN[gz.gan];
    const si = SITIAN[gz.zhi];
    const guo = gz.yang ? '太过' : '不及';
    return {
      year: y, gan: gz.gan, zhi: gz.zhi, ganzhi: gz.name, shengxiao: gz.shengxiao,
      yun, guo, key: yun + guo,
      sitian: LIUQI[si], zaiquan: LIUQI[mod(si + 3, 6)],
      steps: STEPS.map((s, i) => ({
        name: s.name, from: s.from, to: STEPS[(i + 1) % 6].from,
        zhu: ZHUQI[i], ke: LIUQI[mod(si + i - 2, 6)],
      })),
    };
  }

  // 公历日期所在的运气年与气步（0～5）
  function locate(y, m, d) {
    const md = m * 100 + d;
    if (md < STEPS[0].m * 100 + STEPS[0].d) return { year: y - 1, step: 5 };
    let step = 0;
    STEPS.forEach((s, i) => { if (md >= s.m * 100 + s.d) step = i; });
    return { year: y, step };
  }

  // 公历日期所在的节气
  function jieqi(m, d) {
    const md = m * 100 + d;
    let cur = JIEQI[JIEQI.length - 1];
    for (const j of JIEQI) if (md >= j[1] * 100 + j[2]) cur = j;
    return cur[0];
  }

  function daysIn(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

  const api = { TIANGAN, DIZHI, LIUQI, ZHUQI, STEPS, JIEQI, ganzhi, year, locate, jieqi, daysIn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.YQ = api;
})(typeof window !== 'undefined' ? window : globalThis);
