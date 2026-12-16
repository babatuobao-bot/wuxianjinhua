// 方剂页（#/fang、#/fang/方名）与原文页（#/text/shl[/条文号]、#/text/jg[/段落号]）。
(function () {
  'use strict';
  const A = window.App;
  const { E, esc, enc, $, $$, BOOK, BOOK_SHORT, cnNum, SHL, SHL_FANG, FORMS, DOSE_NOTE, cite, linkFang, mentions, artItem, srcTags, fangBlock, glossaryFor, toast, route } = A;

  // ── 方剂 ──
  const herbNames = (fm) => fm.herbs.replace(/（[^）]*）/g, '').split(' ').filter(Boolean).join('、');
  function fangList(main, q) {
    const book = ['s', 'j'].includes(q.get('b')) ? q.get('b') : '';
    const cats = new Map();
    for (const f of FORMS) {
      if (!cats.has(f.cat)) cats.set(f.cat, []);
      cats.get(f.cat).push(f);
    }
    const isShl = (list) => list.some((f) => f.src.includes('s'));
    let h = `<div class="page-title"><h1>方剂</h1><p>共 ${FORMS.length} 首。伤寒论方按类方排列，金匮要略方按篇排列。</p></div>
      <div class="fang-tools">
        <label class="search"><span class="sr">查找方剂</span><input type="search" id="fq" placeholder="查方名或药名，如 柴胡、附子" autocomplete="off"></label>
        <div class="seg" role="group" aria-label="出处">${[['', '全部'], ['s', '伤寒论'], ['j', '金匮要略']].map(([k, t]) => `<a href="#/fang${k ? '?b=' + k : ''}" class="${k === book ? 'on' : ''}">${t}</a>`).join('')}</div>
      </div>
      <p class="note">${esc(DOSE_NOTE)}</p>`;
    let part = '';
    for (const [cat, list] of cats) {
      const b = isShl(list) ? 's' : 'j';
      if (b !== part) {
        if (part) h += '</div>';
        h += `<div class="book-part"><h2 class="sec-h" style="margin:26px 0 14px">${b === 's' ? '伤寒论方 <small>按类方</small>' : '金匮要略方 <small>按篇</small>'}</h2>`;
        part = b;
      }
      const cards = list.map((f) => {
        const hide = book && !f.src.includes(book);
        const key = [f.name, ...f.alias, f.herbs].join(' ');
        return `<a class="card fang-card" href="#/fang/${enc(f.name)}" data-k="${esc(key)}"${hide ? ' hidden data-off="1"' : ''}><b>${esc(f.name)}</b> ${srcTags(f.src)}<p>${esc(herbNames(f))}</p></a>`;
      }).join('');
      h += `<section class="cat"><h2>${esc(cat)} <small class="muted cat-n">${list.length}</small></h2><div class="fang-grid">${cards}</div></section>`;
    }
    if (part) h += '</div>';
    h += '<p class="no-hit" id="f-nohit" hidden>没有找到。</p>';
    h += `<section class="card pad" style="margin-top:20px"><h2 class="sec-h">古今药名</h2>${glossaryFor(null)}</section>`;
    main.innerHTML = h;
    const filter = () => {
      const v = $('#fq').value.trim();
      let any = false;
      for (const sec of $$('.cat', main)) {
        let n = 0;
        for (const c of $$('.fang-card', sec)) {
          const show = !c.hasAttribute('data-off') && (!v || c.getAttribute('data-k').includes(v));
          c.hidden = !show;
          if (show) n++;
        }
        sec.hidden = n === 0;
        $('.cat-n', sec).textContent = n;
        any = any || n > 0;
      }
      // 某本书的方全被筛掉时，连书名标题一起隐藏
      for (const bp of $$('.book-part', main)) bp.hidden = !$$('.cat', bp).some((x) => !x.hidden);
      $('#f-nohit').hidden = any;
    };
    $('#fq').addEventListener('input', filter);
    filter();
    return { title: '方剂' };
  }

  function fangDetail(main, name) {
    const fm = E.formula(name);
    if (!fm) {
      main.innerHTML = '<div class="page-title"><h1>没有这首方</h1><p><a href="#/fang">看全部方剂</a></p></div>';
      return { title: '未找到' };
    }
    const pats = E.patternsOf(fm.name);
    const ms = mentions(fm);
    const gl = glossaryFor(fm);
    main.innerHTML = `<a class="back" href="#/fang">← 全部方剂</a>
      <div class="page-title"><h1>${esc(fm.name)}</h1><p>${srcTags(fm.src)} ${esc(fm.cat)}${fm.alias.length ? ' · 原文又作 ' + esc(fm.alias.join('、')) : ''}</p></div>
      <div class="detail-grid">
        <div>
          <section class="card pad"><h2 class="sec-h">组成与煎服</h2>${fangBlock(fm, { link: false })}<p class="note">${esc(DOSE_NOTE)}</p></section>
          <section class="card pad" style="margin-top:18px"><h2 class="sec-h">原文 <small>共 ${ms.length} 处提到</small></h2>${ms.length ? `<ul class="arts">${ms.map(artItem).join('')}</ul>` : '<p class="muted">原文条文中没有直接出现方名（方剂附在篇末或别处）。</p>'}</section>
        </div>
        <div>
          <section class="card pad"><h2 class="sec-h">方证</h2>${pats.length ? `<ul class="plist">${pats.map((p) => `<li><a href="#/zheng/${enc(p.id)}">${esc(p.name)}</a> <span class="tag ${p.book}">${BOOK_SHORT[p.book]}</span><br><small>${esc(p.label)}</small></li>`).join('')}</ul>` : '<p class="muted">辨证库中暂未收录以本方为主方的方证。</p>'}</section>
          ${gl ? `<section class="card pad" style="margin-top:18px"><h2 class="sec-h">药名</h2>${gl}</section>` : ''}
        </div>
      </div>`;
    return { title: fm.name };
  }

  route('fang', (main, args, q) => (args[0] ? fangDetail(main, args[0]) : fangList(main, q)));

  // ── 原文 ──
  const shortShl = (name) => name.replace(/^辨/, '').replace(/病?脉证并治/, '').replace(/（/, '（').trim();
  function textHTML(book) {
    let toc = '';
    let body = '';
    if (book === 'shl') {
      for (const ch of window.TEXT_SHL.chapters) {
        toc += `<a href="#/text/shl/${ch.from}">${esc(shortShl(ch.name))}<small class="muted">${ch.from}–${ch.to}</small></a>`;
        body += `<section class="chap" id="ch-${ch.id}"><h2>${esc(ch.name)}</h2>`;
        for (let n = ch.from; n <= ch.to; n++) {
          const a = SHL.get(n);
          if (!a) continue;
          const fs = SHL_FANG.get(n) || [];
          const ftxt = fs.map((f) => f.name + f.herbs + f.prep).join('');
          body += `<div class="art" id="art-${n}" data-t="${esc(a.text + ftxt)}"><a class="no" href="#/text/shl/${n}" aria-label="第${n}条">${n}</a><div>${linkFang(a.text, 's')}</div></div>`;
          for (const f of fs) {
            const nm = /[方）]$/.test(f.name) ? f.name : f.name + '方';
            // 方剂库里有的才给链接（禹余粮丸、土瓜根方原书已佚，猪胆汁方未单列）
            const fm = E.formula(A.shlPrepName(f.name));
            body += `<div class="art-fang" data-of="${n}"><span class="h">${esc(nm)}</span>　${esc(f.herbs)}<br>${esc(f.prep)}${fm ? `　<a class="go" href="#/fang/${enc(fm.name)}">方剂页 →</a>` : ''}</div>`;
          }
        }
        body += '</section>';
      }
    } else {
      for (const c of window.TEXT_JG.chapters) {
        toc += `<a href="#/text/jg/${c.no}.1">${c.no} ${esc(c.name.replace(/病?脉证(并治)?$/, ''))}</a>`;
        body += `<section class="chap" id="ch-${c.no}"><h2>${esc(c.name)}第${cnNum(c.no)}</h2>`;
        for (const p of c.paras) {
          body += `<div class="art" id="art-${p.id.replace('.', '-')}" data-t="${esc(p.text)}"><a class="no" href="#/text/jg/${p.id}" aria-label="第${c.no}篇第${p.k}条">${p.id}</a><div>${linkFang(p.text, 'j')}</div></div>`;
        }
        body += '</section>';
      }
    }
    return { toc, body };
  }
  A.shlPrepName = (n) => n.replace(/方?（[^）]*）$/, '').replace(/方$/, '');

  function markText(el, q) {
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (tw.nextNode()) nodes.push(tw.currentNode);
    for (const n of nodes) {
      const t = n.nodeValue;
      let i = t.indexOf(q);
      if (i < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (i >= 0) {
        frag.append(t.slice(last, i));
        const m = document.createElement('mark');
        m.textContent = q;
        frag.append(m);
        last = i + q.length;
        i = t.indexOf(q, last);
      }
      frag.append(t.slice(last));
      n.replaceWith(frag);
    }
  }

  route('text', (main, args) => {
    if (args[0] && args[0] !== 'shl' && args[0] !== 'jg') {
      main.innerHTML = '<div class="page-title"><h1>没有这本书</h1><p>原文收有 <a href="#/text/shl">伤寒论</a> 与 <a href="#/text/jg">金匮要略</a>。</p></div>';
      return { title: '未找到' };
    }
    const book = args[0] === 'jg' ? 'jg' : 'shl';
    const T = book === 'shl' ? window.TEXT_SHL : window.TEXT_JG;
    const { toc, body } = textHTML(book);
    const src = T.source;
    main.innerHTML = `
      <div class="page-title"><h1>原文</h1><p>方名可以点开查看组成；条文号可以复制链接，直接定位到这一条。</p></div>
      <div class="text-tools">
        <div class="seg" role="group" aria-label="书">${[['shl', '伤寒论'], ['jg', '金匮要略']].map(([k, t]) => `<a href="#/text/${k}" class="${k === book ? 'on' : ''}">${t}</a>`).join('')}</div>
        <label class="search"><span class="sr">检索原文</span><input type="search" id="tq" placeholder="检索原文，如 脉浮紧、心下痞" autocomplete="off"></label>
        <span class="muted" id="tq-n"></span>
      </div>
      <p class="src-line">${esc(T.edition)}。底本：${esc(src.site)}《${esc(src.title)}》<a href="${esc(src.url)}" rel="noopener">修订版本 ${esc(src.revid)}</a>，${esc(src.license)}；已转为简体。${book === 'jg' ? '这里只收第一至二十二篇的条文，方剂组成见方剂页。' : ''}</p>
      <div class="text-layout">
        <nav class="toc" aria-label="篇目">${toc}</nav>
        <div id="tbody">${body}<p class="no-hit" id="t-nohit" hidden>没有找到。</p></div>
      </div>`;
    const arts = $$('.art', main);
    const fangs = $$('.art-fang', main);
    // 条文正文与附方都可能命中：高亮前记下原样，下次检索时还原
    const orig = new Map([...arts.map((a) => a.lastElementChild), ...fangs].map((el) => [el, el.innerHTML]));
    let marked = [];
    function search(v) {
      for (const el of marked) el.innerHTML = orig.get(el);
      marked = [];
      let n = 0;
      const hit = new Set();
      for (const a of arts) {
        const ok = !v || a.getAttribute('data-t').includes(v);
        a.hidden = !ok;
        if (ok) { n++; hit.add(a.id.slice(4)); }
        if (ok && v) { markText(a.lastElementChild, v); marked.push(a.lastElementChild); }
      }
      for (const f of fangs) {
        f.hidden = !!v && !hit.has(f.getAttribute('data-of'));
        if (v && !f.hidden && f.textContent.includes(v)) { markText(f, v); marked.push(f); }
      }
      for (const s of $$('.chap', main)) s.hidden = !!v && !$$('.art', s).some((a) => !a.hidden);
      $('#tq-n').textContent = v ? `找到 ${n} 条` : '';
      $('#t-nohit').hidden = !v || n > 0;
    }
    let timer = 0;
    $('#tq').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => search(e.target.value.trim()), 150); });
    const find = (id) => document.getElementById('art-' + String(id).replace('.', '-'));
    function jump(id) {
      const el = find(id);
      if (!el) {
        toast(book === 'shl' ? `没有第 ${id} 条（伤寒论共 398 条）` : `没有 ${id} 这一段`);
        window.scrollTo(0, 0);
        return;
      }
      if (el.hidden) { $('#tq').value = ''; search(''); }
      el.scrollIntoView({ block: 'center' });
      el.classList.add('hl');
      setTimeout(() => el.classList.remove('hl'), 2400);
    }
    const found = !!args[1] && !!find(args[1]);
    if (found) requestAnimationFrame(() => jump(args[1]));
    else if (args[1]) jump(args[1]);
    return {
      title: book === 'shl' ? '伤寒论原文' : '金匮要略原文',
      keepScroll: found,
      update(a2) {
        if ((a2[0] || 'shl') !== book) return false;
        if (a2[1]) jump(a2[1]); else window.scrollTo(0, 0);
        return true;
      },
      dispose() { clearTimeout(timer); },
    };
  });
})();
