// 辨证引擎：根据所选症状给每个方证打分，并给出理由。
// 只做计算、不碰页面。浏览器里是 window.BZ.createEngine(window)，
// Node 里 require 后同样调用（见 tests/engine.test.js）。
//
// 打分规则（方证有几种典型表现时逐一计算，取最高的一种；相差不到 0.03 时取能解释更多所选症状的一种）
//   主症  具备记满分；只选了更笼统的上位症状（方证要“大渴引饮”，只选了“口渴”）记一半；
//         与所选相反（单选组里选了别的项，或互斥的一对选了另一个）倒扣一半；
//         所在分组标为“不清楚”记一半（无从判断）；没有选，记零。
//   兼症  选了才计入，只加分、不扣分。
//   符合程度 = 得分合计 ÷ 权重合计
//   但见一证  小柴胡汤（第 101 条）：往来寒热或胸胁苦满确有其一、又无相反症状时，
//            符合程度至少为 0.6 + 0.4 × 原符合程度。若所选症状已指向柴胡类变方
//            （如心下急→大柴胡汤），此条不适用。
//   得分  = 符合程度 × 权重合计 ÷（权重合计 + 1.5 × 本方证解释不了的其他症状数）
//          − 每个“排除”症状 0.35（原文明言不宜，或另有主方）
//         “解释不了”的症状不算正常所见和治疗经过；方证越小，多出来的症状稀释得越厉害。
//         所选症状比方证要求的更具体（如方证只要“下利”，所选是“下利清谷”）时，
//         那一项照样算具备，但多出来的具体信息算作解释不了。
//   等级  契合  ≥ 0.75，至少两项主症具备，无相反、无排除症状，且权重为 3 的主症都具备（“但见一证”除外）
//         近似  ≥ 0.5        参考  ≥ 0.25        更低的不列出
(function (root) {
  'use strict';

  const CONTRA = 0.5;
  const UNKNOWN = 0.5;
  const PEN_EX = 0.35;
  const EXTRA_W = 1.5;
  const LEVELS = { qihe: '契合', jinsi: '近似', cankao: '参考' };
  const STATES = { full: '具备', partial: '部分具备', unknown: '不清楚', missing: '未见', contra: '相反' };
  const RANK = { full: 5, partial: 4, unknown: 3, missing: 2, contra: 1 };
  const FIRST_ASK = ['hanre', 'han'];   // 十问歌：一问寒热二问汗
  const STOP_GAP = 0.3;   // 向导收场：第二名（没问到的按不清楚计）落后契合者这么多

  const asArr = (f) => (Array.isArray(f) ? f : [f]);

  function createEngine(data) {
    const FEATURE_GROUPS = data.FEATURE_GROUPS || [];
    const OPPOSITES = data.OPPOSITES || [];
    const LIUJING = data.LIUJING || [];
    const PATTERNS = data.PATTERNS || [];
    const FORMULAS = data.FORMULAS || [];

    // ── 症状、分组、上下位关系 ──
    const FEAT = new Map();
    const GROUP = new Map();
    for (const g of FEATURE_GROUPS) {
      GROUP.set(g.id, g);
      for (const [id, term, plain, kw, o = {}] of g.items) {
        FEAT.set(id, {
          id, term, plain, kw, group: g.id, single: g.type === 'single',
          parent: o.parent || null, normal: !!o.normal, hist: !!o.hist, children: [],
        });
      }
    }
    for (const f of FEAT.values()) if (f.parent) FEAT.get(f.parent).children.push(f.id);
    const ANC = new Map();
    const DESC = new Map();
    const LINE = new Map();
    for (const id of FEAT.keys()) {
      const a = [];
      for (let p = FEAT.get(id).parent; p; p = FEAT.get(p).parent) a.push(p);
      ANC.set(id, a);
    }
    for (const id of FEAT.keys()) {
      const d = [];
      (function walk(x) { for (const c of FEAT.get(x).children) { d.push(c); walk(c); } })(id);
      DESC.set(id, d);
      LINE.set(id, new Set([id, ...ANC.get(id), ...d]));
    }
    const OPP = new Map();
    for (const [a, b] of OPPOSITES) {
      if (!OPP.has(a)) OPP.set(a, []);
      if (!OPP.has(b)) OPP.set(b, []);
      OPP.get(a).push(b);
      OPP.get(b).push(a);
    }
    // 互斥关系由上位传给下位：“心下痞”与“结胸”相反，“心下痞硬”也就与“结胸”相反
    const OPPX = new Map();
    for (const id of FEAT.keys()) {
      const s = new Set();
      for (const x of [id, ...ANC.get(id)]) for (const o of OPP.get(x) || []) for (const y of [o, ...DESC.get(o)]) s.add(y);
      OPPX.set(id, s);
    }

    // ── 方剂（方名与别名都能查到） ──
    const FORM = new Map();
    for (const [name, src, cat, herbs, o = {}] of FORMULAS) {
      const f = { name, src, cat, herbs, alias: o.a || [], note: o.n || '', prep: o.p || '' };
      FORM.set(name, f);
    }
    for (const f of [...FORM.values()]) for (const a of f.alias) if (!FORM.has(a)) FORM.set(a, f);

    // ── 方证 ──
    const PAT = new Map();
    const ORDER = new Map();
    const SETS = new Map();
    PATTERNS.forEach((p, i) => {
      PAT.set(p.id, p);
      ORDER.set(p.id, i);
      // 每种表现“解释得了”的症状：这种表现的主症，加上本方证的兼症、排除症状、
      // 本方加减所针对的症状（转用他方的不算），连同它们的上位症状
      const common = new Set();
      const add = (to, f) => { for (const x of asArr(f)) if (FEAT.has(x)) for (const y of [x, ...ANC.get(x)]) to.add(y); };
      for (const [f] of p.jian || []) add(common, f);
      for (const [f] of p.ex || []) add(common, f);
      for (const [f, , , t] of p.jj || []) if (f && !t) add(common, f);
      const sets = (p.zhus || [{ l: '', z: p.zhu || [] }]).map((s) => {
        const rel = new Set(common);
        for (const [f] of s.z) add(rel, f);
        return { l: s.l, z: s.z, rel };
      });
      SETS.set(p.id, sets);
    });

    // ── 所选症状的整理 ──
    function prepare(sel, unknown) {
      const unk = new Set(unknown || []);
      const raw = new Set();
      for (const id of sel || []) if (FEAT.has(id) && !unk.has(FEAT.get(id).group)) raw.add(id);
      const byGroup = new Map();
      for (const id of raw) {
        const g = FEAT.get(id).group;
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g).push(id);
      }
      for (const g of FEATURE_GROUPS) if (g.optional && !byGroup.has(g.id)) unk.add(g.id);
      // 选了下位症状，也就具备其上位症状（选了“下利清谷”即有“下利”）
      const has = new Set();
      for (const id of raw) { has.add(id); for (const a of ANC.get(id)) has.add(a); }
      return { raw, unk, byGroup, has };
    }

    // 单个症状对照所选：{ st, f, via, by }
    function featState(f, ctx) {
      const F = FEAT.get(f);
      if (!F) return { st: 'missing', f };
      if (ctx.unk.has(F.group)) return { st: 'unknown', f };
      if (ctx.has.has(f)) return { st: 'full', f };
      const anc = ANC.get(f);
      for (const a of anc) {
        if (!ctx.raw.has(a)) continue;
        const sibling = DESC.get(a).some((d) => ctx.raw.has(d) && !anc.includes(d));
        if (!sibling) return { st: 'partial', f, via: a };
        break;
      }
      const by = [];
      if (F.single) {
        const picks = ctx.byGroup.get(F.group) || [];
        if (picks.length && picks.every((x) => !LINE.get(f).has(x))) by.push(...picks);
      }
      for (const x of ctx.raw) if (OPPX.get(f).has(x)) by.push(x);
      if (by.length) return { st: 'contra', f, by: [...new Set(by)] };
      return { st: 'missing', f };
    }

    // 一项（可能是“其一即可”的几个症状）：取最好的状态
    function itemState(f, ctx) {
      let best = null;
      for (const x of asArr(f)) {
        const s = featState(x, ctx);
        if (!best || RANK[s.st] > RANK[best.st]) best = s;
      }
      if (best.st === 'contra') best = { st: 'contra', f: best.f, by: [...new Set(asArr(f).flatMap((x) => featState(x, ctx).by || []))] };
      return best;
    }

    function evalPattern(p, ctx) {
      const jj = (p.jj || []).map(([f, cite, text, to]) => ({ f, cite, text, to: to || null, hit: !!f && ctx.has.has(f) }));
      const switched = jj.some((j) => j.hit && j.to);
      const ex = (p.ex || []).filter(([f]) => ctx.has.has(f)).map(([f, why, cite]) => ({ f, why, cite }));
      const jian = [];
      let jn = 0;
      for (const [f, w, cite] of p.jian || []) {
        const s = itemState(f, ctx);
        if (s.st === 'full' || s.st === 'partial') {
          jn += (s.st === 'full' ? 1 : 0.5) * w;
          jian.push({ f, w, cite, st: s.st, via: s.via });
        }
      }
      const cands = [];
      for (const set of SETS.get(p.id)) {
        let num = jn;
        let den = jn;
        let nFull = 0;
        let w3ok = true;
        let danHit = false;
        const items = [];
        const contraBy = new Set();
        for (const [f, w, cite] of set.z) {
          const s = itemState(f, ctx);
          items.push({ f, w, cite, st: s.st, via: s.via, by: s.by });
          den += w;
          if (s.st === 'full') {
            num += w;
            nFull++;
            if (p.dan && asArr(f).some((x) => p.dan.includes(x))) danHit = true;
          } else if (s.st === 'partial') num += 0.5 * w;
          else if (s.st === 'unknown') num += UNKNOWN * w;
          else if (s.st === 'contra') { num -= CONTRA * w; for (const x of s.by) contraBy.add(x); }
          if (w === 3 && s.st !== 'full') w3ok = false;
        }
        const contra = items.filter((it) => it.st === 'contra').length;
        const dan = danHit && !contra && !switched;
        let cov = den > 0 ? Math.max(0, num / den) : 0;
        if (dan) cov = Math.max(cov, 0.6 + 0.4 * cov);
        const extra = [...ctx.raw].filter((x) => {
          const F = FEAT.get(x);
          return !F.normal && !F.hist && !set.rel.has(x) && !contraBy.has(x);
        });
        const fit = den > 0 ? cov * den / (den + EXTRA_W * extra.length) : 0;
        const score = Math.max(0, Math.min(1, fit - PEN_EX * ex.length));
        cands.push({ set: set.l, items, cov, dan, contra, extra, score, nFull, w3ok });
      }
      // 取得分最高的表现；分数相差不到 0.03 时，取能解释更多所选症状的一种
      const top = Math.max(...cands.map((c) => c.score));
      const best = cands.filter((c) => c.score >= top - 0.03)
        .sort((a, b) => a.extra.length - b.extra.length || b.nFull - a.nFull || b.score - a.score)[0];
      const matched = best.nFull + jian.filter((j) => j.st === 'full').length;
      const alive = best.contra === 0 && ex.length === 0;
      let level = null;
      if (best.nFull > 0) {
        if (best.score >= 0.75 && best.nFull >= 2 && alive && (best.w3ok || best.dan)) level = 'qihe';
        else if (best.score >= 0.5) level = 'jinsi';
        else if (best.score >= 0.25) level = 'cankao';
      }
      return {
        id: p.id, p, score: best.score, level, set: best.set, items: best.items, cov: best.cov,
        dan: best.dan, contra: best.contra, extra: best.extra, jian, ex, jj, matched, alive,
      };
    }

    // 给方证排序。opts.all：连不够“参考”的也返回（向导用）；opts.book：只看 's' 或 'j'
    function score(sel, unknown, opts = {}) {
      const ctx = prepare(sel, unknown);
      if (!ctx.raw.size) return [];
      const out = [];
      for (const p of PATTERNS) {
        if (opts.book && p.book !== opts.book) continue;
        const r = evalPattern(p, ctx);
        if (opts.all || r.level) out.push(r);
      }
      out.sort((a, b) => b.score - a.score || b.matched - a.matched || ORDER.get(a.id) - ORDER.get(b.id));
      return out;
    }

    // 六经定位：所选症状落在哪一经的提纲证里
    function liujing(sel, unknown) {
      const ctx = prepare(sel, unknown);
      if (!ctx.raw.size) return [];
      return LIUJING.map((l) => {
        let num = 0;
        let den = 0;
        const hit = [];
        for (const [f, w] of Object.entries(l.f)) {
          if (!FEAT.has(f) || ctx.unk.has(FEAT.get(f).group)) continue;
          den += w;
          if (ctx.has.has(f)) { num += w; hit.push(f); }
        }
        return { id: l.id, name: l.name, gist: l.gist, art: l.art, also: l.also || [], score: den ? num / den : 0, hit };
      }).filter((x) => x.hit.length).sort((a, b) => b.score - a.score);
    }

    // 向导：下一步问哪一组。先问寒热、再问汗；之后挑最能把候选方证分开的一组。
    // 挑选时，还没问到的组按“不清楚”计（症状仍有可能），答过“没有”的才算没有；
    // 候选是没有相反、没有排除症状、且至少一项症状具备的方证，取前 15 个，按得分的平方加权；
    // 还没有这样的方证时，所有未被排除的方证都算候选，权重相同。
    // asked：已经问过的组（含答“都没有”的）。返回 null 表示剩下的问题已分不开候选，可以看结果了。
    function nextGroup(sel, unknown, asked, opts = {}) {
      const done = new Set([...(asked || []), ...(unknown || [])]);
      for (const id of sel || []) if (FEAT.has(id)) done.add(FEAT.get(id).group);
      for (const g of FIRST_ASK) if (!done.has(g) && GROUP.has(g)) return g;
      const open = FEATURE_GROUPS.filter((g) => !done.has(g.id)).map((g) => g.id);
      if (!open.length) return null;
      const all = score(sel, [...(unknown || []), ...open], { all: true, book: opts.book });
      // 已有方证达到“契合”（没问到的按未见计），且其余候选即使把没问到的按“不清楚”算也明显落后，就不必再问
      const now = score(sel, unknown, { all: true, book: opts.book }).find((r) => r.alive);
      if (now && now.level === 'qihe' && done.size >= 4) {
        const rival = all.find((r) => r.alive && r.id !== now.id);
        if (!rival || rival.score <= now.score - STOP_GAP) return null;
      }
      let pool = all.filter((r) => r.alive && r.matched > 0).slice(0, 15);
      let needs;
      let wt;
      if (pool.length) {
        needs = pool.map((r) => needMap(r.items));
        wt = pool.map((r) => r.score * r.score || 0.0001);
      } else {
        const out = new Set(all.filter((r) => !r.alive).map((r) => r.id));
        pool = PATTERNS.filter((p) => (!opts.book || p.book === opts.book) && !out.has(p.id));
        needs = pool.map((p) => needMap(SETS.get(p.id).flatMap((st) => st.z.map(([f, w]) => ({ f, w })))));
        wt = pool.map(() => 1);
      }
      const tot = wt.reduce((a, b) => a + b, 0) || 1;
      let best = null;
      let bestV = 0.03;
      for (const id of open) {
        let v = 0;
        for (const [fid] of GROUP.get(id).items) {
          let q = 0;
          needs.forEach((m, i) => { q += (wt[i] / tot) * (m.get(fid) || 0); });
          v += q * (1 - q);
        }
        if (v > bestV) { bestV = v; best = id; }
      }
      return best;
    }
    // 方证对每个症状的需要程度（0～1），连同上下位一并算上
    function needMap(items) {
      const m = new Map();
      for (const it of items) for (const x of asArr(it.f)) for (const y of LINE.get(x) || []) m.set(y, Math.max(m.get(y) || 0, it.w / 3));
      return m;
    }

    // 在原文里找方名：返回正则（长名优先，带 g 标志，宜配合 replace / matchAll 使用）与“名→方剂”的对照
    function formulaMatcher(book) {
      const names = [];
      for (const f of new Set(FORM.values())) {
        if (book && !f.src.includes(book)) continue;
        names.push([f.name, f]);
        for (const a of f.alias) names.push([a, f]);
      }
      names.sort((a, b) => b[0].length - a[0].length);
      const map = new Map();
      for (const [n, f] of names) if (!map.has(n)) map.set(n, f);
      const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return { re: new RegExp([...map.keys()].map(esc).join('|'), 'g'), map };
    }

    return {
      LEVELS, STATES, groups: FEATURE_GROUPS, patterns: PATTERNS, formulas: FORMULAS,
      feature: (id) => FEAT.get(id),
      opposed: (a, b) => !!(OPPX.has(a) && OPPX.get(a).has(b)),
      group: (id) => GROUP.get(id),
      pattern: (id) => PAT.get(id),
      formula: (name) => FORM.get(name),
      patternsOf: (name) => { const f = FORM.get(name); return f ? PATTERNS.filter((p) => FORM.get(p.fang) === f) : []; },
      lineage: (id) => LINE.get(id),
      score, liujing, nextGroup, formulaMatcher,
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { createEngine };
  else root.BZ = { createEngine };
})(typeof window !== 'undefined' ? window : globalThis);
