// 五运六气页（#/yunqi/year、#/yunqi/person、#/yunqi/weather）。推算见 assets/js/yunqi.js，原文见 data/yunqi-data.js。
(function () {
  'use strict';
  const A = window.App;
  const { esc, $, route } = A;
  const YQ = window.YQ;
  const D = window.YUNQI_DATA;

  const TABS = [['year', '年运'], ['person', '出生年运气'], ['weather', '气候推演']];
  const today = () => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }; };

  function quote(pian, d) {
    return `<div class="quote"><div class="src">《素问·${pian}》</div><p class="yw">${esc(d.text)}</p></div><p class="modern">${esc(d.modern)}</p>`;
  }
  function info(rows) {
    return `<div class="info">${rows.map(([k, v, zhu, sub]) => `<div><span>${esc(k)}</span><b${zhu ? ' class="zhu"' : ''}>${esc(v)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`).join('')}</div>`;
  }
  function hero(Y, extra) {
    return `<div class="yq-hero"><div class="gz">${esc(Y.ganzhi)}</div><p>公元 ${Y.year} 年 · ${esc(Y.shengxiao)}年${extra ? ' · ' + extra : ''}</p></div>`;
  }
  const yunName = (Y) => `${Y.yun}运${Y.guo}`;

  function yearHTML(y) {
    const Y = YQ.year(y);
    const t = today();
    const now = YQ.locate(t.y, t.m, t.d);
    const isNow = now.year === y;
    let h = hero(Y, isNow ? '当前运气年' : '');
    h += info([
      ['岁运', yunName(Y), true],
      ['年干', `${Y.gan}（${Y.guo === '太过' ? '阳干' : '阴干'}）`],
      ['年支', Y.zhi],
      ['司天', Y.sitian, true],
      ['在泉', Y.zaiquan, true],
      ...(isNow ? [['今天的节气', YQ.jieqi(t.m, t.d)]] : []),
    ]);
    h += `<section class="yq-sec"><h2 class="sec-h">六气六步 <small>司天为三之气，在泉为终之气</small></h2>
      <div class="table-wrap"><table class="qi-table"><thead><tr><th>气步</th><th>时段（约）</th><th>客气</th><th>主气</th></tr></thead><tbody>
      ${Y.steps.map((s, i) => `<tr class="${i === 2 || i === 5 ? 'key' : ''}${isNow && i === now.step ? ' now' : ''}"><td>${s.name}${i === 2 ? '<small>司天</small>' : i === 5 ? '<small>在泉</small>' : ''}</td><td>${s.from}—${s.to}</td><td>${s.ke}</td><td>${s.zhu}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="muted" style="font-size:13px">运气年从大寒（约 1 月 20 日）开始，到下一年大寒前结束，所以每年大寒以前的日子仍属上一年。主气年年相同，客气随年支轮转。</p></section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">岁运 <small>${esc(yunName(Y))}</small></h2>${quote('气交变大论', D.YUN[Y.key])}</section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">司天之气 <small>${esc(Y.sitian)}，主上半年</small></h2>${quote('五常政大论', D.SITIAN[Y.sitian])}</section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">在泉之气 <small>${esc(Y.zaiquan)}，主下半年</small></h2>${quote('至真要大论', D.ZAIQUAN[Y.zaiquan])}</section>`;
    const cur = isNow ? YQ.jieqi(t.m, t.d) : '';
    h += `<section class="yq-sec"><h2 class="sec-h">二十四节气 <small>日期为近似值</small></h2><div class="jq">${YQ.JIEQI.slice(2).concat(YQ.JIEQI.slice(0, 2)).map(([n, m, d]) => `<div class="${n === cur ? 'now' : ''}"><b>${n}</b>${m}月${d}日</div>`).join('')}</div></section>`;
    return h;
  }

  function personHTML(y, m, d) {
    const L = YQ.locate(y, m, d);
    const Y = YQ.year(L.year);
    const st = Y.steps[L.step];
    const O = D.ORGAN[Y.yun];
    const tizhi = Y.guo === '太过' ? `${Y.yun}气偏盛` : `${O.zang}气偏弱`;
    let h = hero(Y, `出生于 ${y} 年 ${m} 月 ${d} 日`);
    if (L.year !== y) h += `<p class="note">出生在大寒（约 1 月 20 日）之前，按运气纪年仍属 ${L.year} 年（${esc(Y.ganzhi)}）。</p>`;
    h += info([['岁运', yunName(Y), true], ['司天', Y.sitian, false, '主上半年'], ['在泉', Y.zaiquan, false, '主下半年']]);
    h += info([
      ['出生所在气步', st.name, false, `${st.from}—${st.to} · ${L.step <= 2 ? '上半年，司天主之' : '下半年，在泉主之'}`],
      ['当步客气', st.ke],
      ['当步主气', st.zhu],
      ['先天倾向', tizhi, true, `${Y.yun}运${Y.guo}`],
    ]);
    h += `<section class="yq-sec"><h2 class="sec-h">五行与脏腑 <small>${Y.yun} · ${O.zang}</small></h2>${quote('阴阳应象大论', D.WUXING[Y.yun])}</section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">易发倾向与调养 <small>运气学说的推演</small></h2>
      <div class="risk${Y.guo === '太过' ? ' hi' : ''}"><h4>${esc(O.zang)}系（${esc(Y.yun)}运${esc(Y.guo)}）</h4><p>${esc(D.TIZHI[Y.key])}</p></div>
      <div class="risk"><h4>${esc(O.zang)}与${esc(O.fu)}及相关脏腑</h4><p>${esc(D.GUANLIAN[Y.yun])}</p></div>
      <div class="risk"><h4>养生</h4><p>${esc(D.YANGSHENG[Y.yun])}</p></div></section>`;
    h += '<p class="disclaimer">以上是五运六气学说按出生年月的推演，仅供了解传统学说。体质与疾病须由医生面诊判断，不能据此诊断或用药。</p>';
    return h;
  }

  function weatherHTML(y) {
    const Y = YQ.year(y);
    const W = D.QIHOU[Y.key];
    let h = hero(Y, '气候推演');
    h += info([['岁运', yunName(Y), true], ['司天', Y.sitian], ['在泉', Y.zaiquan]]);
    h += `<section class="yq-sec"><h2 class="sec-h">全年气候总势</h2><p style="font-size:16px">${esc(W.overall)}</p>
      ${W.items.map(([k, v]) => `<div class="risk"><h4>${esc(k)}</h4><p>${esc(v)}</p></div>`).join('')}</section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">经典依据</h2>${quote('气交变大论', D.YUN[Y.key])}</section>`;
    h += `<section class="yq-sec"><h2 class="sec-h">司天在泉</h2>
      <p><b>司天（${esc(Y.sitian)}）主上半年：</b>${esc(D.SITIAN_QIHOU[Y.sitian])}</p>
      <p><b>在泉（${esc(Y.zaiquan)}）主下半年：</b>${esc(D.ZAIQUAN_QIHOU[Y.zaiquan])}</p></section>`;
    h += '<p class="disclaimer">以上据《黄帝内经》五运六气理论推演，属传统学说，仅供学习研究和文化参考，不能代替现代气象预报。</p>';
    return h;
  }

  route('yunqi', (main, args, q) => {
    const tab = TABS.some(([k]) => k === args[0]) ? args[0] : 'year';
    const t = today();
    const curYear = YQ.locate(t.y, t.m, t.d).year;
    let form;
    let warn = '';        // 链接里的参数认不出时，明说而不是悄悄换成别的日子
    let example = false;  // 没给日期时先用示例生日演示
    const okDate = (y, m, d) => y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= YQ.daysIn(y, m);
    if (tab === 'person') {
      const raw = q.get('d') || '';
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
      let v = '';
      if (m && okDate(Number(m[1]), Number(m[2]), Number(m[3]))) v = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
      else if (raw) warn = `链接里的日期“${raw}”不存在或认不出（应在 1900—2100 年之间），请重新选择出生日期。`;
      else { v = '1990-05-15'; example = true; }
      form = `<label>公历出生日期 <input type="date" name="d" min="1900-01-01" max="2100-12-31" value="${esc(v)}" required></label>`;
    } else {
      const raw = q.get('y') || '';
      let y = curYear;
      if (/^\d{1,4}$/.test(raw) && Number(raw) >= 1) y = Number(raw);
      else if (raw) warn = `链接里的年份“${raw}”认不出（应为 1—9999 的整数），下面先显示今年（${curYear} 年）。`;
      form = `<label>年份 <input type="number" name="y" min="1" max="9999" value="${y}" required style="width:8em"></label>`;
    }
    main.innerHTML = `
      <div class="page-title"><h1>五运六气</h1><p>据《黄帝内经·素问》运气学说，按年份推算岁运、司天在泉与六步主客气。</p></div>
      <nav class="seg yq-tabs" aria-label="五运六气">${TABS.map(([k, n]) => `<a href="#/yunqi/${k}" class="${k === tab ? 'on' : ''}"${k === tab ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>
      <form class="yq-form" id="yq-f">${form}<button class="btn primary" type="submit">推算</button>${tab === 'person' ? '' : '<button class="btn ghost" type="button" id="yq-now">今年</button>'}</form>
      <div id="yq-out"></div>`;
    const f = $('#yq-f');
    const out = $('#yq-out');
    function show(first) {
      const pre = first && warn ? `<p class="note warn">${esc(warn)}</p>` : '';
      if (tab === 'person') {
        const v = f.d.value;
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
        if (!m) { out.innerHTML = pre || '<p class="note warn">请填写完整的出生日期。</p>'; return; }
        const [yy, mm, dd] = [Number(m[1]), Number(m[2]), Number(m[3])];
        if (!okDate(yy, mm, dd)) { out.innerHTML = '<p class="note warn">日期超出范围（1900—2100 年）或不存在。</p>'; return; }
        const ex = first && example ? '<p class="note">这是示例日期。改成你的出生日期，再点“推算”。</p>' : '';
        out.innerHTML = pre + ex + personHTML(yy, mm, dd);
        if (!ex) history.replaceState(null, '', `#/yunqi/person?d=${v}`);
      } else {
        const y = parseInt(f.y.value, 10);
        if (!(y >= 1 && y <= 9999)) { out.innerHTML = '<p class="note warn">请输入 1—9999 之间的年份。</p>'; return; }
        out.innerHTML = pre + (tab === 'year' ? yearHTML(y) : weatherHTML(y));
        history.replaceState(null, '', `#/yunqi/${tab}?y=${y}`);
      }
    }
    f.addEventListener('submit', (e) => { e.preventDefault(); show(); });
    const nowBtn = $('#yq-now');
    if (nowBtn) nowBtn.addEventListener('click', () => { f.y.value = curYear; show(); });
    show(true);
    return { title: '五运六气' };
  });
})();
