// 页面框架：路由、通用部件（出处、原文、方剂）、弹出原文、深浅色切换，以及首页、说明页。
// 各页面在 page-*.js 里用 App.route(名称, 渲染函数) 注册；渲染函数返回 { title, keepScroll, update }。
(function () {
  'use strict';
  const W = window;
  const E = W.BZ.createEngine(W);

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);
  const enc = encodeURIComponent;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const asArr = (x) => (Array.isArray(x) ? x : [x]);
  const BOOK = { s: '伤寒论', j: '金匮要略' };
  const BOOK_SHORT = { s: '伤寒', j: '金匮' };
  const CN = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  const cnNum = (n) => (n <= 10 ? CN[n] : n < 20 ? '十' + CN[n - 10] : CN[Math.floor(n / 10)] + '十' + CN[n % 10]);

  // ── 原文索引 ──
  const SHL = new Map(W.TEXT_SHL.articles.map((a) => [a.n, a]));
  const JG = new Map();
  for (const c of W.TEXT_JG.chapters) for (const p of c.paras) JG.set(p.id, Object.assign({ chNo: c.no, chName: c.name }, p));
  const SHL_FANG = new Map();   // 条文号 → 其后所附的方
  const PREP = new Map();       // 方名 → 伤寒论方后注
  const baseName = (n) => n.replace(/方?（[^）]*）$/, '').replace(/方$/, '');
  for (const f of W.TEXT_SHL.formulas) {
    if (!SHL_FANG.has(f.after)) SHL_FANG.set(f.after, []);
    SHL_FANG.get(f.after).push(f);
    const k = baseName(f.name);
    if (!PREP.has(k)) PREP.set(k, f);
  }
  function shlPrep(fm) {
    if (!fm || !fm.src.includes('s')) return null;
    for (const n of [fm.name, ...fm.alias]) if (PREP.has(n)) return PREP.get(n);
    return null;
  }
  // 金匮方的方后注：先取《金匮要略》，缺的据《金匮要略方论》补（ed: 'fl'），由 tools/build_text.py 整理；
  // 取自附方的不挂条文，fu 是所在的篇
  const JG_PREP = new Map((W.TEXT_JG.formulas || []).map((f) => [f.name, f]));
  const JG_CH = new Map(W.TEXT_JG.chapters.map((c) => [c.no, c.name]));
  // 方后注：伤寒方（含两书都载的）取宋本，只见于金匮的取金匮底本
  function fangPrep(fm) {
    if (!fm) return null;
    return fm.src.includes('s') ? shlPrep(fm) : JG_PREP.get(fm.name) || null;
  }
  const FORMS = [...new Set(E.formulas.map((r) => E.formula(r[0])))];

  // ── 出处 ──
  //   数字：伤寒论条文号；'2.11'：金匮要略第 2 篇第 11 条；'f:方名'：方后注；0：推断
  function citeOf(c) {
    if (!c) return { kind: 'infer' };
    if (typeof c === 'number') {
      return { kind: 's', label: '第' + c + '条', href: '#/text/shl/' + c, title: '《伤寒论》第' + c + '条', text: (SHL.get(c) || {}).text || '' };
    }
    if (String(c).startsWith('f:')) {
      const fm = E.formula(c.slice(2));
      const pr = fangPrep(fm);
      return { kind: 'f', label: '方后注', href: '#/fang/' + enc(fm ? fm.name : c.slice(2)), title: c.slice(2) + ' 方后注', text: pr ? pr.prep : (fm && fm.prep) || '' };
    }
    const p = JG.get(c);
    const k = String(c).split('.')[1];
    return { kind: 'j', label: '金匮' + c, href: '#/text/jg/' + c, title: '《金匮要略》' + (p ? p.chName + '第' + cnNum(p.chNo) : '') + ' 第' + k + '条', text: p ? p.text : '' };
  }
  function cite(c) {
    const x = citeOf(c);
    if (x.kind === 'infer') return '<span class="cite infer" title="原文没有明说，据方义或前后文推断">推断</span>';
    return `<a class="cite" href="${x.href}" data-cite="${esc(c)}" title="${esc(x.title)}">${esc(x.label)}</a>`;
  }

  // ── 原文里的方名加链接 ──
  const MATCHERS = {};
  const matcher = (book) => MATCHERS[book] || (MATCHERS[book] = E.formulaMatcher(book));
  function linkFang(text, book) {
    const m = matcher(book);
    m.re.lastIndex = 0;
    let out = '';
    let last = 0;
    let r;
    while ((r = m.re.exec(text))) {
      const f = m.map.get(r[0]);
      out += esc(text.slice(last, r.index)) + `<a class="fn" href="#/fang/${enc(f.name)}">${esc(r[0])}</a>`;
      last = r.index + r[0].length;
    }
    return out + esc(text.slice(last));
  }
  // 原文中提到某方的所有条文
  let MENTIONS = null;
  function mentions(fm) {
    if (!MENTIONS) {
      MENTIONS = new Map();
      const scan = (book, items) => {
        const m = matcher(book);
        for (const [ref, text] of items) {
          m.re.lastIndex = 0;
          let r;
          while ((r = m.re.exec(text))) {
            const name = m.map.get(r[0]).name;
            if (!MENTIONS.has(name)) MENTIONS.set(name, []);
            const l = MENTIONS.get(name);
            if (!l.includes(ref)) l.push(ref);
          }
        }
      };
      scan('s', [...SHL.values()].map((a) => [a.n, a.text]));
      scan('j', [...JG.values()].map((p) => [p.id, p.text]));
    }
    return fm ? MENTIONS.get(fm.name) || [] : [];
  }
  function artItem(ref) {
    const x = citeOf(ref);
    return `<li>${cite(ref)}<span class="yw">${linkFang(x.text, x.kind === 'j' ? 'j' : 's')}</span></li>`;
  }

  // ── 方剂 ──
  const TOX = Object.keys(W.HERB_NOTES || {});
  const FANG_NAMES = [...new Set(E.formulas.flatMap((r) => [r[0], ...((r[4] && r[4].a) || [])]))];
  // 方后注里加用、组成里没有的毒药，如越婢汤“恶风者加附子一枚”、大陷胸丸“别捣甘遂末一钱匕”。
  // 只认“加、内、纳、捣”之后的药名；谈别的方的句子不算（生姜泻心汤“附子泻心汤，本云：加附子”），
  // 比喻、煮法里提到的也不算（茵陈蒿汤“尿如皂荚汁状”，桂枝加葛根汤“先煮麻黄”）。
  function prepTox(fm, prep) {
    if (!fm || !prep) return [];
    const own = [fm.name, ...fm.alias];
    const hit = new Set();
    for (const cl of prep.split(/[。；\n]/)) {
      const rest = own.reduce((s, n) => s.split(n).join(''), cl);
      if (FANG_NAMES.some((n) => rest.includes(n))) continue;
      const v = rest.search(/[加内纳捣]/);
      if (v >= 0) for (const k of TOX) if (rest.slice(v).includes(k)) hit.add(k);
    }
    return TOX.filter((k) => hit.has(k) && !fm.herbs.includes(k));
  }
  // 古今药名：只列名称不同、容易误解的
  const GLOSSARY = [
    ['川芎', '原文作“芎藭”，今通称川芎'],
    ['薯蓣', '即山药'],
    ['栝蒌实', '即瓜蒌'],
    ['栝蒌根', '即天花粉'],
    ['䗪虫', '即土鳖虫'],
    ['萎蕤', '即玉竹'],
    ['胶饴', '即饴糖'],
    ['香豉', '即淡豆豉，原文也单称“豉”'],
    ['柏皮', '即黄柏'],
    ['牡丹', '即牡丹皮'],
    ['麻子仁', '即火麻仁，原文也作“麻仁”'],
    ['代赭', '即代赭石'],
    ['灶中黄土', '即伏龙肝'],
    ['生梓白皮', '梓树的根皮'],
    ['甘李根白皮', '李树的根皮'],
    ['干苏叶', '即紫苏叶'],
    ['生葛', '新鲜的葛根'],
    ['瓜子', '大黄牡丹汤所用，一般认为是冬瓜子'],
    ['通草', '汉代的“通草”一般认为即今天的木通，与今天叫“通草”的药不是一种'],
    ['连轺', '原文自注“连翘根是”，今多以连翘代用'],
    ['芍药', '汉代不分赤芍、白芍'],
    ['白酒', '指米酒一类的发酵酒，不是今天的蒸馏白酒'],
    ['清酒', '滤清的米酒'],
    ['苦酒', '即醋'],
  ];
  const DOSE_NOTE = '剂量照录原文的汉代计量（斤、两、升、枚等）。汉代一两合今天多少克历来说法不一，从约 3 克到约 15.6 克都有，所以本站不作折算。用药须遵医嘱。';
  function srcTags(src) {
    return (src.includes('s') ? '<span class="tag s">伤寒</span> ' : '') + (src.includes('j') ? '<span class="tag j">金匮</span>' : '');
  }
  function herbList(fm) {
    return fm.herbs.split(' ').filter(Boolean);
  }
  function fangBlock(fm, opts) {
    if (!fm) return '';
    opts = opts || {};
    const toxHit = new Set();
    const herbs = herbList(fm).map((h) => {
      const tox = TOX.filter((k) => h.includes(k));
      tox.forEach((k) => toxHit.add(k));
      const i = h.indexOf('（');
      const main = i >= 0 ? h.slice(0, i) : h;
      const paren = i >= 0 ? h.slice(i) : '';
      const title = tox.length ? ` title="${esc(tox.map((k) => k + '：' + W.HERB_NOTES[k]).join('\n'))}"` : '';
      return `<span class="herb${tox.length ? ' tox' : ''}"${title}>${esc(main)}${paren ? `<i>${esc(paren)}</i>` : ''}</span>`;
    }).join('');
    const pr = fangPrep(fm);
    const prep = pr ? pr.prep : fm.prep;
    const name = opts.link === false ? `<b>${esc(fm.name)}</b>` : `<a href="#/fang/${enc(fm.name)}">${esc(fm.name)}</a>`;
    let h = `<div class="fang"><div class="fang-h">${name} ${srcTags(fm.src)}${fm.alias.length ? ` <small>又作 ${esc(fm.alias.join('、'))}</small>` : ''}</div>`;
    h += `<div class="herbs">${herbs}</div>`;
    if (prep) {
      // 出处：所附条文，或附方所在的篇；取自《金匮要略方论》的另行注明
      let src = '';
      if (pr && pr.after) src += ' ' + cite(pr.after);
      if (pr && pr.fu) src += ` <small class="muted">见第${cnNum(pr.fu)}篇（${esc(JG_CH.get(pr.fu) || '')}）附方</small>`;
      if (pr && pr.ed === 'fl') src += ' <small class="muted">据《金匮要略方论》</small>';
      h += `<p class="prep"><b>${pr ? '方后注' : '煎服'}</b>　${esc(prep)}${src}</p>`;
    }
    if (fm.note) h += `<p class="prep"><b>附注</b>　${esc(fm.note)}</p>`;
    // 组成里的毒药在前；方后注加用的随后，注明出处，不当作组成
    const tox = [...[...toxHit].map((k) => [k, '']), ...prepTox(fm, prep).map((k) => [k, '（见方后注）'])];
    if (tox.length) h += `<ul class="tox-notes">${tox.map(([k, why]) => `<li><b>${esc(k)}</b>${why}：${esc(W.HERB_NOTES[k])}</li>`).join('')}</ul>`;
    return h + '</div>';
  }
  function glossaryFor(fm) {
    const text = fm ? fm.herbs + (fangPrep(fm) || {}).prep + fm.prep : null;
    const rows = GLOSSARY.filter(([k]) => !text || text.includes(k));
    if (!rows.length) return '';
    return `<dl class="glossary">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  }

  // ── 弹出原文 ──
  const pop = $('#pop');
  let popFor = null;
  function hidePop() {
    if (pop.hidden) return;
    pop.hidden = true;
    popFor = null;
  }
  function showPop(anchor, c) {
    const x = citeOf(c);
    pop.innerHTML = `<div class="pop-h"><span>${esc(x.title)}</span><button class="pop-x" type="button" aria-label="关闭">×</button></div>
      <div class="yw">${x.text ? linkFang(x.text, x.kind === 'j' ? 'j' : 's') : '（底本此处无文字）'}</div>
      <div class="pop-f"><a href="${x.href}">${x.kind === 'f' ? '查看方剂 →' : '在原文中查看上下文 →'}</a></div>`;
    pop.hidden = false;
    pop.style.left = '0px';
    pop.style.top = '0px';
    const r = anchor.getBoundingClientRect();
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const left = Math.min(Math.max(12, r.left - 8), window.innerWidth - pw - 12);
    let top = r.bottom + 8;
    if (top + ph > window.innerHeight - 12) top = Math.max(12, r.top - ph - 8);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    popFor = anchor;
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.cite[data-cite]');
    if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      if (popFor === a) { hidePop(); return; }
      const raw = a.getAttribute('data-cite');
      showPop(a, /^\d+$/.test(raw) ? Number(raw) : raw);
      return;
    }
    if (e.target.closest('.pop-x') || (!pop.hidden && !e.target.closest('#pop'))) hidePop();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      const back = popFor;
      hidePop();
      if (back) back.focus();
    }
  });
  document.addEventListener('scroll', (e) => {
    if (!pop.hidden && !(e.target instanceof Element && e.target.closest('#pop'))) hidePop();
  }, true);
  window.addEventListener('resize', hidePop);

  // ── 提示 ──
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
  }

  // ── 深浅色 ──
  const themeBtn = $('#theme-btn');
  const darkMQ = W.matchMedia ? W.matchMedia('(prefers-color-scheme: dark)') : { matches: false };
  const theme = () => document.documentElement.getAttribute('data-theme') || (darkMQ.matches ? 'dark' : 'light');
  function themeIcon() {
    const dark = theme() === 'dark';
    themeBtn.textContent = dark ? '☀' : '☾';
    themeBtn.title = dark ? '换成浅色' : '换成深色';
  }
  themeBtn.addEventListener('click', () => {
    const t = theme() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('theme', t); } catch (err) { /* 无痕模式等不能存，忽略 */ }
    themeIcon();
  });
  if (darkMQ.addEventListener) darkMQ.addEventListener('change', themeIcon);
  themeIcon();

  // ── 路由 ──
  const ROUTES = {};
  const NAV_OF = { zheng: 'bz' };
  let current = null;
  function route(name, fn) { ROUTES[name] = fn; }
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const qi = h.indexOf('?');
    const path = qi >= 0 ? h.slice(0, qi) : h;
    const parts = path.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch (err) { return s; } });
    return { name: parts[0] || '', args: parts.slice(1), q: new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '') };
  }
  function setNav(name) {
    const n = NAV_OF[name] || name;
    $$('.nav a').forEach((a) => {
      const on = a.getAttribute('data-nav') === n;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }
  function render(fromNav) {
    hidePop();
    const { name, args, q } = parseHash();
    if (current && current.name === name && current.update && current.update(args, q)) { setNav(name); return; }
    // 离开旧页：取消它未执行的定时器等
    if (current && current.dispose) current.dispose();
    const main = $('#main');
    main.innerHTML = '';
    const fn = ROUTES[name] || ROUTES['404'];
    const page = fn(main, args, q) || {};
    current = { name, update: page.update, dispose: page.dispose };
    setNav(name);
    document.title = (page.title ? page.title + ' · ' : '') + '经方辨证';
    if (!page.keepScroll) window.scrollTo(0, 0);
    if (fromNav) main.focus({ preventScroll: true });
  }
  window.addEventListener('hashchange', () => render(true));

  // ── 首页 ──
  route('', (main) => {
    const nS = E.patterns.filter((p) => p.book === 's').length;
    const nJ = E.patterns.length - nS;
    main.innerHTML = `
      <section class="hero">
        <div>
          <h1>经方辨证</h1>
          <p class="lead">把症状对照到《伤寒论》《金匮要略》的方证上：哪些主症具备、哪些相反、原文有没有说不宜，每一项都注明出自哪一条。</p>
          <div class="btn-row">
            <a class="btn primary" href="#/bz">按向导一步步问</a>
            <a class="btn" href="#/bz?m=f">自己勾选症状</a>
          </div>
        </div>
        <div class="hero-quote" aria-hidden="true"><span>观其脉证</span><span>知犯何逆</span><span>随证治之</span><small>伤寒论·第十六条</small></div>
      </section>
      <div class="stats">
        <div><b>${E.patterns.length}</b>个方证</div>
        <div><b>${FORMS.length}</b>首方剂</div>
        <div><b>${SHL.size}</b>条伤寒论原文</div>
        <div><b>${JG.size}</b>条金匮要略原文</div>
      </div>
      <div class="entries">
        <a class="card entry" href="#/bz"><span class="k">辨</span><h3>辨证</h3><p>向导按“一问寒热二问汗”的次序提问，候选方证随答随变；熟悉症状也可以直接勾选。</p></a>
        <a class="card entry" href="#/fang"><span class="k">方</span><h3>方剂</h3><p>${FORMS.length} 首方的组成、剂量和煎服法照录原文，有毒药物单独提示。</p></a>
        <a class="card entry" href="#/text"><span class="k">文</span><h3>原文</h3><p>宋本《伤寒论》${SHL.size} 条与《金匮要略》前二十二篇，方名可以点开，全文可检索。</p></a>
        <a class="card entry" href="#/yunqi"><span class="k">运</span><h3>五运六气</h3><p>按年份推算岁运、司天在泉和六步主客气，附《素问》相关原文。</p></a>
      </div>
      <section class="card pad">
        <h2 class="sec-h">怎样对照</h2>
        <div class="how">
          <div><h3>主症按轻重计分</h3><p>每个方证的主症都从原文整理而来，按关键程度分三档权重。具备记满分，只说得出笼统的上位症状记一半，标了“不清楚”的也记一半。</p></div>
          <div><h3>相反与禁忌会扣分</h3><p>所选症状与方证要求相反（如方证要汗出、所选是无汗），或原文明言不可与（如第 16 条“脉浮紧，发热汗不出者，不可与之”），都会扣分并列出原因。</p></div>
          <div><h3>每一项都有出处</h3><p>主症、禁忌、加减都标出条文号，点一下即可看原文。原文没有明说、据方义推断的，标为“推断”。</p></div>
        </div>
        <p class="disclaimer">共收方证 ${E.patterns.length} 个（伤寒论 ${nS}、金匮要略 ${nJ}）。本站是学习经典的工具，辨证结果只是对照原文的参考，不能代替医生面诊，切勿据此自行用药。</p>
      </section>`;
    return { title: '' };
  });

  // ── 说明 ──
  route('about', (main) => {
    const S = W.TEXT_SHL.source;
    const J = W.TEXT_JG.source;
    const F = W.TEXT_JG.fanglun;
    main.innerHTML = `
      <div class="page-title"><h1>说明</h1><p>这个网站是怎样把症状和方证联系起来的，以及原文和数据的来源。</p></div>
      <div class="prose">
        <h2>辨证怎样计分</h2>
        <p>每个方证都据原文整理出<b>主症</b>（权重 1～3，越大越关键）、<b>兼症</b>（有则加分，没有不扣分）、<b>禁忌</b>（原文明言不宜或另有主方的情况）和<b>加减</b>。有的方证在原文里有几种典型表现（如白虎加人参汤），会逐一对照，取最契合的一种。</p>
        <table>
          <tr><th>主症状态</th><th>计分</th><th>说明</th></tr>
          <tr><td>✓ 具备</td><td>满分</td><td>选了这个症状，或选了比它更具体的症状（选“下利清谷”即具备“下利”）</td></tr>
          <tr><td>◐ 部分具备</td><td>一半</td><td>只选了更笼统的上位症状（方证要“大渴引饮”，只选了“口渴”）</td></tr>
          <tr><td>? 不清楚</td><td>一半</td><td>这一组标了“不清楚”；脉象一项都没选时也按不清楚算</td></tr>
          <tr><td>○ 未见</td><td>零</td><td>没有选</td></tr>
          <tr><td>✕ 相反</td><td>倒扣一半</td><td>同组单选项选了别的（要汗出却选了无汗），或选了互斥的另一项（脉浮与脉沉）</td></tr>
        </table>
        <p><b>符合程度</b> = 得分合计 ÷ 权重合计。所选症状里本方证解释不了的，每多一个都会稀释得分（方证越小，稀释越明显）；每出现一个禁忌症状再扣 0.35。</p>
        <p><b>等级</b>：契合（得分 ≥ 0.75，至少两项主症具备，没有相反和禁忌，最关键的主症都具备）；近似（≥ 0.5）；参考（≥ 0.25）。更低的不列出。</p>
        <p><b>但见一证</b>：第 101 条“伤寒中风，有柴胡证，但见一证便是，不必悉具”。小柴胡汤证只要往来寒热或胸胁苦满确有其一、又没有相反症状，符合程度会相应放宽；若已有心下急等指向大柴胡汤的症状则不适用。</p>
        <h3>向导怎样提问</h3>
        <p>先问寒热、再问汗（“一问寒热二问汗”），之后每一步挑最能把当前候选方证区分开的一组来问。候选已经分得开时，向导会提示可以看结果，也可以继续补充。</p>
        <h3>它不能做什么</h3>
        <p>原文的辨证远比症状勾选细致：同一个症状的轻重缓急、病程先后、误治经过、舌脉的细微差别，都会改变结论。本站只是把原文的线索整理出来对照，<b>不能代替医生面诊，切勿据此自行用药</b>。</p>

        <h2>原文与数据来源</h2>
        <ul>
          <li>《伤寒论》：${esc(S.site)}《${esc(S.title)}》，${esc(W.TEXT_SHL.edition)}，<a href="${esc(S.url)}" rel="noopener">修订版本 ${esc(S.revid)}</a>。</li>
          <li>《金匮要略》：${esc(J.site)}《${esc(J.title)}》，<a href="${esc(J.url)}" rel="noopener">修订版本 ${esc(J.revid)}</a>；方剂组成另参${esc(F.site)}《${esc(F.title)}》（<a href="${esc(F.url)}" rel="noopener">修订版本 ${esc(F.revid)}</a>）互校，前一本缺的方后注也据它补上。</li>
          <li>五运六气所引《素问》：维基文库《黃帝內經·素問》，逐句核对。</li>
        </ul>
        <p>以上原文依 <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans" rel="noopener">知识共享 署名—相同方式共享 4.0（CC BY-SA 4.0）</a> 使用，已由繁体转为简体，并按通行本改正了个别明显的笔误（方剂组成的改动在相应方剂的附注里说明，方后注的改动列在 tools/build_text.py 的勘误表里）。据原文整理的方证、方剂数据同样依 CC BY-SA 4.0 提供。</p>

        <h2>剂量与药名</h2>
        <p>${esc(DOSE_NOTE)}</p>
        <p>部分药名与今名不同：</p>
        ${glossaryFor(null)}
        <p>有毒或需慎用的药，在方剂里以 ⚠ 标出并附说明。</p>

        <h2>五运六气</h2>
        <p>岁运按年干（甲己土、乙庚金、丙辛水、丁壬木、戊癸火，阳干太过、阴干不及），司天在泉按年支；客气按三阴三阳之序轮转，司天为三之气、在泉为终之气；运气年从大寒开始。节气日期取近似值，前后可差一天。</p>
        <p>新版改正了旧版的几处错误：六步客气表此前排成了另一年的次序；“五运详述”一直显示不出经文；几段引文的篇名标错，少阳、阳明、太阳、厥阴司天与太阴在泉的引文混入了原文没有的句子；出生在大寒以前的日期应属上一个运气年；上下半年此前按 4～8 月粗分，现按气步以大暑为界；岁运太过之年的先天倾向，此前也写成“某脏偏弱”。</p>
        <p>五运六气的体质、疾病和气候推演属于传统学说，仅供了解，不作诊疗依据，也不能代替气象预报。</p>
      </div>`;
    return { title: '说明' };
  });

  route('404', (main) => {
    main.innerHTML = '<div class="page-title"><h1>没有这个页面</h1><p><a href="#/">回到首页</a></p></div>';
    return { title: '未找到' };
  });

  W.App = {
    E, esc, enc, $, $$, asArr, BOOK, BOOK_SHORT, cnNum, SHL, JG, SHL_FANG, FORMS, GLOSSARY, DOSE_NOTE,
    citeOf, cite, linkFang, mentions, artItem, srcTags, fangBlock, glossaryFor, shlPrep, fangPrep, prepTox, toast, route,
  };
  document.addEventListener('DOMContentLoaded', () => render(false));
})();
