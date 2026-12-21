'use strict';
/**
 * Минимальный безопасный markdown → DOM (без innerHTML).
 * Поддерживает: заголовки #–####, абзацы, списки (- * + и 1.), цитаты, блоки кода ```,
 * линии ---, **жирный**, *курсив*, `код`, ссылки и картинки только по https.
 */
(function (root) {
  const INLINE =
    /(`[^`\n]+`)|(!\[([^\]]*)\]\((https:\/\/[^)\s]+)\))|(\[([^\]]+)\]\((https:\/\/[^)\s]+)\))|(\*\*([^*\n]+)\*\*)|(\*([^*\n]+)\*)/g;
  const LIST = /^\s*([-*+]|\d+\.)\s+(.*)$/;
  const HR = /^(-{3,}|\*{3,})\s*$/;

  function inline(text, opts, doc) {
    const out = [];
    const re = new RegExp(INLINE.source, 'g');
    let last = 0;
    let m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(doc.createTextNode(text.slice(last, m.index)));
      if (m[1]) {
        const c = doc.createElement('code');
        c.textContent = m[1].slice(1, -1);
        out.push(c);
      } else if (m[2]) {
        const img = doc.createElement('img');
        img.src = m[4];
        img.alt = m[3];
        img.loading = 'lazy';
        out.push(img);
      } else if (m[5]) {
        const url = m[7];
        const a = doc.createElement('a');
        a.href = url;
        a.textContent = m[6];
        a.addEventListener('click', (e) => {
          e.preventDefault();
          if (opts.onLink) opts.onLink(url);
        });
        out.push(a);
      } else if (m[8]) {
        const b = doc.createElement('strong');
        b.textContent = m[9];
        out.push(b);
      } else if (m[10]) {
        const em = doc.createElement('em');
        em.textContent = m[11];
        out.push(em);
      }
      last = re.lastIndex;
    }
    if (last < text.length) out.push(doc.createTextNode(text.slice(last)));
    return out;
  }

  function render(md, opts = {}, doc = root.document) {
    const frag = doc.createDocumentFragment();
    const lines = String(md).replace(/\r\n?/g, '\n').split('\n');
    const fill = (el, text) => {
      for (const n of inline(text, opts, doc)) el.append(n);
      return el;
    };
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }

      if (/^```/.test(line)) {
        const buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
        i++;
        const pre = doc.createElement('pre');
        const code = doc.createElement('code');
        code.textContent = buf.join('\n');
        pre.append(code);
        frag.append(pre);
        continue;
      }

      let m = /^(#{1,4})\s+(.*)$/.exec(line);
      if (m) {
        frag.append(fill(doc.createElement('h' + m[1].length), m[2].replace(/\s+#+\s*$/, '')));
        i++;
        continue;
      }

      if (HR.test(line)) {
        frag.append(doc.createElement('hr'));
        i++;
        continue;
      }

      if (/^>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
        frag.append(fill(doc.createElement('blockquote'), buf.join(' ')));
        continue;
      }

      m = LIST.exec(line);
      if (m) {
        const list = doc.createElement(/\d/.test(m[1]) ? 'ol' : 'ul');
        while (i < lines.length && (m = LIST.exec(lines[i]))) {
          list.append(fill(doc.createElement('li'), m[2]));
          i++;
        }
        frag.append(list);
        continue;
      }

      const buf = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(```|#{1,4}\s|>)/.test(lines[i]) &&
        !LIST.test(lines[i]) &&
        !HR.test(lines[i])
      ) {
        buf.push(lines[i++].trim());
      }
      if (!buf.length) buf.push(lines[i++].trim()); // защита от зависания на необычной строке
      frag.append(fill(doc.createElement('p'), buf.join(' ')));
    }
    return frag;
  }

  root.renderMarkdown = render;
})(typeof window !== 'undefined' ? window : globalThis);
