/* Minimal, safe Markdown renderer + in-browser .docx -> Markdown importer. */
(function (global) {
  'use strict';

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function safeUrl(u) {
    u = u.trim();
    if (/^(https?:|mailto:|#|content\/|data:image\/(png|jpe?g|gif|webp);)/i.test(u)) return u;
    if (/^[\w./-]+$/.test(u) && !/^\w+:/.test(u)) return u;
    return '#';
  }

  function inline(src) {
    const keep = [];
    const stash = (html) => { keep.push(html); return `\u0000${keep.length - 1}\u0000`; };
    let s = esc(src)
      .replace(/`([^`]+)`/g, (_, c) => stash(`<code>${c}</code>`))
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, u) => stash(`<img src="${safeUrl(u)}" alt="${alt}" loading="lazy">`))
      .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => {
        const url = safeUrl(u);
        const ext = /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : '';
        return stash(`<a href="${url}"${ext}>`) + t + stash('</a>');
      })
      .replace(/\*\*\*(\S(?:.*?\S)?)\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*(\S(?:.*?\S)?)\*\*/g, '<strong>$1</strong>')
      .replace(/__(\S(?:.*?\S)?)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(\S(?:.*?\S)?)\*(?!\*)/g, '$1<em>$2</em>')
      .replace(/(^|[^_\w])_(\S(?:.*?\S)?)_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~(.+?)~~/g, '<del>$1</del>')
      .replace(/ {2,}\n/g, '<br>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[i]);
  }

  function slug(t) {
    return t.toLocaleLowerCase('tr').replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60);
  }

  /* Returns { html, toc:[{level,text,id}] } */
  function render(md) {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    const toc = [];
    const used = {};
    let i = 0;

    const isBlockStart = (l) => /^(#{1,6}\s|>|```|\s*([-*+]|\d+[.)])\s|\|.*\||(-{3,}|\*{3,}|_{3,})\s*$)/.test(l);

    while (i < lines.length) {
      let line = lines[i];
      if (!line.trim()) { i++; continue; }

      if (/^```/.test(line)) {
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push(`<pre><code>${esc(buf.join('\n'))}</code></pre>`);
        continue;
      }
      let m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/);
      if (m) {
        const level = m[1].length;
        const text = inline(m[2]);
        let id = slug(m[2]) || 'b';
        used[id] = (used[id] || 0) + 1;
        if (used[id] > 1) id += '-' + used[id];
        toc.push({ level, text: m[2].replace(/[*_`]+/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim(), id });
        out.push(`<h${level} id="h-${id}">${text}</h${level}>`);
        i++;
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push('<hr>'); i++; continue; }
      if (/^>/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        out.push(`<blockquote>${render(buf.join('\n')).html}</blockquote>`);
        continue;
      }
      if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}/.test(lines[i + 1])) {
        const row = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim()));
        const head = row(line);
        i += 2;
        const body = [];
        while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) body.push(row(lines[i++]));
        out.push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
        continue;
      }
      if (/^\s*([-*+]|\d+[.)])\s/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*([-*+]|\d+[.)])\s/.test(lines[i])) {
          const lm = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
          items.push({ depth: Math.floor(lm[1].replace(/\t/g, '  ').length / 2), ordered: /\d/.test(lm[2]), text: lm[3] });
          i++;
          while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*+]|\d+[.)])\s/.test(lines[i])) items[items.length - 1].text += ' ' + lines[i++].trim();
        }
        out.push(renderList(items));
        continue;
      }
      const buf = [line];
      i++;
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(lines[i++]);
      const para = buf.join('\n');
      if (/^!\[[^\]]*\]\([^)]+\)$/.test(para.trim())) out.push(`<figure>${inline(para.trim())}</figure>`);
      else out.push(`<p>${inline(para)}</p>`);
    }
    return { html: out.join('\n'), toc };
  }

  function renderList(items) {
    let html = '';
    const stack = [];
    for (const it of items) {
      while (stack.length && stack[stack.length - 1].depth > it.depth) html += `</li></${stack.pop().tag}>`;
      const top = stack[stack.length - 1];
      if (!top || top.depth < it.depth) {
        const tag = it.ordered ? 'ol' : 'ul';
        stack.push({ depth: it.depth, tag });
        html += `<${tag}>`;
      } else html += '</li>';
      html += `<li>${inline(it.text)}`;
    }
    while (stack.length) html += `</li></${stack.pop().tag}>`;
    return html;
  }

  function plain(md) {
    return String(md || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[#>*_`|~]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ------------------------------------------------------------ zip / docx */

  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZip(buf) {
    const dv = new DataView(buf);
    let eocd = -1;
    for (let p = buf.byteLength - 22; p >= Math.max(0, buf.byteLength - 66000); p--) {
      if (dv.getUint32(p, true) === 0x06054b50) { eocd = p; break; }
    }
    if (eocd < 0) throw new Error('Geçerli bir .docx (zip) dosyası değil');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const files = {};
    const dec = new TextDecoder();
    for (let n = 0; n < count; n++) {
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true);
      const xlen = dv.getUint16(p + 30, true);
      const clen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(buf, p + 46, nlen));
      files[name] = { method, csize, local };
      p += 46 + nlen + xlen + clen;
    }
    return {
      names: Object.keys(files),
      async read(name) {
        const f = files[name];
        if (!f) return null;
        const start = f.local + 30 + dv.getUint16(f.local + 26, true) + dv.getUint16(f.local + 28, true);
        const raw = new Uint8Array(buf, start, f.csize);
        return f.method === 0 ? raw.slice() : inflateRaw(raw);
      },
    };
  }

  async function docxToMarkdown(file) {
    const zip = await readZip(await file.arrayBuffer());
    const xml = await zip.read('word/document.xml');
    if (!xml) throw new Error('word/document.xml bulunamadı');
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), 'application/xml');
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const q = (el, tag) => el.getElementsByTagNameNS(W, tag);
    const val = (el) => el && el.getAttributeNS(W, 'val');
    const on = (rpr, tag) => { const e = rpr && q(rpr, tag)[0]; return !!e && !['0', 'false'].includes(val(e)); };
    const out = [];
    const body = q(doc, 'body')[0];
    for (const p of Array.from(body.children)) {
      if (p.localName === 'tbl') {
        const rows = Array.from(q(p, 'tr')).map((tr) => Array.from(q(tr, 'tc')).map((tc) => tc.textContent.replace(/\|/g, '/').trim()));
        if (rows.length) {
          out.push('| ' + rows[0].join(' | ') + ' |', '|' + '---|'.repeat(rows[0].length));
          rows.slice(1).forEach((r) => out.push('| ' + r.join(' | ') + ' |'));
          out.push('');
        }
        continue;
      }
      if (p.localName !== 'p') continue;
      let text = '';
      for (const r of Array.from(q(p, 'r'))) {
        const rpr = q(r, 'rPr')[0];
        let t = '';
        for (const c of Array.from(r.children)) {
          if (c.localName === 't') t += c.textContent;
          else if (c.localName === 'tab') t += ' ';
          else if (c.localName === 'br') t += '  \n';
        }
        if (!t.trim()) { text += t; continue; }
        const b = on(rpr, 'b'), it = on(rpr, 'i');
        const mark = b && it ? '***' : b ? '**' : it ? '*' : '';
        const lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0];
        text += lead + mark + t.trim() + mark + trail;
      }
      text = text.replace(/\*\*\*\*/g, '').trim();
      if (!text) { out.push(''); continue; }
      const style = val(q(p, 'pStyle')[0]) || '';
      const h = style.match(/heading\s?(\d)|Title/i);
      if (h) out.push('#'.repeat(Math.min((+h[1] || 1) + 1, 5)) + ' ' + text.replace(/\*/g, ''), '');
      else if (q(p, 'numPr').length || /List/i.test(style)) out.push('- ' + text);
      else out.push(text, '');
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  global.MD = { render, inline, esc, plain, slug, docxToMarkdown };
})(window);
