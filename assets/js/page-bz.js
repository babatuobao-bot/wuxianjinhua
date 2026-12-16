// 辨证页（#/bz）：向导与自由勾选，候选方证与逐项依据；方证详情页（#/zheng/id）与方证索引（#/zheng）。
(function () {
  'use strict';
  const A = window.App;
  const { E, esc, enc, $, $$, asArr, BOOK, BOOK_SHORT, cite, fangBlock, artItem, mentions, srcTags, toast, route } = A;

  const ICON = { full: '✓', partial: '◐', unknown: '?', missing: '○', contra: '✕' };
  const GROUPS = E.groups;
  const FORDER = new Map();
  GROUPS.forEach((g) => g.items.forEach(([id]) => FORDER.set(id, FORDER.size)));
  // 脱离脉象这一组单独显示时，脉象写成“脉浮”“脉缓”
  const term = (id) => { const f = E.feature(id); if (!f) return id; return f.group === 'mai' ? '脉' + f.term : f.term; };
  const anc = (id) => { const a = []; for (let p = (E.feature(id) || {}).parent; p; p = E.feature(p).parent) a.push(p); return a; };
  // 组内显示顺序：上位症状在前，其下位紧随其后
  const ORDERED = new Map();
  for (const g of GROUPS) {
    const seen = new Set();
    const out = [];
    const put = (f) => {
      if (seen.has(f.id)) return;
      seen.add(f.id);
      out.push(f);
      for (const c of f.children) if (E.feature(c).group === g.id) put(E.feature(c));
    };
    const items = g.items.map(([id]) => E.feature(id));
    for (const f of items) if (!(f.parent && E.feature(f.parent).group === g.id)) put(f);
    for (const f of items) put(f);
    ORDERED.set(g.id, out);
  }

  const EXAMPLES = [
    { name: '发热怕风、汗出、头痛、脉浮缓', s: ['fare_wuhan', 'zihan', 'toutong', 'mai_fu', 'mai_huan'] },
    { name: '寒热往来、胸胁苦满、口苦、不想吃饭', s: ['wanglai', 'xiongxie', 'kouku', 'buyushi'] },
    { name: '腹满而吐、下利、时腹自痛、口不渴', s: ['fuman', 'ou', 'xiali', 'shitong', 'buke'] },
  ].map((x) => ({ name: x.name, s: x.s.filter((id) => E.feature(id)) }));

  // ── 状态 ──
  const S = { mode: 'w', sel: new Set(), unk: new Set(), asked: [], book: '', cur: undefined, open: new Set(), all: false, q: '' };
  const opts = () => (S.book ? { book: S.book } : {});
  const groupOf = (id) => E.feature(id).group;
  const inGroup = (g) => [...S.sel].filter((x) => groupOf(x) === g);

  function load(q) {
    S.mode = q.get('m') === 'f' ? 'f' : 'w';
    // 链接可能是手改的：按勾选的同一套规则逐个加入（单选组、上下位、互斥），后出现的为准
    S.sel = new Set();
    for (const id of (q.get('s') || '').split(',')) if (E.feature(id) && !S.sel.has(id)) add(id);
    S.unk = new Set((q.get('u') || '').split(',').filter((x) => E.group(x)));
    for (const g of S.unk) inGroup(g).forEach((x) => S.sel.delete(x));
    S.asked = [...new Set((q.get('a') || '').split(',').filter((x) => E.group(x)))];
    S.book = ['s', 'j'].includes(q.get('b')) ? q.get('b') : '';
    S.cur = undefined;
    S.open = new Set();
    S.all = false;
    S.q = '';
  }
  function save() {
    const p = [];
    if (S.mode === 'f') p.push('m=f');
    if (S.sel.size) p.push('s=' + sorted().join(','));
    if (S.unk.size) p.push('u=' + [...S.unk].join(','));
    if (S.asked.length) p.push('a=' + S.asked.join(','));
    if (S.book) p.push('b=' + S.book);
    const h = '#/bz' + (p.length ? '?' + p.join('&') : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  const sorted = () => [...S.sel].sort((a, b) => FORDER.get(a) - FORDER.get(b));

  // 加入一个症状，并去掉与它冲突的已选项；返回因互斥而取消的项
  function add(id) {
    const f = E.feature(id);
    const off = [];
    if (f.single) for (const x of inGroup(f.group)) { S.sel.delete(x); if (!anc(id).includes(x)) off.push(x); }
    // 选了下位，就不必再留上位；选了上位，表示改用笼统的说法
    for (const a of anc(id)) S.sel.delete(a);
    for (const x of [...S.sel]) if (anc(x).includes(id)) S.sel.delete(x);
    // 互斥的一对（连同各自的下位）
    for (const x of [...S.sel]) if (E.opposed(id, x)) { S.sel.delete(x); off.push(x); }
    S.sel.add(id);
    return off.filter((x) => !E.feature(x).single || groupOf(x) !== f.group);
  }
  // 选或取消一个症状
  function toggle(id) {
    if (S.sel.has(id)) { S.sel.delete(id); return; }
    S.unk.delete(groupOf(id));
    const opp = add(id);
    if (opp.length) toast(`已取消“${opp.map(term).join('、')}”，与“${term(id)}”相反`);
  }

  // ── 向导 ──
  function nextQ() { return E.nextGroup([...S.sel], [...S.unk], S.asked, opts()); }
  function wizCur() { if (S.cur === undefined) S.cur = nextQ(); return S.cur; }
  function wizAct(act, g) {
    if (act === 'next' || act === 'unk') {
      const cur = S.cur;
      if (act === 'unk') { S.unk.add(cur); inGroup(cur).forEach((x) => S.sel.delete(x)); } else S.unk.delete(cur);
      if (!S.asked.includes(cur)) S.asked.push(cur);
      S.cur = nextQ();
    } else if (act === 'back') {
      const i = S.cur ? S.asked.indexOf(S.cur) : -1;
      const j = i === -1 ? S.asked.length - 1 : i - 1;
      if (j >= 0) S.cur = S.asked[j];
    } else if (act === 'goto' && E.group(g)) {
      S.cur = g;
    }
  }
  function answerText(g) {
    if (S.unk.has(g)) return '不清楚';
    const xs = inGroup(g).sort((a, b) => FORDER.get(a) - FORDER.get(b));
    if (xs.length) return xs.map(term).join('、');
    return E.group(g).optional ? '未诊' : '都没有';
  }
  function histHTML() {
    if (!S.asked.length) return '';
    return `<div class="hist" aria-label="已回答">${S.asked.map((g) => `<button type="button" data-wiz="goto" data-g="${g}" class="${g === S.cur ? 'cur' : ''}" title="改这一项"><b>${esc(E.group(g).name)}</b>${esc(answerText(g))}</button>`).join('')}</div>`;
  }
  function symHTML(f) {
    const on = S.sel.has(f.id);
    const implied = !on && [...S.sel].some((x) => anc(x).includes(f.id));
    const child = f.parent && E.feature(f.parent).group === f.group;
    const hide = S.mode === 'f' && S.q && !matchQ(f, S.q);
    return `<button type="button" class="sym${child ? ' child' : ''}${implied ? ' implied' : ''}" data-f="${f.id}" aria-pressed="${on}"${implied ? ' title="所选的下位症状已包含此项"' : ''}${hide ? ' hidden' : ''}><b>${esc(f.term)}</b><small>${esc(f.plain)}</small></button>`;
  }
  function wizHTML() {
    const gid = wizCur();
    if (!gid) return doneHTML();
    const g = E.group(gid);
    const k = S.asked.includes(gid) ? S.asked.indexOf(gid) + 1 : S.asked.length + 1;
    const has = inGroup(gid).length > 0;
    const canBack = S.asked.indexOf(gid) !== 0 && S.asked.length > 0;
    let next;
    if (has) next = '下一问 →';
    else if (g.optional) next = '不会看，跳过 →';
    else next = '都没有 →';
    return `<section class="card wiz" aria-labelledby="wiz-q">
      <div class="wiz-step">第 ${k} 问 · ${esc(g.name)} · ${g.type === 'single' ? '单选' : '可多选'}</div>
      <h2 id="wiz-q">${esc(g.ask)}</h2>
      ${S.unk.has(gid) ? '<p class="note">这一项已标为“不清楚”，选了具体症状就会取消。</p>' : ''}
      <div class="opts">${ORDERED.get(gid).map(symHTML).join('')}</div>
      <div class="wiz-foot">
        ${canBack ? '<button type="button" class="btn ghost" data-wiz="back">← 上一问</button>' : ''}
        <span class="sp"></span>
        ${g.optional ? '' : '<button type="button" class="btn ghost" data-wiz="unk">不清楚，跳过</button>'}
        <button type="button" class="btn primary" data-wiz="next">${next}</button>
      </div>
      ${histHTML()}
    </section>`;
  }
  function doneHTML() {
    const left = GROUPS.filter((g) => !S.asked.includes(g.id) && !S.unk.has(g.id) && !inGroup(g.id).length);
    return `<section class="card wiz wiz-done">
      <div class="wiz-step">已问 ${S.asked.length} 项</div>
      <h2>可以看结果了</h2>
      <p class="ask">剩下的问题已经分不开候选方证。${S.sel.size ? '候选方证在旁边（手机上在下方），点开可以看逐项依据。' : '还没有选任何症状，可以回头补充，或改用自由勾选。'}</p>
      ${left.length ? `<p class="muted" style="margin:0">还有别的症状，可以继续补充：</p><div class="more-groups">${left.map((g) => `<button type="button" class="btn small" data-wiz="goto" data-g="${g.id}">${esc(g.name)}</button>`).join('')}</div>` : ''}
      <div class="wiz-foot">
        ${S.asked.length ? '<button type="button" class="btn ghost" data-wiz="back">← 上一问</button>' : ''}
        <span class="sp"></span>
        <button type="button" class="btn" data-mode="f">改用自由勾选</button>
      </div>
      ${histHTML()}
    </section>`;
  }

  // ── 自由勾选 ──
  function matchQ(f, q) {
    return f.term.includes(q) || f.plain.includes(q) || f.kw.some((k) => k.includes(q) || q.includes(k));
  }
  function freeHTML() {
    let h = `<div class="free-top"><label class="search"><span class="sr">查找症状</span><input type="search" id="bz-q" placeholder="查找症状，如 口苦、心下痞、浮" value="${esc(S.q)}" autocomplete="off"></label></div>`;
    for (const g of GROUPS) {
      const items = ORDERED.get(g.id);
      const vis = !S.q || items.some((f) => matchQ(f, S.q));
      h += `<section class="card grp${S.unk.has(g.id) ? ' unk' : ''}" data-grp="${g.id}"${vis ? '' : ' hidden'}>
        <div class="grp-h"><h3>${esc(g.name)}</h3>${g.type === 'single' ? '<span class="grp-single">单选</span>' : ''}<span class="ask">${esc(g.ask)}</span>
        <label><input type="checkbox" data-unk="${g.id}"${S.unk.has(g.id) ? ' checked' : ''}> 不清楚</label></div>
        <div class="opts">${items.map(symHTML).join('')}</div>
      </section>`;
    }
    h += `<p class="no-hit" id="bz-nohit"${S.q && !GROUPS.some((g) => ORDERED.get(g.id).some((f) => matchQ(f, S.q))) ? '' : ' hidden'}>没有找到“${esc(S.q)}”。可以换个说法，或用更常见的词。</p>`;
    return h;
  }
  function refreshFree() {
    for (const sec of $$('section[data-grp]')) {
      const g = sec.getAttribute('data-grp');
      const items = ORDERED.get(g);
      sec.classList.toggle('unk', S.unk.has(g));
      $('input[data-unk]', sec).checked = S.unk.has(g);
      $('.opts', sec).innerHTML = items.map(symHTML).join('');
      sec.hidden = !!S.q && !items.some((f) => matchQ(f, S.q));
    }
    const nh = $('#bz-nohit');
    if (nh) {
      nh.hidden = !S.q || $$('section[data-grp]').some((s) => !s.hidden);
      nh.textContent = `没有找到“${S.q}”。可以换个说法，或用更常见的词。`;
    }
  }

  // ── 已选 ──
  function selHTML() {
    if (!S.sel.size && !S.unk.size) return '';
    const chips = sorted().map((x) => `<span class="chip">${esc(term(x))}<button type="button" data-rm="${x}" aria-label="去掉${esc(term(x))}">×</button></span>`).join('');
    const unk = [...S.unk].map((g) => `<span class="chip unk">${esc(E.group(g).name)}<button type="button" data-rmu="${g}" aria-label="取消${esc(E.group(g).name)}的不清楚">×</button></span>`).join('');
    return `<div class="card selbar">
      <div class="row"><span class="lab">已选</span>${chips || '<span class="muted">（还没有）</span>'}</div>
      ${unk ? `<div class="row" style="margin-top:6px"><span class="lab">不清楚</span>${unk}</div>` : ''}
    </div>`;
  }

  // ── 候选方证 ──
  function featAbbr(f) {
    return asArr(f).map((x) => `<abbr title="${esc((E.feature(x) || {}).plain || '')}">${esc(term(x))}</abbr>`).join(' 或 ');
  }
  function dots(w) {
    return `<span class="w" title="权重 ${w}（最高 3）" aria-label="权重${w}">${'●'.repeat(w)}<span class="w0">${'●'.repeat(3 - w)}</span></span>`;
  }
  function sec(title, body, small) {
    return `<div class="pd-sec"><h4>${title}${small ? ` <small>${small}</small>` : ''}</h4>${body}</div>`;
  }
  function target(to) {
    const p = E.pattern(to);
    if (p) return `<a class="go" href="#/zheng/${enc(p.id)}">${esc(p.name)} →</a>`;
    const f = E.formula(to);
    if (f) return `<a class="go" href="#/fang/${enc(f.name)}">${esc(f.name)} →</a>`;
    return esc(to);
  }
  function itemLi(it) {
    if (!it.st) return `<li><i class="st" style="color:var(--ink-3)">·</i><span class="t">${featAbbr(it.f)}</span>${dots(it.w)}${cite(it.cite)}</li>`;
    let why = '';
    if (it.st === 'partial') why = `只选了更笼统的“${esc(term(it.via))}”，记一半`;
    else if (it.st === 'contra') why = `与所选的“${it.by.map((x) => esc(term(x))).join('、')}”相反，倒扣`;
    else if (it.st === 'unknown') {
      // 脉象这类可选的组一项没选时，引擎也按“不清楚”算
      const g = E.group((E.feature([].concat(it.f)[0]) || {}).group) || {};
      why = g.optional && !S.unk.has(g.id) ? `${esc(g.name)}没有填，按不清楚记一半` : '这一组不清楚，记一半';
    }
    return `<li class="st-${it.st}"><i class="st" title="${E.STATES[it.st]}">${ICON[it.st]}</i><span class="t">${featAbbr(it.f)}</span>${dots(it.w)}${cite(it.cite)}${why ? `<span class="why">${why}</span>` : ''}</li>`;
  }
  function exLi(x) {
    return `<li class="ex-li"><i class="st">⚠</i><span class="t">${featAbbr(x.f)}</span>${cite(x.cite)}<span class="why">${esc(x.why)}</span></li>`;
  }
  // 方证的完整依据；r 为打分结果时，逐项标出与所选症状的对照
  function patternDetail(p, r) {
    let h = '<div class="pd">';
    h += `<dl class="pd-meta"><dt>病机</dt><dd>${esc(p.bj)}</dd><dt>治法</dt><dd>${esc(p.zf)}</dd></dl>`;
    if (r) {
      h += sec('主症对照', `<ul class="items">${r.items.map(itemLi).join('')}</ul>`, r.set ? `按“${esc(r.set)}”这一型对照` : '');
      if (r.dan) h += `<p class="note">第 101 条：“有柴胡证，但见一证便是，不必悉具。”已见其一，符合程度按此放宽。${cite(101)}</p>`;
      if (r.jian.length) h += sec('兼症（已见）', `<ul class="items">${r.jian.map(itemLi).join('')}</ul>`, '有则加分');
      if (r.extra.length) h += sec('本方证解释不了的所选症状', `<div class="extra-list">${r.extra.map((x) => `<span>${esc(term(x))}</span>`).join('')}</div>`, '会拉低得分，也提示可能另有他证');
      if (r.ex.length) h += sec('禁忌', `<ul class="items">${r.ex.map(exLi).join('')}</ul>`, '所选症状提示本方不宜');
    } else {
      const sets = p.zhus || [{ l: '', z: p.zhu }];
      for (const s of sets) {
        h += sec('主症' + (s.l ? '：' + esc(s.l) : ''), `<ul class="items">${s.z.map(([f, w, c]) => itemLi({ f, w, cite: c })).join('')}</ul>`, sets.length > 1 ? '原文有几种典型表现，辨证时取最契合的一种' : '圆点越多越关键');
      }
      if (p.dan) h += `<p class="note">第 101 条：“有柴胡证，但见一证便是，不必悉具。”往来寒热、胸胁苦满确有其一即可考虑本方。${cite(101)}</p>`;
      if (p.jian && p.jian.length) h += sec('兼症', `<ul class="items">${p.jian.map(([f, w, c]) => itemLi({ f, w, cite: c })).join('')}</ul>`, '有则更支持，没有不影响');
      if (p.ex && p.ex.length) h += sec('禁忌', `<ul class="items">${p.ex.map(([f, why, c]) => exLi({ f, why, cite: c })).join('')}</ul>`, '出现这些情况时原文明言不宜或另有主方');
    }
    if (p.jj && p.jj.length) {
      const jj = r ? r.jj : p.jj.map(([f, c, text, to]) => ({ f, cite: c, text, to }));
      h += sec('加减与变化', `<ul class="items">${jj.map((j) => `<li class="jj-li${j.hit ? ' hit' : ''}">${j.f ? `<span class="t">${featAbbr(j.f)}</span>` : ''}<span>${esc(j.text)}</span>${cite(j.cite)}${j.to ? target(j.to) : ''}</li>`).join('')}</ul>`);
    }
    if (p.bian && p.bian.length) {
      h += sec('鉴别', `<ul class="items">${p.bian.map(([to, t]) => `<li>${target(to)}<span class="why" style="padding-left:0">${esc(t)}</span></li>`).join('')}</ul>`);
    }
    const fm = E.formula(p.fang);
    h += sec('方药', fangBlock(fm), '剂量照录原文，不折算');
    const tiao = p.tiao || [];
    const others = mentions(fm).filter((x) => !tiao.includes(x));
    let yw = `<ul class="arts">${tiao.slice(0, 4).map(artItem).join('')}</ul>`;
    if (tiao.length > 4) yw += `<details class="fold"><summary>其余 ${tiao.length - 4} 条</summary><ul class="arts">${tiao.slice(4).map(artItem).join('')}</ul></details>`;
    if (others.length) yw += `<details class="fold"><summary>原文另有 ${others.length} 处提到${esc(fm.name)}</summary><ul class="arts">${others.map(artItem).join('')}</ul></details>`;
    h += sec('原文', yw);
    const first = (p.zhus ? p.zhus[0].z : p.zhu).map(([f]) => asArr(f)[0]);
    h += `<div class="pd-foot">
      ${r ? `<a class="btn small" href="#/zheng/${enc(p.id)}">方证详情页</a>` : `<a class="btn small primary" href="#/bz?m=f&s=${first.join(',')}">用这组主症试一试</a>`}
      <a class="btn small" href="#/fang/${enc(p.fang)}">方剂：${esc(p.fang)}</a>
    </div>`;
    return h + '</div>';
  }
  A.patternDetail = patternDetail;

  function ljHTML(lj) {
    return `<div class="card lj"><div class="lj-h"><span>六经提纲对照</span><span>只看提纲证，供定位参考</span></div>
      ${lj.map((l) => {
        const pct = Math.round(l.score * 100);
        return `<div class="lj-row"><b>${esc(l.name)}</b><span class="bar zhu"><i style="width:${pct}%"></i></span><span class="pct">${pct}%</span>
          <span class="hits">${esc(l.gist)} ${cite(l.art)} 已见：${l.hit.map((x) => esc(term(x))).join('、')}</span></div>`;
      }).join('')}</div>`;
  }
  function resHTML(r) {
    const p = r.p;
    const open = S.open.has(p.id);
    const pct = Math.round(r.score * 100);
    const items = r.items.map((it) => `<span class="st-${it.st}"><i class="st">${ICON[it.st]}</i>${esc(asArr(it.f).map(term).join('或'))}</span>`).join('');
    return `<li class="res lv-${r.level}${open ? ' open' : ''}">
      <button class="res-sum" type="button" data-open="${esc(p.id)}" aria-expanded="${open}" aria-controls="d-${esc(p.id)}">
        <span class="badge lv-${r.level}">${E.LEVELS[r.level]}</span>
        <span class="res-name">${esc(p.name)}<small>${BOOK_SHORT[p.book]} · ${esc(p.group)}</small></span>
        <span class="res-score" title="符合程度"><span class="bar"><i style="width:${pct}%"></i></span>${pct}</span>
        <span class="res-line">${esc(p.label)}${r.ex.length ? '　<b style="color:var(--zhu)">⚠ 有禁忌</b>' : ''}${r.set ? `　<small class="muted">${esc(r.set)}</small>` : ''}</span>
        <span class="res-items">${items}</span>
      </button>
      <div id="d-${esc(p.id)}"${open ? '' : ' hidden'}>${open ? patternDetail(p, r) : ''}</div>
    </li>`;
  }
  function emptyHTML() {
    return `<div class="card empty">
      <h3>候选方证会显示在这里</h3>
      <p>回答向导的问题，或直接勾选症状，候选方证随时更新。点开每一个，可以看到哪些主症具备、哪些相反、原文怎么说。</p>
      <p class="muted" style="margin:0">先看看例子：</p>
      <div class="examples">${EXAMPLES.map((x, i) => `<button type="button" class="btn small" data-ex="${i}">${esc(x.name)}</button>`).join('')}</div>
    </div>`;
  }
  let lastCount = 0;
  function resultsHTML() {
    if (!S.sel.size) { lastCount = 0; return emptyHTML(); }
    const sel = [...S.sel];
    const unk = [...S.unk];
    const res = E.score(sel, unk, opts());
    const lj = E.liujing(sel, unk).filter((x) => x.score > 0).slice(0, 3);
    const n = { qihe: 0, jinsi: 0, cankao: 0 };
    res.forEach((r) => { n[r.level]++; });
    lastCount = res.length;
    const shown = S.all ? res : res.slice(0, 8);
    let h = `<div class="res-head"><h2>候选方证</h2><span class="res-count">${['qihe', 'jinsi', 'cankao'].filter((k) => n[k]).map((k) => E.LEVELS[k] + ' ' + n[k]).join(' · ') || '暂无'}</span></div>`;
    if (S.sel.size < 3) h += `<p class="note">目前只有 ${S.sel.size} 个症状，排序还不稳定；多回答几个问题再看。</p>`;
    if (lj.length) h += ljHTML(lj);
    if (!res.length) {
      h += `<div class="card empty"><h3>还没有够得上“参考”的方证</h3><p style="margin:0">再补充几个主要症状试试，比如寒热、汗、口渴、大小便和脉象。</p></div>`;
    } else {
      h += `<ol class="res-list">${shown.map(resHTML).join('')}</ol>`;
      if (res.length > shown.length) h += `<div class="res-more"><button type="button" class="btn small" data-more>再显示 ${res.length - shown.length} 个</button></div>`;
    }
    h += '<p class="disclaimer">对照结果只反映所选症状与原文方证的吻合程度，不是诊断。原文辨证远比勾选细致，请勿据此自行用药。</p>';
    return h;
  }

  // ── 渲染 ──
  function renderTools() {
    $$('[data-mode]', $('.bz-tools')).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === S.mode)));
    $$('[data-book]', $('.bz-tools')).forEach((b) => b.setAttribute('aria-pressed', String(b.getAttribute('data-book') === S.book)));
  }
  function renderRes() {
    $('#bz-res').innerHTML = resultsHTML();
    const fb = $('#float-res');
    fb.textContent = S.sel.size ? `看候选（${lastCount}）↓` : '看候选 ↓';
  }
  function renderInput() {
    $('#bz-input').innerHTML = S.mode === 'w' ? wizHTML() : freeHTML();
  }
  function renderAll() {
    renderTools();
    $('#bz-sel').innerHTML = selHTML();
    renderInput();
    renderRes();
    save();
  }
  // 勾选后：只刷新需要的部分，保留滚动位置和焦点
  function afterPick(focusId) {
    $('#bz-sel').innerHTML = selHTML();
    if (S.mode === 'f') refreshFree(); else renderInput();
    renderRes();
    save();
    if (focusId) {
      const b = $(`.sym[data-f="${focusId}"]`);
      if (b) b.focus({ preventScroll: true });
    }
  }

  function onClick(e) {
    const t = e.target;
    let b;
    if ((b = t.closest('.sym[data-f]'))) { toggle(b.getAttribute('data-f')); afterPick(b.getAttribute('data-f')); return; }
    if ((b = t.closest('[data-wiz]'))) {
      wizAct(b.getAttribute('data-wiz'), b.getAttribute('data-g'));
      renderAll();
      const card = $('#bz-input .wiz');
      if (card && card.getBoundingClientRect().top < 70) card.scrollIntoView({ block: 'start', behavior: 'smooth' });
      const h = $('#wiz-q') || $('.wiz-done h2');
      if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
      return;
    }
    if ((b = t.closest('[data-mode]'))) {
      S.mode = b.getAttribute('data-mode');
      if (S.mode === 'w' && !S.asked.includes(S.cur)) S.cur = undefined;
      renderAll();
      return;
    }
    if ((b = t.closest('[data-book]'))) { S.book = b.getAttribute('data-book'); if (S.mode === 'w' && !S.asked.includes(S.cur)) S.cur = undefined; renderAll(); return; }
    if ((b = t.closest('[data-rm]'))) { S.sel.delete(b.getAttribute('data-rm')); afterPick(); return; }
    if ((b = t.closest('[data-rmu]'))) { S.unk.delete(b.getAttribute('data-rmu')); afterPick(); return; }
    if ((b = t.closest('[data-open]'))) {
      const id = b.getAttribute('data-open');
      if (S.open.has(id)) S.open.delete(id); else S.open.add(id);
      const li = b.parentElement;
      const open = S.open.has(id);
      const d = li.lastElementChild;
      li.classList.toggle('open', open);
      b.setAttribute('aria-expanded', String(open));
      if (open && !d.innerHTML) {
        const r = E.score([...S.sel], [...S.unk], Object.assign({ all: true }, opts())).find((x) => x.id === id);
        d.innerHTML = r ? patternDetail(r.p, r) : '';
      }
      d.hidden = !open;
      return;
    }
    if (t.closest('[data-more]')) { S.all = true; renderRes(); return; }
    if ((b = t.closest('[data-ex]'))) {
      const x = EXAMPLES[Number(b.getAttribute('data-ex'))];
      S.sel = new Set(x.s);
      S.unk = new Set();
      S.asked = [];
      S.cur = undefined;
      S.open = new Set();
      renderAll();
      return;
    }
    if (t.closest('[data-act="reset"]')) {
      clearTimeout(qTimer);
      S.sel.clear(); S.unk.clear(); S.asked = []; S.cur = undefined; S.open.clear(); S.all = false; S.q = '';
      renderAll();
      toast('已清空');
      return;
    }
    if (t.closest('#float-res')) { $('#bz-side').scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }
  function onChange(e) {
    const c = e.target.closest('input[data-unk]');
    if (!c) return;
    const g = c.getAttribute('data-unk');
    if (c.checked) { S.unk.add(g); inGroup(g).forEach((x) => S.sel.delete(x)); } else S.unk.delete(g);
    afterPick();
  }
  let qTimer = 0;
  function onInput(e) {
    if (e.target.id !== 'bz-q') return;
    const inp = e.target;
    clearTimeout(qTimer);
    // 输入框已被重绘或页面已离开时不再生效
    qTimer = setTimeout(() => { if (inp.isConnected) { S.q = inp.value.trim(); refreshFree(); } }, 120);
  }

  route('bz', (main, args, q) => {
    load(q);
    // 事件挂在页面自己的容器上，离开本页时随容器一起移除
    const root = document.createElement('div');
    main.append(root);
    root.innerHTML = `
      <div class="page-title"><h1>辨证</h1><p>向导按问诊次序一问一答；熟悉症状可以直接勾选。候选方证随时更新，点开可看逐项依据和原文。</p></div>
      <div class="bz-tools">
        <div class="seg" role="group" aria-label="输入方式"><button type="button" data-mode="w">向导</button><button type="button" data-mode="f">自由勾选</button></div>
        <div class="seg" role="group" aria-label="对照范围"><button type="button" data-book="">两书</button><button type="button" data-book="s">伤寒论</button><button type="button" data-book="j">金匮要略</button></div>
        <span class="grow"></span>
        <a class="btn small ghost" href="#/zheng">浏览全部方证</a>
        <button type="button" class="btn small ghost" data-act="reset">清空重来</button>
      </div>
      <div class="bz-grid">
        <div class="bz-main" id="bz-input"></div>
        <aside class="bz-side" id="bz-side" aria-label="已选症状与候选方证"><div id="bz-sel"></div><div id="bz-res"></div></aside>
      </div>
      <button class="btn primary float-res" id="float-res" type="button">看候选 ↓</button>`;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', onInput);
    const fb = $('#float-res');
    let io = null;
    if ('IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => { fb.style.visibility = es[0].isIntersecting ? 'hidden' : ''; });
      io.observe($('#bz-res'));
    }
    renderAll();
    return {
      title: '辨证',
      // 示例链接等改变了参数时整页重绘；自己写入的地址不触发
      update: () => false,
      dispose() { clearTimeout(qTimer); if (io) io.disconnect(); },
    };
  });

  // ── 方证详情与索引 ──
  route('zheng', (main, args) => {
    if (!args[0]) {
      let h = '<div class="page-title"><h1>全部方证</h1><p>按书和篇章排列。点开可以看主症、禁忌、加减、鉴别与原文。</p></div>';
      for (const b of ['s', 'j']) {
        const groups = new Map();
        for (const p of E.patterns) if (p.book === b) { if (!groups.has(p.group)) groups.set(p.group, []); groups.get(p.group).push(p); }
        h += `<h2 class="sec-h" style="margin-top:26px">${BOOK[b]} <small>${[...groups.values()].reduce((a, x) => a + x.length, 0)} 个</small></h2>`;
        for (const [g, ps] of groups) {
          h += `<section class="cat"><h2>${esc(g)} <small class="muted">${ps.length}</small></h2><div class="fang-grid">${ps.map((p) => `<a class="card fang-card" href="#/zheng/${enc(p.id)}"><b>${esc(p.name)}</b><p>${esc(p.label)}</p></a>`).join('')}</div></section>`;
        }
      }
      main.innerHTML = h;
      return { title: '全部方证' };
    }
    const p = E.pattern(args[0]);
    if (!p) {
      main.innerHTML = '<div class="page-title"><h1>没有这个方证</h1><p><a href="#/zheng">看全部方证</a></p></div>';
      return { title: '未找到' };
    }
    main.innerHTML = `<a class="back" href="#/zheng">← 全部方证</a>
      <div class="page-title"><h1>${esc(p.name)}</h1><p>${srcTags(p.book)} ${esc(p.group)} · ${esc(p.label)}</p></div>
      <div class="card">${patternDetail(p, null)}</div>`;
    return { title: p.name };
  });
})();
