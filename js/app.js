/* Cabinet d'Edina — single-page app (no dependencies). */
(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = MD.esc;
  const main = $('#main');
  const collator = new Intl.Collator('tr', { sensitivity: 'base', numeric: true });

  const STORE_KEY = 'edina.v1';
  const SERBEST = { id: 'serbest', name: 'Serbest Kürsü', kind: 'user', motto: 'Okurların kaleminden çıkan yazılar' };
  const STANCES = { lehte: 'Lehte', aleyhte: 'Aleyhte', soru: 'Soru', serh: 'Şerh' };
  const VOTES = { a: 'Katılıyorum', d: 'Karşıyım', s: 'Çekimser' };
  const CREST = { busena: 'B', cattleya: 'C', claire: 'Cl', lumiera: 'L', ophelia: 'O', daily: 'D', gazette: 'G', serbest: '✒' };
  const TRACKS = [
    { file: 'audio/The_Pendulum_s_Grace.mp3', title: "The Pendulum's Grace" },
    { file: 'audio/Winter_in_the_Conservatory.mp3', title: 'Winter in the Conservatory' },
    { file: 'audio/Letters_Left_Unsent.mp3', title: 'Letters Left Unsent' },
    { file: 'audio/The_Iron_Horizon.mp3', title: 'The Iron Horizon' },
  ];

  let LIB = { collections: [], articles: [] };
  let CONC = { categories: {}, concepts: [] };
  let TL = { eras: [], events: [] };
  let S = loadState();

  /* ================================================================ state */

  function blank() {
    return { profile: { name: '' }, articles: [], notes: {}, comments: {}, agenda: [], concepts: [], defs: {}, bookmarks: [], read: {}, deleted: [], draft: null };
  }
  function loadState() {
    try { return Object.assign(blank(), JSON.parse(localStorage.getItem(STORE_KEY)) || {}); } catch (e) { return blank(); }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(S));
    } catch (e) {
      toast('Kayıt başarısız: tarayıcı depolaması dolu olabilir. Arşiv\'den yedek alın.');
    }
    invalidate();
    updateBadge();
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const now = () => new Date().toISOString();

  /* ================================================================ helpers */

  const fold = (s) => String(s || '').replace(/[İIı]/g, 'i').toLowerCase();
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fmtDate = (d) => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); };
  const fmtTime = (d) => { const t = new Date(d); return isNaN(t) ? '' : t.toLocaleString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const readMin = (w) => Math.max(1, Math.round((w || 0) / 200));
  const plural = (n, w) => `${n} ${w}`;
  const hashStr = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

  function toast(msg, label, fn, ms = 4000) {
    const t = $('#toast');
    t.innerHTML = esc(msg) + (label ? ` <button type="button">${esc(label)}</button>` : '');
    if (label) t.querySelector('button').onclick = () => { t.classList.remove('show'); fn(); };
    t.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => t.classList.remove('show'), label ? 15000 : ms);
  }

  function download(name, text, mime = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  const fileSafe = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'makale';

  function highlight(orig, terms, max = 0) {
    const f = fold(orig);
    if (f.length !== orig.length || !terms.length) return esc(orig);
    const ranges = [];
    for (const t of terms) {
      if (!t) continue;
      let i = f.indexOf(t);
      while (i >= 0) { ranges.push([i, i + t.length]); i = f.indexOf(t, i + t.length); }
    }
    ranges.sort((a, b) => a[0] - b[0]);
    let out = '', p = 0, n = 0;
    for (const [s, e] of ranges) {
      if (s < p) continue;
      out += esc(orig.slice(p, s)) + `<mark>${esc(orig.slice(s, e))}</mark>`;
      p = e;
      if (max && ++n >= max) break;
    }
    return out + esc(orig.slice(p));
  }

  /* ================================================================ data access */

  let _arts = null, _byId = null, _cidx = null, _matcher = null, _graph = null;
  function invalidate() { _arts = _byId = _cidx = _matcher = _graph = null; }

  function collections() { return LIB.collections.concat([SERBEST]); }
  function coll(id) { return collections().find((c) => c.id === id) || SERBEST; }
  function arts() {
    if (!_arts) {
      const user = S.articles.map((a) => Object.assign({ type: 'md', user: true, collection: 'serbest', group: '' }, a,
        { words: (String(a.body || '').match(/[\p{L}\p{N}]+/gu) || []).length, date: a.updated || a.created }));
      _arts = LIB.articles.concat(user);
      _byId = new Map(_arts.map((a) => [a.id, a]));
    }
    return _arts;
  }
  function art(id) { arts(); return _byId.get(id); }
  function plainOf(a) { if (a._plain === undefined || a.user) a._plain = MD.plain(a.body || ''); return a._plain; }
  function inColl(cid) {
    const list = arts().filter((a) => a.collection === cid);
    if (cid === 'daily') return list.sort((a, b) => (a.issue || 0) - (b.issue || 0));
    return list.sort((a, b) => collator.compare(a.group || '', b.group || '') || collator.compare(a.title, b.title));
  }
  const conceptsAll = () => CONC.concepts.concat(S.concepts);
  const concept = (id) => conceptsAll().find((c) => c.id === id);
  const threadCount = (key) => (S.comments[key] || []).length;
  const agendaOf = (artId) => S.agenda.find((g) => g.articleId === artId);
  const notesAll = () => Object.entries(S.notes).flatMap(([aid, list]) => list.map((n) => Object.assign({ articleId: aid }, n)));

  function matcher() {
    if (_matcher) return _matcher;
    const map = new Map();
    for (const c of conceptsAll()) {
      for (const a of [c.name].concat(c.aliases || [])) {
        const f = fold(a).trim();
        if (f.length >= 3 && !map.has(f)) map.set(f, c.id);
      }
    }
    const alts = [...map.keys()].sort((a, b) => b.length - a.length).map(reEsc);
    _matcher = { re: alts.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})`, 'gu') : null, map };
    return _matcher;
  }
  function conceptsIn(text) {
    const { re, map } = matcher();
    const counts = {};
    if (!re) return counts;
    re.lastIndex = 0;
    for (const m of fold(text).matchAll(re)) { const id = map.get(m[0]); counts[id] = (counts[id] || 0) + 1; }
    return counts;
  }
  function conceptIndex() {
    if (_cidx) return _cidx;
    const byArt = {}, byCon = {};
    for (const a of arts()) {
      const c = conceptsIn(a.title + ' \n ' + plainOf(a));
      byArt[a.id] = c;
      for (const [cid, n] of Object.entries(c)) (byCon[cid] = byCon[cid] || {})[a.id] = n;
    }
    _cidx = { byArt, byCon };
    return _cidx;
  }
  function aliasesRe(c) {
    const alts = [c.name].concat(c.aliases || []).map((a) => fold(a).trim()).filter((a) => a.length >= 3).sort((a, b) => b.length - a.length).map(reEsc);
    return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})`, 'gu');
  }

  /* ================================================================ components */

  function collTag(cid, fill) {
    const c = coll(cid);
    return `<a class="tag ${fill ? 'fill' : ''} c-${esc(c.id)}" href="#/akademi/${esc(c.id)}">${esc(c.name)}</a>`;
  }

  function artMeta(a) {
    const bits = [];
    if (a.user && a.author) bits.push('Kalem: ' + esc(a.author));
    if (a.date) bits.push(fmtDate(a.date));
    if (a.type === 'pdf') bits.push('PDF belge');
    else if (a.words) bits.push(`${a.words.toLocaleString('tr-TR')} kelime · ~${readMin(a.words)} dk`);
    return bits.join(' · ');
  }

  const NEW_DAYS = 14;
  const isNew = (a) => !a.user && a.collection !== 'daily' && a.collection !== 'gazette' && a.date && Date.now() - new Date(a.date) < NEW_DAYS * 864e5;

  function artItem(a, opts = {}) {
    const dc = threadCount('a:' + a.id), nc = (S.notes[a.id] || []).length;
    const flags = [
      isNew(a) && !S.read[a.id] ? '<span class="tag fill c-new" title="Son eklenenlerden">Yeni</span>' : '',
      S.read[a.id] ? '<span title="Okundu">✓</span>' : '',
      S.bookmarks.includes(a.id) ? '<span title="Okuma listesinde">☆</span>' : '',
      dc ? `<span class="tag" title="Münazara">✉ ${dc}</span>` : '',
      nc ? `<span class="tag" title="Çıkarım">✎ ${nc}</span>` : '',
      a.user ? '<span class="tag c-serbest">Okur</span>' : '',
      a.type === 'pdf' ? '<span class="tag">PDF</span>' : '',
    ].join(' ');
    return `<li class="c-${esc(a.collection)}">
      <div class="grow">
        <a class="t" href="#/makale/${encodeURIComponent(a.id)}">${esc(a.title)}</a>
        <div class="meta">${opts.coll ? collTag(a.collection) + ' ' : ''}${artMeta(a)}${a.group && opts.group ? ' · ' + esc(a.group) : ''}</div>
        ${opts.snip ? `<div class="snip">${opts.snip}</div>` : ''}
      </div>
      <div class="flags">${flags}</div>
    </li>`;
  }

  function stanceRadios(name, def = 'serh') {
    return `<div class="stance-pick" role="radiogroup" aria-label="Tutum">${Object.entries(STANCES).map(([k, v]) =>
      `<label><input type="radio" name="${name}" value="${k}" ${k === def ? 'checked' : ''}><span>${v}</span></label>`).join('')}</div>`;
  }

  /* Discussion thread mounted into an element; key like "a:<articleId>" */
  function mountThread(el, key, title = 'Münazara') {
    let replyTo = null;
    const draw = () => {
      const list = S.comments[key] || [];
      const kids = (pid) => list.filter((c) => (c.parent || null) === pid).sort((a, b) => a.date.localeCompare(b.date));
      const one = (c) => `<div class="comment st-${esc(c.stance)}" id="c-${esc(c.id)}">
          <span class="who">${esc(c.author || 'İsimsiz')}</span> <span class="tag">${STANCES[c.stance] || 'Şerh'}</span><span class="when">${fmtTime(c.date)}</span>
          <div class="body">${MD.inline(c.text)}</div>
          <div class="actions btn-row"><button class="ghost" data-act="reply" data-id="${esc(c.id)}">↳ Yanıtla</button>
          ${c.author === S.profile.name ? `<button class="ghost danger" data-act="del" data-id="${esc(c.id)}">Sil</button>` : ''}</div>
          ${kids(c.id).length ? `<div class="replies">${kids(c.id).map(one).join('')}</div>` : ''}
        </div>`;
      const target = replyTo && list.find((c) => c.id === replyTo);
      el.innerHTML = `<h3 class="section-h">${esc(title)}${list.length ? ` · ${list.length}` : ''}</h3>
        <div class="thread">${kids(null).map(one).join('') || '<p class="empty">Henüz söz alan olmadı. İlk şerhi siz düşün.</p>'}</div>
        <form class="card cform">
          ${target ? `<p class="muted small">↳ <b>${esc(target.author)}</b> adlı okura yanıt · <button type="button" class="ghost" data-act="noreply">vazgeç</button></p>` : ''}
          <label class="field"><span>İsim</span><input type="text" name="author" value="${esc(S.profile.name)}" required maxlength="60" placeholder="Okurun adı"></label>
          ${stanceRadios('stance-' + key.replace(/\W/g, ''))}
          <label class="field"><span>Sözünüz</span><textarea name="text" rows="4" required placeholder="Görüşünüzü, itirazınızı ya da sorunuzu yazın…"></textarea></label>
          <button class="primary" type="submit">✒ Söz al</button>
        </form>`;
    };
    el.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      if (b.dataset.act === 'reply') { replyTo = b.dataset.id; draw(); $('textarea', el).focus(); }
      if (b.dataset.act === 'noreply') { replyTo = null; draw(); }
      if (b.dataset.act === 'del' && confirm('Bu yorum silinsin mi?')) {
        const ids = new Set([b.dataset.id]);
        let grew = true;
        while (grew) { grew = false; for (const c of S.comments[key] || []) if (c.parent && ids.has(c.parent) && !ids.has(c.id)) { ids.add(c.id); grew = true; } }
        S.comments[key] = (S.comments[key] || []).filter((c) => !ids.has(c.id));
        S.deleted.push(...ids);
        save(); draw();
      }
    };
    el.onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const text = f.text.value.trim(), author = f.author.value.trim();
      if (!text || !author) return;
      S.profile.name = author;
      (S.comments[key] = S.comments[key] || []).push({ id: uid(), author, text, stance: (f.querySelector('input[type=radio]:checked') || {}).value || 'serh', date: now(), parent: replyTo });
      replyTo = null;
      save(); draw();
      toast('Sözünüz kayda geçti.');
    };
    draw();
  }

  /* Çıkarımlar (takeaways) for one article */
  function mountNotes(el, a) {
    const draw = (quote = '') => {
      const list = (S.notes[a.id] || []).slice().sort((x, y) => y.date.localeCompare(x.date));
      el.innerHTML = `<h4>✎ Çıkarımlar</h4>
        <p class="small muted">Metinden bir bölüm seçerek alıntılayabilir, kendi çıkarımınızı ekleyebilirsiniz. İçinde geçen kavramlar otomatik bağlanır.</p>
        <form class="nform">
          ${quote ? `<div class="note"><blockquote>${esc(quote)}</blockquote><button type="button" class="ghost x" data-act="unquote" title="Alıntıyı kaldır">×</button></div>` : ''}
          <input type="hidden" name="quote" value="${esc(quote)}">
          <textarea name="text" rows="3" placeholder="Bu makaleden çıkardığım sonuç…" ${quote ? '' : 'required'}></textarea>
          <div class="btn-row" style="margin-top:.4rem"><button class="primary" type="submit">Kaydet</button></div>
        </form>
        ${list.map((n) => {
          const cs = Object.keys(conceptsIn((n.quote || '') + ' ' + n.text)).map(concept).filter(Boolean);
          return `<div class="note">
            ${n.quote ? `<blockquote>${esc(n.quote)}</blockquote>` : ''}
            <div>${MD.inline(n.text || '')}</div>
            <div class="chips" style="margin-top:.3rem">${cs.map((c) => `<a class="chip" href="#/kavram/${esc(c.id)}">${esc(c.name)}</a>`).join('')}</div>
            <div class="small muted">${esc(n.author || '')} · ${fmtDate(n.date)}
              <button class="ghost small" data-act="agenda" data-id="${esc(n.id)}" title="Bu çıkarımı gündeme önerge olarak taşı">⚑ Gündeme</button></div>
            <button class="ghost x" data-act="del" data-id="${esc(n.id)}" title="Sil">×</button>
          </div>`;
        }).join('')}`;
    };
    el.onclick = (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const id = b.dataset.id;
      if (b.dataset.act === 'unquote') draw();
      if (b.dataset.act === 'del' && confirm('Çıkarım silinsin mi?')) {
        S.notes[a.id] = (S.notes[a.id] || []).filter((n) => n.id !== id);
        S.deleted.push(id); save(); draw();
      }
      if (b.dataset.act === 'agenda') {
        const n = (S.notes[a.id] || []).find((x) => x.id === id);
        const g = createAgenda({ kind: 'onerge', articleId: a.id, title: (n.text || n.quote).slice(0, 90), text: (n.quote ? `> ${n.quote}\n\n` : '') + (n.text || '') });
        toast('Önerge gündeme alındı.', 'Görüntüle', () => go('#/gundem/' + g.id));
      }
    };
    el.onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const text = f.text.value.trim(), quote = f.quote.value.trim();
      if (!text && !quote) return;
      (S.notes[a.id] = S.notes[a.id] || []).push({ id: uid(), quote, text, author: S.profile.name, date: now() });
      save(); draw();
    };
    el.addQuote = (q) => { draw(q); $('textarea', el).focus(); el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    draw();
  }

  function createAgenda({ kind, articleId, title, text = '' }) {
    const g = { id: 'g-' + uid(), kind, articleId: articleId || null, title, text, author: S.profile.name, created: now(), updated: now(), status: 'open', decision: '', votes: {} };
    S.agenda.push(g);
    save();
    return g;
  }
  function lastActivity(g) {
    const cs = S.comments['g:' + g.id] || [];
    return cs.reduce((m, c) => (c.date > m ? c.date : m), g.updated || g.created);
  }
  function voteTally(g) {
    const t = { a: 0, d: 0, s: 0 };
    for (const v of Object.values(g.votes || {})) if (t[v] !== undefined) t[v]++;
    t.total = t.a + t.d + t.s;
    return t;
  }
  function voteBar(t) {
    if (!t.total) return '<div class="bar"></div>';
    return `<div class="bar" title="${t.a} katılıyor · ${t.d} karşı · ${t.s} çekimser"><i class="a" style="width:${t.a / t.total * 100}%"></i><i class="d" style="width:${t.d / t.total * 100}%"></i><i class="s" style="width:${t.s / t.total * 100}%"></i></div>`;
  }
  function updateBadge() {
    const n = S.agenda.filter((g) => g.status === 'open').length;
    const b = $('#gundemBadge');
    b.hidden = !n;
    b.textContent = n;
  }

  /* ================================================================ views */

  function viewHome() {
    const all = arts();
    const today = new Date().toISOString().slice(0, 10);
    const longOnes = LIB.articles.filter((a) => a.words > 700 && a.collection !== 'daily' && a.collection !== 'gazette');
    const fresh = LIB.articles.filter(isNew).sort((a, b) => b.date.localeCompare(a.date));
    const feat = fresh[0] || (longOnes.length ? longOnes[hashStr(today) % longOnes.length] : null);
    const open = S.agenda.filter((g) => g.status === 'open').sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
    const lead = open[0];
    const cons = conceptsAll();
    const idx = conceptIndex();
    const dayCon = cons.filter((c) => idx.byCon[c.id]).sort((a, b) => collator.compare(a.id, b.id))[hashStr(today + 'k') % Math.max(1, cons.filter((c) => idx.byCon[c.id]).length)];
    const recent = Object.entries(S.read).sort((a, b) => b[1] - a[1]).map(([id]) => art(id)).filter(Boolean).slice(0, 5);
    const marks = S.bookmarks.map(art).filter(Boolean);
    const dailies = inColl('daily').slice(-4).reverse();
    const gaz = inColl('gazette');
    const userNew = S.articles.slice().sort((a, b) => (b.created || '').localeCompare(a.created || '')).slice(0, 4).map((a) => art(a.id));
    const discussions = Object.values(S.comments).reduce((n, l) => n + l.length, 0);
    const words = all.reduce((n, a) => n + (a.words || 0), 0);

    const leadHTML = lead
      ? (() => {
        const la = lead.articleId && art(lead.articleId);
        return `<div class="kicker">Gündemin Başında</div>
          <h2><a href="#/gundem/${esc(lead.id)}">${esc(lead.title)}</a></h2>
          <div class="meta muted">${lead.kind === 'makale' ? 'Yeni makale' : 'Önerge'} · ${esc(lead.author || 'İsimsiz')} · ${fmtDate(lead.created)} · ${threadCount('g:' + lead.id)} söz</div>
          <p class="dropcap">${esc((la ? plainOf(la) : MD.plain(lead.text)).slice(0, 420) || 'Bu madde müzakereye açıktır.')}…</p>
          <a class="btn" href="#/gundem/${esc(lead.id)}">Müzakereye katıl »</a>`;
      })()
      : feat
        ? `<div class="kicker">${isNew(feat) ? 'Yeni Eser' : 'Günün Makalesi'} · ${esc(coll(feat.collection).name)}</div>
          <h2><a href="#/makale/${encodeURIComponent(feat.id)}">${esc(feat.title)}</a></h2>
          <div class="meta muted">${artMeta(feat)}</div>
          <p class="dropcap">${esc(plainOf(feat).slice(0, 520))}…</p>
          <a class="btn" href="#/makale/${encodeURIComponent(feat.id)}">Okumaya devam »</a>`
        : '';

    main.innerHTML = `
      <div class="cols two">
        <section>
          <div class="front-lead">${leadHTML}</div>
          ${fresh.length ? `<h2 class="section-h">Yeni Eklenenler</h2><ul class="list">${fresh.slice(0, 6).map((a) => artItem(a, { coll: true })).join('')}</ul>` : ''}
          <h2 class="section-h">Akademiler</h2>
          <div class="grid">${LIB.collections.filter((c) => c.kind === 'academy').map((c) => `
            <a class="card academy-card c-${esc(c.id)}" href="#/akademi/${esc(c.id)}">
              <div class="crest">${CREST[c.id] || esc(c.name[0])}</div>
              <h3>${esc(c.name)}</h3>
              <div class="meta">${esc(c.motto)}</div>
              <div class="count">${plural(inColl(c.id).length, 'eser')}</div>
            </a>`).join('')}
          </div>
          <h2 class="section-h">Matbuat</h2>
          <div class="grid">
            <div class="card c-daily"><h3><a href="#/akademi/daily">The Daily</a></h3>
              <ul class="list">${dailies.map((a) => artItem(a)).join('')}</ul></div>
            <div class="card c-gazette"><h3><a href="#/akademi/gazette">Gazeteler</a></h3>
              <ul class="list">${[...new Set(gaz.map((a) => a.group || a.title))].map((g) => {
                const n = gaz.filter((a) => (a.group || a.title) === g);
                return `<li><div class="grow"><a class="t" href="#/makale/${encodeURIComponent(n[0].id)}">${esc(g)}</a><div class="meta">${n.length} nüsha</div></div></li>`;
              }).join('')}</ul></div>
          </div>
          ${userNew.length ? `<h2 class="section-h">Okurların Kaleminden</h2><ul class="list">${userNew.map((a) => artItem(a, { coll: true })).join('')}</ul>` : ''}
        </section>
        <aside class="side">
          ${dayCon ? `<div class="card"><div class="kicker">Günün Kavramı</div>
            <h3><a href="#/kavram/${esc(dayCon.id)}">${esc(dayCon.name)}</a></h3>
            <div class="meta">${esc(CONC.categories[dayCon.category] || '')} · ${Object.keys(idx.byCon[dayCon.id] || {}).length} eserde geçiyor</div>
            ${S.defs[dayCon.id] ? `<p>${esc(S.defs[dayCon.id].text.slice(0, 220))}</p>` : '<p class="small muted">Henüz bir tanım yazılmadı. İlk tanımı siz önerin.</p>'}</div>` : ''}
          <div class="card"><h4>Gündem</h4>
            ${open.length ? `<ul class="list">${open.slice(0, 5).map((g) => `<li><div class="grow"><a class="t" href="#/gundem/${esc(g.id)}">${esc(g.title)}</a><div class="meta">${threadCount('g:' + g.id)} söz · ${voteTally(g).total} oy</div></div></li>`).join('')}</ul>`
              : '<p class="small muted">Gündem boş. <a href="#/yaz">Yeni bir makale yazın</a> ya da bir önerge verin.</p>'}
          </div>
          ${recent.length ? `<div class="card"><h4>Kaldığınız Yer</h4><ul class="list">${recent.map((a) => artItem(a)).join('')}</ul></div>` : ''}
          ${marks.length ? `<div class="card"><h4>☆ Okuma Listem</h4><ul class="list">${marks.map((a) => artItem(a)).join('')}</ul></div>` : ''}
          <div class="card"><h4>Külliyat</h4>
            <p class="small">${all.length} eser · ${words.toLocaleString('tr-TR')} kelime · ${cons.length} kavram · ${discussions} söz · ${notesAll().length} çıkarım</p></div>
        </aside>
      </div>`;
  }

  function viewLibrary() {
    main.innerHTML = `
      <h1 class="page-title">Kütüphane</h1>
      <p class="page-lede">Dört akademinin makaleleri, The Daily bültenleri ve Edina gazeteleri — ve okurların kendi kürsüsü.</p>
      <div class="grid">${collections().map((c) => `
        <a class="card academy-card c-${esc(c.id)}" href="#/akademi/${esc(c.id)}">
          <div class="crest">${CREST[c.id] || esc(c.name[0])}</div>
          <h3>${esc(c.name)}</h3><div class="meta">${esc(c.motto)}</div>
          <div class="count">${plural(inColl(c.id).length, 'eser')}</div></a>`).join('')}
      </div>
      <div class="divider"></div>
      <h2 class="section-h">Tüm Eserler</h2>
      <div id="listHost"></div>`;
    mountList($('#listHost'), arts(), { coll: true });
  }

  function mountList(host, list, opts = {}) {
    const hasGroups = list.some((a) => a.group);
    host.innerHTML = `<div class="toolbar no-print">
        <input type="search" placeholder="Başlıkta süz…" aria-label="Başlıkta süz">
        <select aria-label="Sırala">
          <option value="default">Varsayılan sıra</option><option value="title">Başlık (A–Z)</option>
          <option value="date">Tarih (yeni)</option><option value="words">Uzunluk</option>
          <option value="talk">En çok tartışılan</option><option value="unread">Okunmamışlar önce</option>
        </select>
        <span class="muted small count"></span></div><div class="out"></div>`;
    const [inp, sel] = [$('input', host), $('select', host)];
    const draw = () => {
      const q = fold(inp.value.trim());
      let l = list.filter((a) => !q || fold(a.title).includes(q) || fold(a.group).includes(q));
      const s = sel.value;
      if (s === 'title') l = l.slice().sort((a, b) => collator.compare(a.title, b.title));
      if (s === 'date') l = l.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      if (s === 'words') l = l.slice().sort((a, b) => (b.words || 0) - (a.words || 0));
      if (s === 'talk') l = l.slice().sort((a, b) => threadCount('a:' + b.id) + (S.notes[b.id] || []).length - threadCount('a:' + a.id) - (S.notes[a.id] || []).length);
      if (s === 'unread') l = l.slice().sort((a, b) => (S.read[a.id] ? 1 : 0) - (S.read[b.id] ? 1 : 0));
      $('.count', host).textContent = `${l.length} eser`;
      let html = '';
      if (s === 'default' && hasGroups && !opts.coll) {
        const groups = [...new Set(l.map((a) => a.group || ''))];
        for (const g of groups) {
          if (g) html += `<h3 class="section-h">${esc(g)}</h3>`;
          html += `<ul class="list">${l.filter((a) => (a.group || '') === g).map((a) => artItem(a, opts)).join('')}</ul>`;
        }
      } else html = `<ul class="list">${l.map((a) => artItem(a, Object.assign({ group: true }, opts))).join('')}</ul>`;
      $('.out', host).innerHTML = l.length ? html : '<p class="empty">Bu süzgece uyan eser yok.</p>';
    };
    inp.oninput = draw;
    sel.onchange = draw;
    draw();
  }

  function viewCollection(cid) {
    const c = coll(cid);
    const list = inColl(c.id);
    const words = list.reduce((n, a) => n + (a.words || 0), 0);
    main.innerHTML = `
      <div class="reader-head c-${esc(c.id)}">
        <div class="crumbs"><a href="#/">Ön Sayfa</a> › <a href="#/kutuphane">Kütüphane</a></div>
        <h1>${esc(c.name)}</h1>
        <div class="meta">${esc(c.motto)} · ${list.length} eser · ${words.toLocaleString('tr-TR')} kelime</div>
        <div class="btn-row" style="justify-content:center;margin-top:.6rem"><a class="btn" href="#/yaz?kurs=${esc(c.id)}">✒ Bu kürsüye yaz</a></div>
      </div>
      <div id="listHost"></div>`;
    mountList($('#listHost'), list);
  }

  function viewArticle(id) {
    const a = art(id);
    if (!a) return notFound('Bu eser kütüphanede bulunamadı.');
    const c = coll(a.collection);
    S.read[a.id] = Date.now();
    save();
    const sib = inColl(a.collection);
    const i = sib.findIndex((x) => x.id === a.id);
    const prev = sib[i - 1], next = sib[i + 1];
    const r = a.type === 'pdf' ? { html: '', toc: [] } : MD.render(a.body);
    const cs = Object.entries(conceptIndex().byArt[a.id] || {}).sort((x, y) => y[1] - x[1]).map(([cid, n]) => [concept(cid), n]).filter((x) => x[0]);
    const replies = arts().filter((x) => x.replyTo === a.id);
    const parent = a.replyTo && art(a.replyTo);
    const g = agendaOf(a.id);
    const marked = S.bookmarks.includes(a.id);

    main.innerHTML = `
      <div class="progress" id="progress"></div>
      <article>
        <header class="reader-head c-${esc(c.id)}">
          <div class="crumbs"><a href="#/">Ön Sayfa</a> › <a href="#/akademi/${esc(c.id)}">${esc(c.name)}</a>${a.group ? ' › ' + esc(a.group) : ''}</div>
          <h1>${esc(a.title)}</h1>
          <div class="meta">${collTag(c.id, true)} ${artMeta(a)}</div>
          ${parent ? `<div class="meta">↩ Yanıt verdiği eser: <a href="#/makale/${encodeURIComponent(parent.id)}">${esc(parent.title)}</a></div>` : ''}
          <div class="btn-row no-print" style="justify-content:center;margin-top:.8rem">
            <button data-act="mark" class="${marked ? 'on' : ''}">${marked ? '★ Listede' : '☆ Okuma listesine'}</button>
            ${a.user ? `<a class="btn" href="#/yaz/${encodeURIComponent(a.id)}">✎ Düzenle</a>` : ''}
            <a class="btn" href="#/yaz?yanit=${encodeURIComponent(a.id)}">↩ Yanıt makalesi yaz</a>
            ${g ? `<a class="btn" href="#/gundem/${esc(g.id)}">⚑ Gündemde</a>` : '<button data-act="agenda">⚑ Gündeme taşı</button>'}
            ${a.type === 'pdf' ? `<a class="btn" href="${esc(a.file)}" target="_blank" rel="noopener">⇱ PDF'i aç</a>` : '<button data-act="md">⇩ .md</button>'}
            <button data-act="pack" title="Makale, çıkarımlar ve münazara tek dosyada">✉ Paket</button>
            <button data-act="print">🖶 Yazdır</button>
          </div>
        </header>
        <div class="cols reader">
          <div>
            ${a.type === 'pdf'
              ? `<iframe class="pdf-frame" src="${esc(a.file)}" title="${esc(a.title)}"></iframe>
                 <p class="small muted">PDF belgeler tam metin aramaya dahil değildir; çıkarımlarınızı yandaki bölüme elle yazabilirsiniz.</p>`
              : `<div class="prose" id="prose">${r.html || '<p class="empty">Bu eser boş görünüyor.</p>'}</div>`}
            <nav class="btn-row no-print" style="justify-content:space-between;margin:2rem 0 0">
              ${prev ? `<a class="btn" href="#/makale/${encodeURIComponent(prev.id)}">« ${esc(prev.title.slice(0, 40))}</a>` : '<span></span>'}
              ${next ? `<a class="btn" href="#/makale/${encodeURIComponent(next.id)}">${esc(next.title.slice(0, 40))} »</a>` : '<span></span>'}
            </nav>
            <section id="thread" class="no-print"></section>
          </div>
          <aside class="side no-print">
            <div class="sticky side">
              ${r.toc.length > 2 ? `<div class="card"><h4>İçindekiler</h4><ul class="toc">${r.toc.filter((t) => t.level <= 5).map((t) => `<li class="l${t.level}"><a href="#" data-h="h-${esc(t.id)}">${esc(t.text)}</a></li>`).join('')}</ul></div>` : ''}
              ${cs.length ? `<div class="card"><h4>Kavramlar</h4><div class="chips">${cs.map(([k, n]) => `<a class="chip" href="#/kavram/${esc(k.id)}">${esc(k.name)}<b>${n}</b></a>`).join('')}</div></div>` : ''}
              <div class="card" id="notes"></div>
              ${replies.length ? `<div class="card"><h4>Yanıt Makaleleri</h4><ul class="list">${replies.map((x) => artItem(x)).join('')}</ul></div>` : ''}
            </div>
          </aside>
        </div>
      </article>`;

    const prose = $('#prose');
    if (prose) {
      const lead = $$(':scope > p', prose).find((p) => p.textContent.trim().length > 160);
      if (lead) lead.classList.add('lead');
      linkConcepts(prose);
    }
    mountNotes($('#notes'), a);
    mountThread($('#thread'), 'a:' + a.id);

    main.onclick = (e) => {
      const h = e.target.closest('[data-h]');
      if (h) { e.preventDefault(); const t = document.getElementById(h.dataset.h); if (t) t.scrollIntoView({ behavior: 'smooth' }); return; }
      const b = e.target.closest('[data-act]');
      if (!b || b.closest('#thread, #notes')) return;
      const act = b.dataset.act;
      if (act === 'mark') {
        S.bookmarks = marked ? S.bookmarks.filter((x) => x !== a.id) : S.bookmarks.concat(a.id);
        save(); viewArticle(id);
      }
      if (act === 'agenda') {
        const ng = createAgenda({ kind: a.user ? 'makale' : 'tartisma', articleId: a.id, title: a.title, text: '' });
        go('#/gundem/' + ng.id);
      }
      if (act === 'md') download(fileSafe(a.title) + '.md', toMarkdownFile(a), 'text/markdown');
      if (act === 'pack') download(fileSafe(a.title) + '.edina.json', JSON.stringify(articlePackage(a), null, 2));
      if (act === 'print') window.print();
    };

    if (prose) attachSelection(prose, (q) => $('#notes').addQuote(q));
    const bar = $('#progress');
    const onScroll = () => {
      if (!document.body.contains(bar)) return window.removeEventListener('scroll', onScroll);
      const el = document.documentElement;
      bar.style.width = Math.min(100, (el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight)) * 100) + '%';
    };
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* underline the first occurrence of each concept in the article */
  function linkConcepts(root) {
    const { re, map } = matcher();
    if (!re) return;
    const done = new Set();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest('a, code, pre, h1, h2') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const text = node.data, f = fold(text);
      if (f.length !== text.length) continue;
      re.lastIndex = 0;
      const hits = [];
      for (const m of f.matchAll(re)) {
        const cid = map.get(m[0]);
        if (done.has(cid)) continue;
        done.add(cid);
        hits.push([m.index, m.index + m[0].length, cid]);
      }
      if (!hits.length) continue;
      const frag = document.createDocumentFragment();
      let p = 0;
      for (const [s, e, cid] of hits) {
        frag.append(text.slice(p, s));
        const a = document.createElement('a');
        a.className = 'kv';
        a.href = '#/kavram/' + cid;
        a.title = 'Kavram: ' + (concept(cid) || {}).name;
        a.textContent = text.slice(s, e);
        frag.append(a);
        p = e;
      }
      frag.append(text.slice(p));
      node.replaceWith(frag);
    }
  }

  let selPop = null;
  const hideSelPop = () => { if (selPop) { selPop.remove(); selPop = null; } };
  document.addEventListener('mousedown', (e) => { if (selPop && e.target !== selPop) hideSelPop(); });
  window.addEventListener('hashchange', hideSelPop);

  function attachSelection(root, onQuote) {
    const show = () => {
      const sel = window.getSelection();
      const q = sel && sel.toString().trim();
      hideSelPop();
      if (!q || q.length < 8 || q.length > 1500 || !root.contains(sel.anchorNode)) return;
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      selPop = document.createElement('button');
      selPop.className = 'sel-pop primary';
      selPop.textContent = '❝ Çıkarım olarak al';
      selPop.style.left = Math.max(8, rect.left + window.scrollX + rect.width / 2 - 80) + 'px';
      selPop.style.top = rect.bottom + window.scrollY + 8 + 'px';
      selPop.onmousedown = (e) => e.preventDefault();
      selPop.onclick = () => { onQuote(q); hideSelPop(); sel.removeAllRanges(); };
      document.body.appendChild(selPop);
    };
    root.addEventListener('mouseup', () => setTimeout(show, 10));
    root.addEventListener('touchend', () => setTimeout(show, 300));
  }

  function viewConcepts() {
    const idx = conceptIndex();
    const cats = Object.assign({}, CONC.categories, { ozel: 'Okurların Kavramları' });
    main.innerHTML = `
      <h1 class="page-title">Kavramlar Lügati</h1>
      <p class="page-lede">Külliyatta geçen doktrinler, kuramlar, sorunsallar ve dönemler. Her kavram, geçtiği eserlere bağlanır; tanımını yazabilir, münazarasını açabilirsiniz.</p>
      <div class="toolbar no-print">
        <input type="search" id="kq" placeholder="Kavram süz…" aria-label="Kavram süz">
        <select id="kc" aria-label="Kategori"><option value="">Tüm kategoriler</option>${Object.entries(cats).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
        <select id="ks" aria-label="Sırala"><option value="n">En çok geçen</option><option value="a">Ada göre</option><option value="t">En çok tartışılan</option></select>
        <a class="btn" href="#/ag">◈ Kavram ağı</a>
        <a class="btn" href="#/kronoloji">⧗ Kronoloji</a>
      </div>
      <div id="cout"></div>
      <details class="card no-print" style="margin-top:2rem"><summary>＋ Yeni kavram öner</summary>
        <form id="newc">
          <label class="field"><span>Kavram adı</span><input type="text" name="name" required maxlength="80"></label>
          <label class="field"><span>Kategori</span><select name="category">${Object.entries(cats).map(([k, v]) => `<option value="${k}" ${k === 'ozel' ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
          <label class="field"><span>Diğer yazılışlar / kökler (virgülle)</span><input type="text" name="aliases" placeholder="ör. Robestizm, Robestist"></label>
          <label class="field"><span>Tanım (isteğe bağlı)</span><textarea name="def" rows="3"></textarea></label>
          <button class="primary" type="submit">Lügate ekle</button>
        </form></details>`;
    const draw = () => {
      const q = fold($('#kq').value.trim()), cat = $('#kc').value, s = $('#ks').value;
      let l = conceptsAll().filter((c) => (!cat || c.category === cat) && (!q || fold(c.name + ' ' + (c.aliases || []).join(' ')).includes(q)));
      const n = (c) => Object.keys(idx.byCon[c.id] || {}).length;
      const total = (c) => Object.values(idx.byCon[c.id] || {}).reduce((x, y) => x + y, 0);
      if (s === 'n') l.sort((a, b) => total(b) - total(a));
      if (s === 'a') l.sort((a, b) => collator.compare(a.name, b.name));
      if (s === 't') l.sort((a, b) => threadCount('c:' + b.id) - threadCount('c:' + a.id));
      const card = (c) => {
        const byColl = {};
        for (const aid of Object.keys(idx.byCon[c.id] || {})) { const x = art(aid); if (x) byColl[x.collection] = (byColl[x.collection] || 0) + 1; }
        return `<a class="card concept-card" href="#/kavram/${esc(c.id)}">
          <span class="n">${total(c)}</span><h3>${esc(c.name)}</h3>
          <div class="meta">${n(c)} eserde${threadCount('c:' + c.id) ? ` · ✉ ${threadCount('c:' + c.id)}` : ''}${S.defs[c.id] ? ' · tanımlı' : ''}</div>
          <div class="chips" style="margin-top:.4rem">${Object.entries(byColl).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([k, v]) => `<span class="tag c-${esc(k)}">${esc(coll(k).name.replace(/ Academy| Akademia/, ''))} ${v}</span>`).join('')}</div>
        </a>`;
      };
      if (s === 'a' || cat || q) $('#cout').innerHTML = l.length ? `<div class="grid">${l.map(card).join('')}</div>` : '<p class="empty">Eşleşen kavram yok.</p>';
      else $('#cout').innerHTML = Object.entries(cats).map(([k, v]) => {
        const g = l.filter((c) => c.category === k);
        return g.length ? `<h2 class="section-h">${esc(v)}</h2><div class="grid">${g.map(card).join('')}</div>` : '';
      }).join('');
    };
    $('#kq').oninput = draw; $('#kc').onchange = draw; $('#ks').onchange = draw;
    $('#newc').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.name.value.trim();
      if (!name) return;
      const id = 'o-' + MD.slug(name) + '-' + uid().slice(-4);
      S.concepts.push({ id, name, category: f.category.value, aliases: f.aliases.value.split(',').map((x) => x.trim()).filter(Boolean), custom: true, author: S.profile.name, created: now() });
      if (f.def.value.trim()) S.defs[id] = { text: f.def.value.trim(), author: S.profile.name, updated: now() };
      save();
      go('#/kavram/' + id);
    };
    draw();
  }

  function viewConcept(id) {
    const c = concept(id);
    if (!c) return notFound('Bu kavram lügatte yok.');
    const idx = conceptIndex();
    const hits = Object.entries(idx.byCon[c.id] || {}).sort((a, b) => b[1] - a[1]).map(([aid, n]) => [art(aid), n]).filter((x) => x[0]);
    const total = hits.reduce((n, x) => n + x[1], 0);
    const re = aliasesRe(c);
    const kwic = (a, max = 2) => {
      const p = plainOf(a), f = fold(p), out = [];
      if (f.length !== p.length) return '';
      re.lastIndex = 0;
      for (const m of f.matchAll(re)) {
        const s = Math.max(0, m.index - 110), e = Math.min(p.length, m.index + m[0].length + 140);
        out.push(`<div class="kwic">…${esc(p.slice(s, m.index))}<b>${esc(p.slice(m.index, m.index + m[0].length))}</b>${esc(p.slice(m.index + m[0].length, e))}…</div>`);
        if (out.length >= max) break;
      }
      return out.join('');
    };
    const related = {};
    for (const [a] of hits) for (const k of Object.keys(idx.byArt[a.id] || {})) if (k !== c.id) related[k] = (related[k] || 0) + 1;
    const rel = Object.entries(related).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, n]) => [concept(k), n]).filter((x) => x[0]);
    const byColl = {};
    for (const [a, n] of hits) byColl[a.collection] = (byColl[a.collection] || 0) + n;
    const maxColl = Math.max(1, ...Object.values(byColl));
    const notes = notesAll().filter((n) => { re.lastIndex = 0; return re.test(fold((n.quote || '') + ' ' + n.text)); });

    main.innerHTML = `
      <div class="reader-head">
        <div class="crumbs"><a href="#/">Ön Sayfa</a> › <a href="#/kavramlar">Kavramlar</a> › ${esc(CONC.categories[c.category] || 'Okurların Kavramları')}</div>
        <h1>${esc(c.name)}</h1>
        <div class="meta">${hits.length} eserde ${total} kez geçer${(c.aliases || []).length ? ' · aranan biçimler: ' + c.aliases.map(esc).join(', ') : ''}</div>
      </div>
      <div class="cols two">
        <div>
          <section class="card" id="def"></section>
          <h2 class="section-h">Külliyattaki İzleri</h2>
          ${hits.length ? hits.slice(0, 12).map(([a, n]) => `<div style="margin:1rem 0">
              <a class="t" href="#/makale/${encodeURIComponent(a.id)}"><b>${esc(a.title)}</b></a> ${collTag(a.collection)} <span class="muted small">${n} kez</span>
              ${kwic(a)}</div>`).join('')
            : '<p class="empty">Bu kavram henüz hiçbir eserde geçmiyor.</p>'}
          ${hits.length > 12 ? `<details><summary>Kalan ${hits.length - 12} eser</summary><ul class="list">${hits.slice(12).map(([a, n]) => artItem(a, { coll: true, snip: `${n} kez` })).join('')}</ul></details>` : ''}
          <section id="thread"></section>
        </div>
        <aside class="side">
          <div class="card"><h4>Akademilere Göre</h4>
            ${Object.entries(byColl).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="c-${esc(k)}" style="margin:.35rem 0"><span class="small">${esc(coll(k).name)} · ${n}</span>
              <div class="bar"><i style="width:${n / maxColl * 100}%;background:var(--c)"></i></div></div>`).join('') || '<p class="small muted">—</p>'}
          </div>
          ${rel.length ? `<div class="card"><h4>Birlikte Anılan Kavramlar</h4><div class="chips">${rel.map(([k, n]) => `<a class="chip" href="#/kavram/${esc(k.id)}">${esc(k.name)}<b>${n}</b></a>`).join('')}</div></div>` : ''}
          <div class="card"><h4>✎ Çıkarımlarda</h4>
            ${notes.length ? notes.map((n) => `<div class="note">${n.quote ? `<blockquote>${esc(n.quote.slice(0, 240))}</blockquote>` : ''}${MD.inline(n.text || '')}
              <div class="small muted"><a href="#/makale/${encodeURIComponent(n.articleId)}">${esc((art(n.articleId) || {}).title || '')}</a></div></div>`).join('')
              : '<p class="small muted">Bu kavramı anan bir çıkarım yok. Makaleleri okurken çıkarım ekleyin.</p>'}
          </div>
          <div class="btn-row"><a class="btn" href="#/ag?k=${esc(c.id)}">◈ Ağda gör</a>${TL.events.some((e) => e.concept === c.id) ? `<a class="btn" href="#/kronoloji?k=${esc(c.id)}">⧗ Kronolojide</a>` : ''}</div>
          ${c.custom ? '<button class="danger" id="delc">Kavramı lügatten kaldır</button>' : ''}
        </aside>
      </div>`;

    const defEl = $('#def');
    const drawDef = (editing) => {
      const d = S.defs[c.id];
      defEl.innerHTML = editing
        ? `<h4>Tanım</h4><form><textarea name="t" rows="5" placeholder="Bu kavramı kendi sözlerinizle tanımlayın…">${esc(d ? d.text : '')}</textarea>
            <div class="btn-row" style="margin-top:.4rem"><button class="primary" type="submit">Kaydet</button><button type="button" data-act="cancel">Vazgeç</button></div></form>`
        : `<h4>Tanım</h4>${d ? `<div class="prose" style="text-align:left">${MD.render(d.text).html}</div><p class="small muted">${esc(d.author || '')} · ${fmtDate(d.updated)}</p>`
          : `<p class="muted">Bu kavrama henüz bir tanım yazılmadı.${hits[0] ? ` İlk izi: <a href="#/makale/${encodeURIComponent(hits[0][0].id)}">${esc(hits[0][0].title)}</a>.` : ''}</p>`}
          <button data-act="edit">✎ ${d ? 'Tanımı düzenle' : 'Tanım yaz'}</button>`;
    };
    defEl.onclick = (e) => { const b = e.target.closest('[data-act]'); if (b) drawDef(b.dataset.act === 'edit'); };
    defEl.onsubmit = (e) => {
      e.preventDefault();
      const t = e.target.t.value.trim();
      if (t) S.defs[c.id] = { text: t, author: S.profile.name, updated: now() };
      else delete S.defs[c.id];
      save(); drawDef(false);
    };
    drawDef(false);
    mountThread($('#thread'), 'c:' + c.id, 'Kavram Münazarası');
    const del = $('#delc');
    if (del) del.onclick = () => {
      if (!confirm('Kavram lügatten kaldırılsın mı?')) return;
      S.concepts = S.concepts.filter((x) => x.id !== c.id);
      S.deleted.push(c.id);
      save(); go('#/kavramlar');
    };
  }

  /* ================================================================ timeline */

  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const fmtTL = (s) => {
    const [y, m, d] = String(s || '').split('-');
    return d ? `${+d} ${MONTHS[m - 1]} ${y}` : m ? `${MONTHS[m - 1]} ${y}` : y || '';
  };
  const spanTL = (e) => (e.approx ? '~ ' : '') + fmtTL(e.from) + (e.to === '' ? ' – …' : e.to ? ' – ' + fmtTL(e.to) : '');

  function viewTimeline(params) {
    const idx = conceptIndex();
    const focus = params.get('k') || '';
    const src = art(TL.source);
    main.innerHTML = `
      <h1 class="page-title">Edina Kronolojisi</h1>
      <p class="page-lede">Kadim Çağ'dan Cumhuriyet Çağı'na dönemler ve olaylar. Her kayıt ilgili kavrama ve onu işleyen eserlere bağlanır.${src ? ` Ana kaynak: <a href="#/makale/${encodeURIComponent(src.id)}">${esc(src.title)}</a> (Cattleya).` : ''}</p>
      <div class="chips tl-filter no-print" role="group" aria-label="Çağ süz">
        <button type="button" class="chip on" data-era="">Tüm çağlar</button>
        ${TL.eras.map((e) => `<button type="button" class="chip" data-era="${esc(e.id)}">${esc(e.name)}</button>`).join('')}
      </div>
      <div id="tl"></div>`;
    const item = (e) => {
      const c = e.concept && concept(e.concept);
      const ids = (e.articles || []).slice();
      if (c) for (const [aid] of Object.entries(idx.byCon[c.id] || {}).sort((a, b) => b[1] - a[1])) { if (ids.length >= 3) break; if (!ids.includes(aid)) ids.push(aid); }
      const links = ids.map(art).filter(Boolean);
      return `<li class="tl-item ${e.kind === 'donem' ? 'is-period' : 'is-event'}${c && c.id === focus ? ' focus' : ''}"${c ? ` id="tl-${esc(c.id)}"` : ''}>
        <div class="tl-date">${esc(spanTL(e))}</div>
        <div class="tl-body">
          <h3>${esc(e.title)} <span class="tag">${e.kind === 'donem' ? 'Dönem' : 'Olay'}</span></h3>
          ${e.text ? `<p>${esc(e.text)}</p>` : ''}
          <div class="chips">${c ? `<a class="chip" href="#/kavram/${esc(c.id)}">✠ ${esc(c.name)}<b>${Object.keys(idx.byCon[c.id] || {}).length}</b></a>` : ''}
            ${links.map((a) => `<a class="chip c-${esc(a.collection)}" href="#/makale/${encodeURIComponent(a.id)}">${esc(a.title.length > 48 ? a.title.slice(0, 46) + '…' : a.title)}</a>`).join('')}</div>
        </div></li>`;
    };
    const draw = (era) => {
      $('#tl').innerHTML = TL.eras.filter((e) => !era || e.id === era).map((er) => {
        const evs = TL.events.filter((e) => e.era === er.id).sort((a, b) => a.from.localeCompare(b.from) || String(a.to || '').localeCompare(String(b.to || '')));
        return `<section class="tl-era"><h2 class="section-h">${esc(er.name)}</h2>
          <p class="tl-era-meta"><span>${esc(spanTL(er))}</span> ${esc(er.summary || '')}</p>
          <ol class="tl">${evs.map(item).join('')}</ol></section>`;
      }).join('') || '<p class="empty">Kronoloji yüklenemedi.</p>';
    };
    main.querySelector('.tl-filter').onclick = (ev) => {
      const b = ev.target.closest('[data-era]');
      if (!b) return;
      $$('.tl-filter .chip').forEach((x) => x.classList.toggle('on', x === b));
      draw(b.dataset.era);
    };
    draw('');
    const f = focus && document.getElementById('tl-' + focus);
    if (f) setTimeout(() => f.scrollIntoView({ block: 'center' }), 0);
  }

  /* ================================================================ question workshop */

  const Q_TEMPLATE = `## 1. Gözlem
Bu hafta somut olarak ne oldu? (Yorum değil, olay.)

## 2. Değişken
Bu olayda ne değişti, ne sabit kaldı?

## 3. Hipotezler
- a)
- b)
- c)

## 4. Sınama
Hangi gözlem hangi hipotezi çürütür?

## 5. Karşı okuma
Bu yazıya karşı çıkan bir akademi ne derdi? Aynı soruyu bir de "beni eleştir" diye sor.

## 6. İsim testi
Yeni bir kavram veriyorsam: Bu yeni bir yapı mı, yoksa eski bir sorunun yeni adı mı?

## 7. Eylem
Bunun sonucunda bu hafta yapacağım tek küçük ve ölçülebilir şey:
`;

  const Q_BODY = `## Yedi ilke

### 1. Kendi kendine yanıt bulan soru sor
242-21'deki "Çapkınlar bedeli nasıl ödüyor?" sorusu üç olası yanıtıyla (a/b/c) birlikte yazıldı ve üç gün sonra bir gözlemle yanıtlandı.

> *X neden oluyor? Olası yanıtlar: a, b, c. Hangi gözlem bunlardan birini eler?*

### 2. Değişmeyen bir şey, değişen bir sonucu açıklayamaz
242-24'teki akıl yürütme: Sanéme sorunu yıllardır aynı, ama zevk alma kapasitesi değişti. O halde zevk kaybının nedeni Sanéme olamaz.

> *Bu sorun eskiden de vardı. O zaman ne farklıydı? Şimdi ne değişti?*

### 3. Teoriye bir yanlışlama koşulu ekle
Her kazanca sonradan bir bedel, her kayba sonradan bir ödül bulunabiliyorsa teori yanlışlanamaz. O zaman bir bilimsel teoriden çok bir bakış açısıdır.

> *Bu teori yanlışsa ne görürdüm? Bunu son bir ayda gördüm mü?*

### 4. Soruyu iç denge üzerine kur, kişiler arası hesaplaşmaya çevirme
"Kime ödeteceğim?" ve "Bedeli kim ödüyor?" soruları "Onlar" diline kapı açıyor. Daha isabetli soru: *"Hangi parametremden ödeyeceğim?"* Sorunun öznesi ben veya sistem olsun, "Onlar" olmasın.

### 5. Yanlış ikilikleri sorgula
"Sorumluluk mu yaratıcılık mı?" sorusu bir yanlış ikilik. Yaratıcılık, sorumluluğun aracı da olabilir.

> *İkisini birden sağlayan üçüncü bir yol var mı? Bu ikilik kimin işine yarıyor?*

### 6. Her soruyu eyleme bağla
"Yeni bir makale meseleyi ilerletmez, ertelemeyi uzatır." Yeni makale yazmadan önce son makaleden beri kaç gerçek adım atıldığını say.

> *Bu soruyu yanıtlamak için hangi veriyi toplamam gerekiyor? Bu veri bir makale mi, yoksa bir eylem mi?*

### 7. Yankı filtresi kullan
Yanıtı hoşuna giden her soruyu bir de *"beni eleştir"* diye sor ve iki yanıtı yan yana koy. Rüya, fal ve işaretleri duygusal içgörü olarak kullan, karar verisi olarak kullanma.

---

## Yeni bir beyin fırtınası için soru şablonu

1. **Gözlem:** Bu hafta somut olarak ne oldu? (Yorum değil, olay.)
2. **Değişken:** Bu olayda ne değişti, ne sabit kaldı?
3. **Hipotezler:** Bunu açıklayan en az üç olasılık hangisi?
4. **Sınama:** Hangi gözlem hangi hipotezi çürütür?
5. **Karşı okuma:** Bu yazıya karşı çıkan bir akademi ne derdi?
6. **İsim testi:** Yeni bir kavram veriyorsam, bu yeni bir yapı mı, yoksa eski bir sorunun yeni adı mı?
7. **Eylem:** Bunun sonucunda bu hafta yapacağım tek küçük ve ölçülebilir şey ne?

---

## Kaçınılacak soru tipleri

| Tip | Örnek | Neden |
|---|---|---|
| Zafer ilan eden | "Edina nasıl yenilmez oldu?" | Yanıtı baştan belli; yankı üretir |
| Dışarıyı suçlayan | "Onlar neden böyle?" | Sorumluluğu tamamen dışarı atar |
| Kader sorusu | "Pembe Kıyamet kaçınılmaz mı?" | Bir durumu varoluşsal bir hükme çevirir |
| Yükü büyüten | "Y gelirse her şey düzelir mi?" | Bu varsayım kayıtlarla test edildi ve tutmadı |
`;

  const Q_SOURCES = ['Ekim Fikirleri - İnceleme', 'Neden Olmadı - Bütüncül Analiz', 'Yapay Zeka Yankısı - İnceleme Listesi', 'Le Nouveau Geste', 'Mor Komünistlerin Haftası Nasıl Doğdu?'];

  function viewQuestions() {
    const src = Q_SOURCES.map((t) => arts().find((a) => a.title === t)).filter(Boolean);
    main.innerHTML = `
      <h1 class="page-title">Soru Atölyesi</h1>
      <p class="page-lede">Yeni beyin fırtınaları için nasıl soru sorulmalı? Külliyatın inceleme metinlerinden çıkan ilkeler ve şablonlar. Ölçüt Cattleya'dan: <em>“Doktrin yarayı açıklayabilir; ama yara doktrini doğrulamaz.”</em></p>
      <div class="btn-row no-print"><a class="btn primary" href="#/yaz?sablon=soru">✒ Şablonla yazmaya başla</a></div>
      <div class="prose" style="text-align:left">${MD.render(Q_BODY).html}</div>
      ${src.length ? `<h2 class="section-h">Kaynaklar</h2><div class="chips">${src.map((a) => `<a class="chip c-${esc(a.collection)}" href="#/makale/${encodeURIComponent(a.id)}">${esc(a.title)}</a>`).join('')}</div>` : ''}`;
  }

  /* ================================================================ concept graph */

  const CAT_COLOR = { doktrin: 'var(--cattleya)', kuram: 'var(--claire)', sorun: 'var(--busena)', donem: 'var(--lumiera)', ozel: 'var(--serbest)' };

  function conceptGraph() {
    if (_graph) return _graph;
    const idx = conceptIndex();
    const nodes = conceptsAll().map((c) => ({ c, n: Object.keys(idx.byCon[c.id] || {}).length })).filter((x) => x.n > 0);
    const at = new Map(nodes.map((x, i) => [x.c.id, i]));
    const co = new Map();
    for (const counts of Object.values(idx.byArt)) {
      const ids = Object.keys(counts).filter((k) => at.has(k)).map((k) => at.get(k)).sort((a, b) => a - b);
      for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) { const k = ids[i] + ',' + ids[j]; co.set(k, (co.get(k) || 0) + 1); }
    }
    // Keep each node's strongest links (cosine-normalised) so the web stays readable.
    const all = [...co].filter(([, n]) => n >= 2).map(([k, n]) => { const [a, b] = k.split(',').map(Number); return { a, b, n, w: n / Math.sqrt(nodes[a].n * nodes[b].n) }; });
    const keep = new Set();
    nodes.forEach((_, i) => all.filter((e) => e.a === i || e.b === i).sort((x, y) => y.w - x.w).slice(0, 4).forEach((e) => keep.add(e)));
    const edges = [...keep];
    const maxW = Math.max(0.01, ...edges.map((e) => e.w));

    // Fruchterman–Reingold layout with a deterministic start.
    const N = nodes.length, K = 70, P = nodes.map((x, i) => {
      const t = (i / N) * Math.PI * 2 + (hashStr(x.c.id) % 100) / 100;
      return { x: Math.cos(t) * 300, y: Math.sin(t) * 300 };
    });
    const ITER = 450;
    for (let it = 0; it < ITER; it++) {
      const temp = 40 * (1 - it / ITER) + 0.5;
      const D = P.map(() => ({ x: 0, y: 0 }));
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
        const dx = P[i].x - P[j].x, dy = P[i].y - P[j].y, d = Math.max(1, Math.hypot(dx, dy)), f = (K * K) / d / d;
        D[i].x += dx * f; D[i].y += dy * f; D[j].x -= dx * f; D[j].y -= dy * f;
      }
      for (const e of edges) {
        const dx = P[e.a].x - P[e.b].x, dy = P[e.a].y - P[e.b].y, d = Math.max(1, Math.hypot(dx, dy)), f = (d / K) * (0.4 + e.w / maxW);
        D[e.a].x -= dx * f; D[e.a].y -= dy * f; D[e.b].x += dx * f; D[e.b].y += dy * f;
      }
      for (let i = 0; i < N; i++) {
        D[i].x -= P[i].x * 0.03; D[i].y -= P[i].y * 0.03;
        const d = Math.max(0.01, Math.hypot(D[i].x, D[i].y)), s = Math.min(d, temp) / d;
        P[i].x += D[i].x * s; P[i].y += D[i].y * s;
      }
    }
    const nb = nodes.map(() => new Set());
    for (const e of edges) { nb[e.a].add(e.b); nb[e.b].add(e.a); }
    _graph = { nodes: nodes.map((x, i) => Object.assign(x, P[i], { r: 4 + 2.2 * Math.sqrt(x.n) })), edges, maxW, nb };
    return _graph;
  }

  function viewGraph(params) {
    const g = conceptGraph();
    const cats = Object.assign({}, CONC.categories, { ozel: 'Okurların Kavramları' });
    const focus = params.get('k') || '';
    const pad = 80;
    const xs = g.nodes.map((n) => n.x), ys = g.nodes.map((n) => n.y);
    const vb = g.nodes.length ? [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) - Math.min(...xs) + pad * 2, Math.max(...ys) - Math.min(...ys) + pad * 2] : [0, 0, 100, 100];
    main.innerHTML = `
      <div class="crumbs"><a href="#/">Ön Sayfa</a> › <a href="#/kavramlar">Kavramlar</a> › Ağ</div>
      <h1 class="page-title">Kavram Ağı</h1>
      <p class="page-lede">Aynı eserlerde birlikte anılan kavramlar birbirine bağlanır. Daire büyüklüğü kavramın geçtiği eser sayısını, çizgi kalınlığı birliktelik gücünü gösterir. Bir kavramın üzerine gelin ya da seçin; tıklayınca sayfası açılır.</p>
      <div class="toolbar no-print">
        <select id="gc" aria-label="Kategori"><option value="">Tüm kategoriler</option>${Object.entries(cats).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
        <select id="gk" aria-label="Kavram seç"><option value="">Kavram seç…</option>${g.nodes.slice().sort((a, b) => collator.compare(a.c.name, b.c.name)).map((n) => `<option value="${esc(n.c.id)}" ${n.c.id === focus ? 'selected' : ''}>${esc(n.c.name)}</option>`).join('')}</select>
        <span class="graph-legend">${Object.entries(cats).map(([k, v]) => `<span><i style="background:${CAT_COLOR[k]}"></i>${esc(v)}</span>`).join('')}</span>
      </div>
      <div class="graph-wrap card">
        ${g.nodes.length ? `<svg id="graph" viewBox="${vb.join(' ')}" role="img" aria-label="Kavram ağı">
          <g class="edges">${g.edges.map((e) => `<line data-a="${e.a}" data-b="${e.b}" x1="${g.nodes[e.a].x.toFixed(1)}" y1="${g.nodes[e.a].y.toFixed(1)}" x2="${g.nodes[e.b].x.toFixed(1)}" y2="${g.nodes[e.b].y.toFixed(1)}" stroke-width="${(0.6 + 3.4 * e.w / g.maxW).toFixed(2)}"><title>${esc(g.nodes[e.a].c.name)} — ${esc(g.nodes[e.b].c.name)}: ${e.n} eser</title></line>`).join('')}</g>
          <g class="nodes">${g.nodes.map((n, i) => `<a href="#/kavram/${esc(n.c.id)}" class="node" data-i="${i}" data-cat="${esc(n.c.category)}">
            <circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="${n.r.toFixed(1)}" style="fill:${CAT_COLOR[n.c.category] || CAT_COLOR.ozel}"/>
            <text x="${n.x.toFixed(1)}" y="${(n.y + n.r + 13).toFixed(1)}" class="${n.n >= 8 ? 'big' : ''}">${esc(n.c.name)}</text>
            <title>${esc(n.c.name)} · ${n.n} eser</title></a>`).join('')}</g>
        </svg>` : '<p class="empty">Ağ çizecek kadar kavram eşleşmesi yok.</p>'}
      </div>
      <div id="ginfo"></div>`;
    const svg = $('#graph');
    if (!svg) return;
    let pinned = focus ? g.nodes.findIndex((n) => n.c.id === focus) : -1;
    const show = (i) => {
      svg.classList.toggle('focusing', i >= 0);
      $$('.node', svg).forEach((el) => { const j = +el.dataset.i; el.classList.toggle('on', i >= 0 && (j === i || g.nb[i].has(j))); el.classList.toggle('self', j === i); });
      $$('line', svg).forEach((el) => el.classList.toggle('on', i >= 0 && (+el.dataset.a === i || +el.dataset.b === i)));
      const n = g.nodes[i];
      $('#ginfo').innerHTML = n ? `<div class="card"><h4><a href="#/kavram/${esc(n.c.id)}">${esc(n.c.name)}</a> <span class="muted small">${n.n} eser</span></h4>
        <div class="chips">${g.edges.filter((e) => e.a === i || e.b === i).sort((a, b) => b.w - a.w).map((e) => { const o = g.nodes[e.a === i ? e.b : e.a]; return `<a class="chip" href="#/kavram/${esc(o.c.id)}">${esc(o.c.name)}<b>${e.n}</b></a>`; }).join('')}</div></div>` : '';
    };
    svg.addEventListener('mouseover', (e) => { const a = e.target.closest('.node'); if (a) show(+a.dataset.i); });
    svg.addEventListener('focusin', (e) => { const a = e.target.closest('.node'); if (a) show(+a.dataset.i); });
    svg.addEventListener('mouseleave', () => show(pinned));
    $('#gk').onchange = (e) => { pinned = g.nodes.findIndex((n) => n.c.id === e.target.value); show(pinned); };
    $('#gc').onchange = (e) => { const c = e.target.value; $$('.node', svg).forEach((el) => el.classList.toggle('dim', !!c && el.dataset.cat !== c)); };
    show(pinned);
  }

  function viewAgenda() {
    const filter = (location.hash.split('?')[1] || '').replace('d=', '') || 'open';
    const list = S.agenda.filter((g) => filter === 'all' || g.status === filter).sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
    const kindName = { makale: 'Yeni makale', onerge: 'Önerge', tartisma: 'Eser tartışması' };
    main.innerHTML = `
      <h1 class="page-title">Gündem</h1>
      <p class="page-lede">Yeni makaleler, önergeler ve tartışmaya açılan eserler burada müzakere edilir. Oy verin, söz alın, karara bağlayın.</p>
      <div class="toolbar" style="justify-content:center">
        ${[['open', 'Müzakerede'], ['closed', 'Karara bağlananlar'], ['all', 'Tümü']].map(([k, v]) => `<a class="btn ${k === filter ? 'primary' : ''}" href="#/gundem?d=${k}">${v}</a>`).join('')}
        <a class="btn" href="#/yaz">✒ Makale yaz</a>
      </div>
      <details class="card no-print" style="margin:1rem 0"><summary>⚑ Yeni önerge ver</summary>
        <form id="newg">
          <label class="field"><span>Önerge başlığı</span><input type="text" name="title" required maxlength="140" placeholder="ör. Kutsal Eşitlik Doktrini State Human ile çelişir mi?"></label>
          <label class="field"><span>Gerekçe (Markdown)</span><textarea name="text" rows="5"></textarea></label>
          <label class="field"><span>İlgili eser (isteğe bağlı)</span><select name="art"><option value="">—</option>${arts().slice().sort((a, b) => collator.compare(a.title, b.title)).map((a) => `<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('')}</select></label>
          <button class="primary" type="submit">Gündeme al</button>
        </form></details>
      ${list.length ? `<div class="grid">${list.map((g) => {
        const t = voteTally(g), la = g.articleId && art(g.articleId);
        return `<a class="card" href="#/gundem/${esc(g.id)}">
          <div class="btn-row"><span class="status ${g.status}">${g.status === 'open' ? 'MÜZAKEREDE' : 'KARARA BAĞLANDI'}</span><span class="kicker">${kindName[g.kind] || 'Önerge'}</span></div>
          <h3 style="margin-top:.4rem">${esc(g.title)}</h3>
          ${la ? `<div class="meta">${esc(coll(la.collection).name)}${la.author ? ' · ' + esc(la.author) : ''}</div>` : ''}
          ${voteBar(t)}
          <div class="meta">${t.total} oy · ${threadCount('g:' + g.id)} söz · son hareket ${fmtDate(lastActivity(g))}</div>
        </a>`;
      }).join('')}</div>` : `<p class="empty">${filter === 'open' ? 'Müzakerede bekleyen madde yok.' : 'Kayıt yok.'} Yeni bir makale yazdığınızda kendiliğinden gündeme düşer.</p>`}`;
    $('#newg').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const g = createAgenda({ kind: f.art.value ? 'tartisma' : 'onerge', articleId: f.art.value || null, title: f.title.value.trim(), text: f.text.value.trim() });
      if (f.art.value && art(f.art.value) && art(f.art.value).user) g.kind = 'makale';
      save();
      go('#/gundem/' + g.id);
    };
  }

  function viewAgendaItem(id) {
    const g = S.agenda.find((x) => x.id === id);
    if (!g) return notFound('Bu gündem maddesi bulunamadı.');
    const la = g.articleId && art(g.articleId);
    const draw = () => {
      const t = voteTally(g);
      const me = S.profile.name;
      const my = me && g.votes[me];
      main.innerHTML = `
        <div class="reader-head">
          <div class="crumbs"><a href="#/">Ön Sayfa</a> › <a href="#/gundem">Gündem</a></div>
          <span class="status ${g.status}">${g.status === 'open' ? 'MÜZAKEREDE' : 'KARARA BAĞLANDI'}</span>
          <h1>${esc(g.title)}</h1>
          <div class="meta">${esc(g.author || 'İsimsiz')} tarafından ${fmtDate(g.created)} tarihinde gündeme alındı</div>
        </div>
        <div class="cols two">
          <div>
            ${g.text ? `<div class="prose" style="text-align:left">${MD.render(g.text).html}</div>` : ''}
            ${la ? `<div class="card c-${esc(la.collection)}" style="margin:1rem 0">
                <div class="kicker">Müzakere konusu eser</div>
                <h3><a href="#/makale/${encodeURIComponent(la.id)}">${esc(la.title)}</a></h3>
                <div class="meta">${collTag(la.collection)} ${artMeta(la)}</div>
                <p>${esc(plainOf(la).slice(0, 600))}${plainOf(la).length > 600 ? '…' : ''}</p>
                <a class="btn" href="#/makale/${encodeURIComponent(la.id)}">Eseri oku »</a></div>`
              : g.articleId ? '<p class="muted">İlgili eser artık mevcut değil.</p>' : ''}
            ${g.status === 'closed' ? `<div class="decision"><div class="kicker">Karar</div>${MD.render(g.decision || '—').html}</div>` : ''}
            <section id="thread"></section>
          </div>
          <aside class="side">
            <div class="card"><h4>Oylama</h4>
              ${voteBar(t)}
              <div class="vote">${Object.entries(VOTES).map(([k, v]) => `<button data-vote="${k}" class="${my === k ? 'on' : ''}" ${g.status === 'closed' ? 'disabled' : ''}>${v}<b>${t[k]}</b></button>`).join('')}</div>
              ${!me ? '<p class="small muted">Oy vermek için önce bir isim girin (söz alırken ya da Arşiv › Profil).</p>' : ''}
              ${t.total ? `<details style="margin-top:.5rem"><summary class="small">Oy verenler</summary><ul class="small">${Object.entries(g.votes).map(([n, v]) => `<li>${esc(n)} — ${VOTES[v]}</li>`).join('')}</ul></details>` : ''}
            </div>
            <div class="card"><h4>Karar</h4>
              ${g.status === 'open'
                ? `<form id="close"><textarea name="d" rows="3" placeholder="Müzakerenin sonucu…"></textarea><button style="margin-top:.4rem" type="submit">⚖ Karara bağla</button></form>`
                : '<button data-act="reopen">Müzakereyi yeniden aç</button>'}
            </div>
            <button class="danger" data-act="del">Gündemden kaldır</button>
          </aside>
        </div>`;
      mountThread($('#thread'), 'g:' + g.id);
      const cf = $('#close');
      if (cf) cf.onsubmit = (e) => {
        e.preventDefault();
        g.status = 'closed'; g.decision = e.target.d.value.trim() || `${t.a} katılıyor, ${t.d} karşı, ${t.s} çekimser.`; g.updated = now();
        save(); draw();
      };
    };
    main.onclick = (e) => {
      const v = e.target.closest('[data-vote]');
      if (v) {
        if (!S.profile.name) {
          const n = prompt('Oy pusulasına yazılacak isminiz:');
          if (!n || !n.trim()) return;
          S.profile.name = n.trim();
        }
        const k = v.dataset.vote;
        if (g.votes[S.profile.name] === k) delete g.votes[S.profile.name];
        else g.votes[S.profile.name] = k;
        g.updated = now();
        save(); draw();
        return;
      }
      const b = e.target.closest('[data-act]');
      if (!b || b.closest('#thread')) return;
      if (b.dataset.act === 'reopen') { g.status = 'open'; g.updated = now(); save(); draw(); }
      if (b.dataset.act === 'del' && confirm('Bu madde ve münazarası gündemden kaldırılsın mı?')) {
        S.agenda = S.agenda.filter((x) => x.id !== g.id);
        delete S.comments['g:' + g.id];
        S.deleted.push(g.id);
        save(); go('#/gundem');
      }
    };
    draw();
  }

  function viewWrite(id, params) {
    const existing = id ? S.articles.find((a) => a.id === id) : null;
    if (id && !existing) return notFound('Yalnızca okurların yazdığı makaleler düzenlenebilir.');
    const replyTo = existing ? existing.replyTo : params.get('yanit');
    const parent = replyTo && art(replyTo);
    const tpl = !existing && !replyTo && params.get('sablon') === 'soru';
    const draft = !existing && S.draft && !replyTo && !tpl ? S.draft : null;
    const d = existing || draft || {
      title: parent ? 'Yanıt: ' + parent.title : '',
      collection: params.get('kurs') || (parent && parent.collection !== 'daily' && parent.collection !== 'gazette' ? parent.collection : 'serbest'),
      body: parent ? `> ${parent.title} üzerine bir yanıt.\n\n## Giriş\n\n` : tpl ? Q_TEMPLATE : '## Giriş\n\n',
    };
    main.innerHTML = `
      <h1 class="page-title">${existing ? 'Makaleyi Düzenle' : 'Kalem'}</h1>
      <p class="page-lede">${parent ? `<a href="#/makale/${encodeURIComponent(parent.id)}">${esc(parent.title)}</a> eserine yanıt yazıyorsunuz.` : 'Yeni bir makale kaleme alın. Markdown desteklenir; yazdıklarınız kendiliğinden gündeme düşer.'}</p>
      <form class="editor" id="ed">
        <div>
          <label class="field"><span>Başlık</span><input type="text" name="title" required maxlength="200" value="${esc(d.title || '')}"></label>
          <div class="btn-row">
            <label class="field" style="flex:1"><span>Kürsü</span><select name="collection">${collections().map((c) => `<option value="${esc(c.id)}" ${c.id === d.collection ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
            <label class="field" style="flex:1"><span>Yazar</span><input type="text" name="author" required maxlength="60" value="${esc(d.author || S.profile.name)}"></label>
          </div>
          <div class="md-tools no-print">
            <button type="button" data-md="**|**" title="Kalın"><b>K</b></button>
            <button type="button" data-md="*|*" title="İtalik"><i>İ</i></button>
            <button type="button" data-md="\n## |\n" title="Bölüm başlığı">H2</button>
            <button type="button" data-md="\n### |\n" title="Alt başlık">H3</button>
            <button type="button" data-md="\n> |\n" title="Alıntı">❝</button>
            <button type="button" data-md="\n- |\n" title="Liste">•</button>
            <button type="button" data-md="\n1. |\n" title="Numaralı liste">1.</button>
            <button type="button" data-md="\n---\n|" title="Ayraç">✦</button>
            <button type="button" data-md="[|](https://)" title="Bağlantı">⚲</button>
            <button type="button" data-md="\n| Sütun | Sütun |\n|---|---|\n| | |\n|" title="Tablo">▦</button>
            <label class="btn" title=".md, .txt veya .docx dosyasından metin yükle">⇪ Dosyadan<input type="file" accept=".md,.txt,.markdown,.docx" hidden id="edFile"></label>
          </div>
          <textarea class="body" name="body" required>${esc(d.body || '')}</textarea>
          ${existing ? '' : '<label class="small"><input type="checkbox" name="agenda" checked> Yayımlayınca gündeme al</label>'}
          <div class="btn-row" style="margin-top:.8rem">
            <button class="primary" type="submit">✒ ${existing ? 'Kaydet' : 'Yayımla'}</button>
            <a class="btn" href="${existing ? '#/makale/' + encodeURIComponent(existing.id) : '#/'}">Vazgeç</a>
            ${existing ? '<button type="button" class="danger" data-act="del">Makaleyi sil</button>' : '<button type="button" data-act="clear">Taslağı temizle</button>'}
            <span class="muted small" id="wc"></span>
          </div>
        </div>
        <div class="card preview"><div class="kicker">Önizleme</div><h1 class="page-title" id="pvt"></h1><div class="prose" id="pv"></div></div>
      </form>`;
    const f = $('#ed');
    const ta = f.body;
    let tmr;
    const preview = () => {
      $('#pvt').textContent = f.title.value;
      const pv = $('#pv');
      pv.innerHTML = MD.render(ta.value).html;
      linkConcepts(pv);
      $('#wc').textContent = `${(ta.value.match(/[\p{L}\p{N}]+/gu) || []).length} kelime`;
      if (!existing) { S.draft = { title: f.title.value, collection: f.collection.value, author: f.author.value, body: ta.value }; try { localStorage.setItem(STORE_KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } }
    };
    f.oninput = () => { clearTimeout(tmr); tmr = setTimeout(preview, 250); };
    f.onclick = (e) => {
      const b = e.target.closest('[data-md]');
      if (b) {
        const [pre, post] = b.dataset.md.replace(/\\n/g, '\n').split('|');
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.setRangeText(pre + ta.value.slice(s, en) + (post || ''), s, en, 'end');
        if (s === en) ta.selectionStart = ta.selectionEnd = s + pre.length;
        ta.focus(); preview();
        return;
      }
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'clear' && confirm('Taslak temizlensin mi?')) { S.draft = null; save(); viewWrite(null, new URLSearchParams()); }
      if (a.dataset.act === 'del' && confirm('Makale kalıcı olarak silinsin mi? (Bağlı gündem maddeleri de kaldırılır.)')) {
        S.articles = S.articles.filter((x) => x.id !== existing.id);
        const gs = S.agenda.filter((g) => g.articleId === existing.id).map((g) => g.id);
        S.agenda = S.agenda.filter((g) => !gs.includes(g.id));
        S.deleted.push(existing.id, ...gs);
        save(); go('#/akademi/' + existing.collection);
      }
    };
    $('#edFile').onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const parsed = await fileToArticle(file);
        if (!f.title.value.trim()) f.title.value = parsed.title;
        ta.value = parsed.body;
        preview();
      } catch (err) { toast('Dosya okunamadı: ' + err.message); }
    };
    f.onsubmit = (e) => {
      e.preventDefault();
      const author = f.author.value.trim();
      S.profile.name = S.profile.name || author;
      const data = { title: f.title.value.trim(), collection: f.collection.value, author, body: ta.value, updated: now() };
      let a;
      if (existing) { a = Object.assign(existing, data); }
      else {
        a = Object.assign({ id: 'u-' + uid(), created: now(), replyTo: replyTo || null }, data);
        S.articles.push(a);
        S.draft = null;
        if (f.agenda && f.agenda.checked) createAgenda({ kind: 'makale', articleId: a.id, title: a.title });
      }
      save();
      toast(existing ? 'Değişiklikler kaydedildi.' : 'Makale yayımlandı ve gündeme alındı.');
      go('#/makale/' + encodeURIComponent(a.id));
    };
    preview();
  }

  function viewSearch(q) {
    const terms = fold(q).split(/\s+/).filter((t) => t.length >= 2);
    $('#searchInput').value = q;
    if (!terms.length) { main.innerHTML = '<p class="empty">Aramak için en az iki harf yazın.</p>'; return; }
    const phrase = fold(q.trim());
    const results = [];
    for (const a of arts()) {
      const ft = fold(a.title), p = plainOf(a), fb = fold(p);
      if (!terms.every((t) => ft.includes(t) || fb.includes(t))) continue;
      let score = 0;
      for (const t of terms) { if (ft.includes(t)) score += 25; let i = fb.indexOf(t), n = 0; while (i >= 0 && n < 50) { n++; i = fb.indexOf(t, i + t.length); } score += n; }
      if (fb.includes(phrase)) score += 15;
      let at = fb.indexOf(phrase); if (at < 0) at = fb.indexOf(terms[0]);
      const snip = at >= 0 ? p.slice(Math.max(0, at - 90), at + 200) : '';
      results.push({ a, score, snip });
    }
    results.sort((x, y) => y.score - x.score);
    const cons = conceptsAll().filter((c) => terms.every((t) => fold(c.name + ' ' + (c.aliases || []).join(' ')).includes(t)));
    const ag = S.agenda.filter((g) => terms.every((t) => fold(g.title + ' ' + g.text).includes(t)));
    main.innerHTML = `
      <h1 class="page-title">“${esc(q)}”</h1>
      <p class="page-lede">${results.length} eser${cons.length ? `, ${cons.length} kavram` : ''}${ag.length ? `, ${ag.length} gündem maddesi` : ''} bulundu.</p>
      ${cons.length ? `<div class="chips" style="justify-content:center;margin-bottom:1rem">${cons.map((c) => `<a class="chip" href="#/kavram/${esc(c.id)}">◈ ${esc(c.name)}</a>`).join('')}</div>` : ''}
      ${ag.length ? `<h2 class="section-h">Gündem</h2><ul class="list">${ag.map((g) => `<li><div class="grow"><a class="t" href="#/gundem/${esc(g.id)}">⚑ ${esc(g.title)}</a></div></li>`).join('')}</ul>` : ''}
      <ul class="list">${results.slice(0, 150).map((r) => artItem(r.a, { coll: true, snip: r.snip ? '…' + highlight(r.snip, terms) + '…' : '' })).join('')}</ul>
      ${results.length ? '' : '<p class="empty">Hiçbir eserde rastlanmadı. (PDF belgelerde yalnızca başlık aranır.)</p>'}`;
  }

  /* ================================================================ import / export */

  function toMarkdownFile(a) {
    const fm = { title: a.title, collection: coll(a.collection).name, author: a.author || '', date: (a.date || '').slice(0, 10) };
    return '---\n' + Object.entries(fm).filter(([, v]) => v).map(([k, v]) => `${k}: ${String(v).replace(/\n/g, ' ')}`).join('\n') + '\n---\n\n# ' + a.title + '\n\n' + (a.body || '');
  }

  function articlePackage(a) {
    const gs = S.agenda.filter((g) => g.articleId === a.id);
    const comments = { ['a:' + a.id]: S.comments['a:' + a.id] || [] };
    for (const g of gs) comments['g:' + g.id] = S.comments['g:' + g.id] || [];
    return envelope({
      articles: a.user ? S.articles.filter((x) => x.id === a.id) : [],
      notes: { [a.id]: S.notes[a.id] || [] },
      comments, agenda: gs,
    }, 'paket');
  }

  function envelope(data, kind = 'mektup') {
    return { app: 'ecole-d-edina', format: 1, kind, exported: now(), from: S.profile.name || '', data };
  }

  function exportData(parts) {
    const d = {};
    if (parts.includes('articles')) d.articles = S.articles;
    if (parts.includes('notes')) d.notes = S.notes;
    if (parts.includes('comments')) d.comments = S.comments;
    if (parts.includes('agenda')) d.agenda = S.agenda;
    if (parts.includes('concepts')) { d.concepts = S.concepts; d.defs = S.defs; }
    d.deleted = S.deleted;
    return envelope(d);
  }

  function mergeData(d) {
    const st = { articles: 0, notes: 0, comments: 0, agenda: 0, concepts: 0, defs: 0 };
    const dead = new Set(S.deleted.concat(d.deleted || []));
    const ts = (o) => Date.parse(o.updated || o.created || o.date || 0) || 0;
    const mergeArr = (target, incoming, k) => {
      for (const x of incoming || []) {
        if (!x || !x.id || dead.has(x.id)) continue;
        const i = target.findIndex((y) => y.id === x.id);
        if (i < 0) { target.push(x); st[k]++; } else if (ts(x) > ts(target[i])) { target[i] = x; st[k]++; }
      }
    };
    mergeArr(S.articles, d.articles, 'articles');
    mergeArr(S.concepts, d.concepts, 'concepts');
    for (const [k, list] of Object.entries(d.comments || {})) mergeArr(S.comments[k] = S.comments[k] || [], list, 'comments');
    for (const [k, list] of Object.entries(d.notes || {})) mergeArr(S.notes[k] = S.notes[k] || [], list, 'notes');
    for (const g of d.agenda || []) {
      if (!g || !g.id || dead.has(g.id)) continue;
      const cur = S.agenda.find((x) => x.id === g.id);
      if (!cur) { S.agenda.push(g); st.agenda++; continue; }
      const [newer, older] = ts(g) > ts(cur) ? [g, cur] : [cur, g];
      const merged = Object.assign({}, newer, { votes: Object.assign({}, older.votes, newer.votes) });
      if (JSON.stringify(merged) !== JSON.stringify(cur)) { Object.assign(cur, merged); st.agenda++; }
    }
    for (const [k, v] of Object.entries(d.defs || {})) if (v && (!S.defs[k] || ts(v) > ts(S.defs[k]))) { S.defs[k] = v; st.defs++; }
    // apply deletions from the other side
    S.deleted = [...dead];
    S.articles = S.articles.filter((x) => !dead.has(x.id));
    S.agenda = S.agenda.filter((x) => !dead.has(x.id));
    S.concepts = S.concepts.filter((x) => !dead.has(x.id));
    for (const k of Object.keys(S.comments)) S.comments[k] = S.comments[k].filter((x) => !dead.has(x.id));
    for (const k of Object.keys(S.notes)) S.notes[k] = S.notes[k].filter((x) => !dead.has(x.id));
    return st;
  }

  async function fileToArticle(file) {
    const name = file.name.replace(/\.[^.]+$/, '');
    if (/\.docx$/i.test(file.name)) {
      const body = await MD.docxToMarkdown(file);
      const h = body.match(/^#{1,3}\s+(.+)$/m);
      return { title: h && h[1].length < 140 ? h[1].trim() : name.replace(/_/g, ' '), body };
    }
    let text = (await file.text()).replace(/^﻿/, '');
    const meta = {};
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (fm) {
      for (const line of fm[1].split(/\r?\n/)) { const m = line.match(/^(\w+):\s*(.*)$/); if (m) meta[m[1].toLowerCase()] = m[2].trim(); }
      text = text.slice(fm[0].length);
    }
    let title = meta.title;
    const h1 = text.match(/^\s*#\s+(.+)\r?\n/);
    if (h1) { title = title || h1[1].trim(); if (h1[1].trim() === title) text = text.slice(h1[0].length); }
    const cid = meta.collection && (collections().find((c) => fold(c.name) === fold(meta.collection) || c.id === meta.collection) || {}).id;
    return { title: title || name.replace(/_/g, ' '), body: text.trim(), author: meta.author, collection: cid };
  }

  function viewArchive() {
    const size = new Blob([localStorage.getItem(STORE_KEY) || '']).size;
    const counts = {
      articles: S.articles.length, notes: notesAll().length,
      comments: Object.values(S.comments).reduce((n, l) => n + l.length, 0),
      agenda: S.agenda.length, concepts: S.concepts.length + Object.keys(S.defs).length,
    };
    const names = { articles: 'Makalelerim', notes: 'Çıkarımlar', comments: 'Münazaralar', agenda: 'Gündem ve oylar', concepts: 'Kavramlar ve tanımlar' };
    main.innerHTML = `
      <h1 class="page-title">Arşiv</h1>
      <p class="page-lede">Bu uygulama sunucusuzdur: yazdıklarınız bu tarayıcıda saklanır. Bir “mektup” dışa aktarıp başka okurlara gönderin; onlar içe aktardığında makaleler, yorumlar ve oylar birleşir.</p>
      <div class="grid">
        <section class="card"><h3>⇩ Dışa Aktar</h3>
          <form id="exp">${Object.entries(names).map(([k, v]) => `<label style="display:block"><input type="checkbox" name="p" value="${k}" checked> ${v} <span class="muted small">(${counts[k]})</span></label>`).join('')}
            <div class="btn-row" style="margin-top:.6rem"><button class="primary" type="submit">✉ Mektubu indir (.json)</button></div></form>
          <hr style="border:0;border-top:1px dotted var(--rule)">
          <div class="btn-row"><button data-act="mdall" ${S.articles.length ? '' : 'disabled'}>Makalelerim → tek .md</button></div>
        </section>
        <section class="card"><h3>⇪ İçe Aktar</h3>
          <p class="small">Mektup / paket (<b>.json</b>) birleştirilir. <b>.md</b>, <b>.txt</b> ve <b>.docx</b> dosyaları yeni makale olur.</p>
          <label class="field"><span>Belgeler hangi kürsüye eklensin?</span><select id="impColl">${collections().map((c) => `<option value="${esc(c.id)}" ${c.id === 'serbest' ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
          <label class="small" style="display:block"><input type="checkbox" id="impAgenda" checked> Yeni makaleleri gündeme al</label>
          <label class="btn primary" style="margin-top:.6rem">Dosya seç…<input type="file" id="impFile" multiple accept=".json,.md,.markdown,.txt,.docx" hidden></label>
          <div id="drop" class="card" style="margin-top:.8rem;text-align:center;border-style:dashed">ya da dosyaları buraya bırakın</div>
          <div id="impLog" class="small" style="margin-top:.6rem"></div>
        </section>
        <section class="card"><h3>☙ Profil</h3>
          <form id="prof"><label class="field"><span>Okur adınız (yorum, oy ve makalelerde görünür)</span><input type="text" name="n" value="${esc(S.profile.name)}" maxlength="60"></label>
          <button type="submit">Kaydet</button></form>
        </section>
        <section class="card"><h3>⚙ Depo ve Çevrimdışı</h3>
          <p class="small">Yerel veri: ${(size / 1024).toFixed(1)} KB · Okunan eser: ${Object.keys(S.read).length}</p>
          <p class="small" id="swState">Servis çalışanı: denetleniyor…</p>
          <div class="btn-row">
            <button data-act="offline">Tüm görsel ve PDF'leri çevrimdışına al</button>
            <button data-act="clearRead">Okuma geçmişini temizle</button>
            <button class="danger" data-act="wipe">Tüm yerel verileri sil</button>
          </div>
          <div id="offLog" class="small"></div>
        </section>
      </div>`;

    $('#exp').onsubmit = (e) => {
      e.preventDefault();
      const parts = $$('input[name=p]:checked', e.target).map((x) => x.value);
      download(`edina-mektup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(exportData(parts), null, 2));
    };
    $('#prof').onsubmit = (e) => { e.preventDefault(); S.profile.name = e.target.n.value.trim(); save(); toast('Profil kaydedildi.'); };

    const handle = async (files) => {
      const log = $('#impLog');
      const lines = [];
      for (const file of files) {
        try {
          if (/\.json$/i.test(file.name)) {
            const j = JSON.parse(await file.text());
            if (j.app !== 'ecole-d-edina' || !j.data) throw new Error('Cabinet d\'Edina mektubu değil');
            const st = mergeData(j.data);
            lines.push(`✓ ${esc(file.name)}${j.from ? ` (${esc(j.from)})` : ''}: ${Object.entries(st).filter(([, v]) => v).map(([k, v]) => `${v} ${names[k] ? names[k].toLowerCase() : k}`).join(', ') || 'yeni bir şey yok'}`);
          } else {
            const p = await fileToArticle(file);
            const a = { id: 'u-' + uid(), title: p.title, body: p.body, author: p.author || S.profile.name, collection: p.collection || $('#impColl').value, created: now(), updated: now() };
            S.articles.push(a);
            if ($('#impAgenda').checked) createAgenda({ kind: 'makale', articleId: a.id, title: a.title });
            lines.push(`✓ ${esc(file.name)} → <a href="#/makale/${encodeURIComponent(a.id)}">${esc(a.title)}</a>`);
          }
        } catch (err) { lines.push(`✗ ${esc(file.name)}: ${esc(err.message)}`); }
      }
      save();
      log.innerHTML = lines.join('<br>');
    };
    $('#impFile').onchange = (e) => handle(Array.from(e.target.files));
    const drop = $('#drop');
    drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = 'var(--oxblood)'; };
    drop.ondragleave = () => { drop.style.borderColor = ''; };
    drop.ondrop = (e) => { e.preventDefault(); drop.style.borderColor = ''; handle(Array.from(e.dataTransfer.files)); };

    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then((r) => { $('#swState').textContent = 'Servis çalışanı: ' + (r && r.active ? 'etkin — uygulama çevrimdışı açılır.' : 'kayıtlı değil (yerel dosyadan açıldıysa normaldir).'); });
    else $('#swState').textContent = 'Bu tarayıcı servis çalışanını desteklemiyor.';

    main.onclick = async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.dataset.act;
      if (act === 'mdall') download('makalelerim.md', S.articles.map((a) => toMarkdownFile(art(a.id))).join('\n\n<!-- ✦ ✦ ✦ -->\n\n'), 'text/markdown');
      if (act === 'clearRead') { S.read = {}; save(); viewArchive(); }
      if (act === 'wipe' && confirm('Bütün makaleleriniz, çıkarımlarınız, yorumlarınız ve oylarınız bu tarayıcıdan silinecek. Önce mektup olarak yedek aldınız mı?') && confirm('Emin misiniz? Bu işlem geri alınamaz.')) {
        S = blank(); save(); toast('Yerel veriler silindi.'); viewArchive();
      }
      if (act === 'offline') {
        const urls = new Set();
        for (const a of LIB.articles) {
          if (a.file) urls.add(a.file);
          for (const m of (a.body || '').matchAll(/!\[[^\]]*\]\((content\/[^)\s]+)\)/g)) urls.add(m[1]);
        }
        const list = [...urls];
        let done = 0;
        const log = $('#offLog');
        b.disabled = true;
        for (let i = 0; i < list.length; i += 6) {
          await Promise.all(list.slice(i, i + 6).map((u) => fetch(u).then(() => done++).catch(() => {})));
          log.textContent = `${done} / ${list.length} dosya önbellekte`;
        }
        b.disabled = false;
        toast('Belgeler çevrimdışı kullanıma hazır.');
      }
    };
  }

  function notFound(msg) {
    main.innerHTML = `<div class="empty"><p class="page-title">✠</p><p>${esc(msg)}</p><a class="btn" href="#/">Ön sayfaya dön</a></div>`;
  }

  /* ================================================================ router */

  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function route() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, qs] = raw.split('?');
    const parts = path.split('/').map((p) => { try { return decodeURIComponent(p); } catch (e) { return p; } });
    const params = new URLSearchParams(qs || '');
    main.onclick = null;
    $$('.mainnav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === ({ akademi: 'kutuphane', makale: 'kutuphane', kavram: 'kavramlar', ag: 'kavramlar', ara: '' }[parts[0]] ?? (parts[0] || 'home'))));
    const views = {
      '': () => viewHome(),
      kutuphane: () => viewLibrary(),
      akademi: () => viewCollection(parts[1]),
      makale: () => viewArticle(parts[1]),
      kavramlar: () => viewConcepts(),
      kavram: () => viewConcept(parts[1]),
      ag: () => viewGraph(params),
      kronoloji: () => viewTimeline(params),
      sorular: () => viewQuestions(),
      gundem: () => (parts[1] ? viewAgendaItem(parts[1]) : viewAgenda()),
      yaz: () => viewWrite(parts[1], params),
      arsiv: () => viewArchive(),
      ara: () => viewSearch(parts.slice(1).join('/')),
    };
    (views[parts[0]] || (() => notFound('Aradığınız sayfa bu binada yok.')))();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  /* ================================================================ chrome: theme, music, sw */

  function initChrome() {
    $('#today').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const themes = {
      light: { next: 'dark', icon: '☾', title: 'Gaz lambası (koyu tema)', color: '#3a2418' },
      dark: { next: 'vic', icon: '♛', title: 'İmparatorluk kabinesi (Victoria teması)', color: '#1e1611' },
      vic: { next: 'light', icon: '☀', title: 'Gün ışığı (açık tema)', color: '#1c1424' }
    };
    const saved = localStorage.getItem('edina.theme.v2');
    const theme = themes[saved] ? saved : 'vic';
    const setTheme = (t) => {
      document.documentElement.dataset.theme = t;
      $('#themeBtn').textContent = themes[t].icon;
      $('#themeBtn').title = themes[t].title;
      $('meta[name=theme-color]').content = themes[t].color;
    };
    setTheme(theme);
    $('#themeBtn').onclick = () => {
      const t = themes[document.documentElement.dataset.theme].next;
      localStorage.setItem('edina.theme.v2', t);
      setTheme(t);
    };

    $('#searchForm').onsubmit = (e) => {
      e.preventDefault();
      const q = $('#searchInput').value.trim();
      if (q) go('#/ara/' + encodeURIComponent(q));
    };

    const audio = $('#audio'), gram = $('#gramophone');
    let ti = +localStorage.getItem('edina.track') || 0;
    const load = () => { ti = (ti + TRACKS.length) % TRACKS.length; audio.src = TRACKS[ti].file; $('#musicTrack').textContent = TRACKS[ti].title; localStorage.setItem('edina.track', ti); };
    $('#musicTrack').textContent = TRACKS[ti % TRACKS.length].title;
    $('#musicPlay').onclick = () => {
      if (!audio.src) load();
      if (audio.paused) audio.play().catch(() => toast('Plak çalınamadı.')); else audio.pause();
    };
    $('#musicNext').onclick = () => { ti++; load(); audio.play().catch(() => {}); };
    audio.onended = () => { ti++; load(); audio.play().catch(() => {}); };
    audio.onplay = () => gram.classList.add('playing');
    audio.onpause = () => gram.classList.remove('playing');
    audio.volume = 0.6;

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').then((reg) => {
        const ask = (w) => toast('Kıraathanenin yeni baskısı hazır.', 'Yenile', () => w.postMessage('skipWaiting'));
        if (reg.waiting && navigator.serviceWorker.controller) ask(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) ask(w); });
        });
      }).catch(() => {});
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
    }
  }

  async function boot() {
    initChrome();
    updateBadge();
    try {
      const [lib, con, tl] = await Promise.all([
        fetch('content/library.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        fetch('content/concepts.json').then((r) => (r.ok ? r.json() : { categories: {}, concepts: [] })),
        fetch('content/timeline.json').then((r) => (r.ok ? r.json() : TL)).catch(() => TL),
      ]);
      LIB = lib;
      CONC = con;
      TL = tl;
    } catch (e) {
      main.innerHTML = `<div class="empty"><p>Kütüphane yüklenemedi.</p><p class="small">Uygulamayı bir web sunucusu üzerinden açın (ör. GitHub Pages ya da <code>python -m http.server</code>). Doğrudan dosyadan açıldığında tarayıcı içerik dosyalarını okumaya izin vermez.</p></div>`;
      return;
    }
    window.addEventListener('hashchange', route);
    route();
  }

  boot();
})();
