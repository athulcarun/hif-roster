// Shared export for every page: PDF (browser print), text, and image (PNG).
// A page gives an options object: { title, subtitle, filename, sections: [{ heading, rows: [{ label, value }] }] }
// Compact layout arranges sections in columns and tightens spacing so it fits on one A4 page.
const HIFExport = (function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fileSafe = s => String(s || 'export').replace(/[\\/:*?"<>|]/g, '_');
  const KEY = 'hifCompact';
  const isCompact = () => localStorage.getItem(KEY) !== 'no';

  const style = document.createElement('style');
  style.textContent = `
    .hif-exp{margin:16px 0 6px}
    .hif-exp .btns{display:flex;gap:8px;flex-wrap:wrap}
    .hif-exp button{flex:1;min-width:120px;font:inherit;font-weight:700;font-size:.92rem;border:0;border-radius:12px;padding:12px 10px;background:#fff;color:#312e81;box-shadow:0 2px 8px rgba(15,23,42,.10);cursor:pointer}
    .hif-exp button.pdf{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff}
    .hif-exp .cmp{display:flex;align-items:center;gap:8px;font-size:.9rem;color:#334155;margin:0 0 8px 2px}
    #hifExportArea{display:none}
    @media print{
      @page{size:A4 portrait;margin:8mm}
      body.hif-exporting > *:not(#hifExportArea){display:none!important}
      body.hif-exporting #hifExportArea{display:block!important;font-family:Arial,sans-serif;color:#000}
      #hifExportArea h1{font-size:14pt;margin:0 0 2px}
      #hifExportArea .sub2{font-size:9.5pt;color:#333;margin:0 0 8px}
      #hifExportArea h2{font-size:11pt;margin:12px 0 4px;border-bottom:1px solid #000;padding-bottom:2px}
      #hifExportArea table{width:100%;border-collapse:collapse;font-size:9.5pt;line-height:1.3}
      #hifExportArea td{padding:2px 6px;border-bottom:1px solid #ccc;vertical-align:top}
      #hifExportArea td.l{width:36%;font-weight:700}
      /* Compact: columns, tight spacing, one page */
      #hifExportArea.cmp .cols{column-count:3;column-gap:12px}
      #hifExportArea.cmp h1{font-size:12pt;margin:0}
      #hifExportArea.cmp .sub2{font-size:8.5pt;margin:0 0 4px}
      #hifExportArea.cmp .sec{break-inside:avoid;display:block;margin:0 0 6px}
      #hifExportArea.cmp h2{font-size:9pt;margin:4px 0 2px}
      #hifExportArea.cmp table{font-size:8pt;line-height:1.15}
      #hifExportArea.cmp td{padding:1px 4px}
      #hifExportArea.cmp td.l{width:40%}
    }`;
  document.head.appendChild(style);

  function toText(o, compact) {
    const out = [o.title || ''];
    if (o.subtitle) out.push(o.subtitle);
    (o.sections || []).forEach(sec => {
      if (!compact) out.push('');
      if (sec.heading) out.push(sec.heading.toUpperCase());
      (sec.rows || []).forEach(r => {
        if (r.label && r.value) out.push(r.label + ': ' + r.value);
        else out.push(r.label || r.value || '');
      });
    });
    return out.join('\n');
  }

  function showText(o) {
    const compact = isCompact();
    const txt = toText(o, compact);
    const ov = document.createElement('div');
    ov.setAttribute('style', 'position:fixed;inset:0;background:rgba(15,23,42,.5);display:flex;align-items:center;justify-content:center;padding:16px;z-index:70');
    ov.innerHTML = '<div style="background:#fff;border-radius:16px;padding:16px;width:100%;max-width:640px">' +
      '<h2 style="margin:0 0 8px;font-size:1.1rem;color:#312e81">Export to text</h2>' +
      '<textarea style="width:100%;height:320px;font:inherit;font-size:.95rem;padding:10px;border:1px solid #cbd5e1;border-radius:10px"></textarea>' +
      '<div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">' +
      '<button data-c style="flex:1;font:inherit;font-weight:700;padding:12px;border:0;border-radius:10px;background:#4f46e5;color:#fff">Copy text</button>' +
      '<button data-d style="flex:1;font:inherit;font-weight:700;padding:12px;border:0;border-radius:10px;background:#e2e8f0">Download .txt</button>' +
      '<button data-x style="font:inherit;padding:12px;border:0;border-radius:10px;background:#e2e8f0">Close</button></div></div>';
    document.body.appendChild(ov);
    const ta = ov.querySelector('textarea');
    ta.value = txt;
    ov.querySelector('[data-x]').onclick = () => ov.remove();
    ov.querySelector('[data-c]').onclick = () => {
      const done = () => alert('Copied. You can paste it anywhere.');
      if (navigator.clipboard) {
        navigator.clipboard.writeText(txt).then(done, () => { ta.select(); document.execCommand('copy'); done(); });
      } else { ta.select(); document.execCommand('copy'); done(); }
    };
    ov.querySelector('[data-d]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
      a.download = fileSafe(o.filename) + '.txt';
      a.click();
    };
  }

  // PDF: the browser's own print window. Choose "Save as PDF" as the destination.
  function toPDF(o, compact) {
    let area = document.getElementById('hifExportArea');
    if (!area) {
      area = document.createElement('div');
      area.id = 'hifExportArea';
      document.body.appendChild(area);
    }
    const body = (o.sections || []).map(sec => `
      <div class="sec"><h2>${esc(sec.heading || '')}</h2>
      <table>${(sec.rows || []).map(r => `<tr>${r.label ? `<td class="l">${esc(r.label)}</td>` : ''}<td>${esc(r.value || '')}</td></tr>`).join('')}</table></div>`).join('');
    area.className = compact ? 'cmp' : '';
    area.innerHTML = `<h1>${esc(o.title || '')}</h1>${o.subtitle ? `<div class="sub2">${esc(o.subtitle)}</div>` : ''}<div class="cols">${body}</div>`;
    document.body.classList.add('hif-exporting');
    const done = () => { document.body.classList.remove('hif-exporting'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  }

  function wrap(ctx, text, maxW) {
    const words = String(text || '').split(' ');
    const lines = [];
    let line = '';
    words.forEach(w => {
      const t = line ? line + ' ' + w : w;
      if (line && ctx.measureText(t).width > maxW) { lines.push(line); line = w; }
      else line = t;
    });
    if (line || !lines.length) lines.push(line);
    return lines;
  }

  // Image: one PNG page. Compact puts sections in three columns; normal uses one column.
  function toPNG(o, compact) {
    const W = compact ? 1400 : 1200;
    const pad = compact ? 32 : 48;
    const cols = compact ? 3 : 1;
    const colGap = compact ? 28 : 0;
    const colW = (W - pad * 2 - colGap * (cols - 1)) / cols;
    const fs = compact ? 20 : 24;
    const lh = compact ? 26 : 34;
    const pad2 = compact ? 6 : 18;
    const headH = compact ? 36 : 46;
    const m = document.createElement('canvas').getContext('2d');

    // Measure every section as a block of lines.
    const sections = (o.sections || []).map(sec => {
      const lines = [];
      (sec.rows || []).forEach(r => {
        m.font = 'bold ' + fs + 'px Arial';
        const tl = r.label ? wrap(m, r.label, colW) : [];
        m.font = fs + 'px Arial';
        const vl = wrap(m, r.value || '', colW);
        lines.push({ tl, vl, h: (tl.length + vl.length) * lh + pad2, label: !!r.label });
      });
      const h = headH + lines.reduce((a, l) => a + l.h, 0) + (compact ? 10 : 22);
      return { heading: sec.heading || '', lines, h, sep: 0 };
    });

    // Place sections into columns, always filling the shortest column first.
    const colH = new Array(cols).fill(0);
    sections.forEach(sec => {
      let c = 0;
      for (let i = 1; i < cols; i++) if (colH[i] < colH[c]) c = i;
      sec.col = c;
      sec.y = colH[c];
      colH[c] += sec.h;
    });

    const top = pad + (compact ? 60 : 90) + (o.subtitle ? (compact ? 26 : 36) : 0);
    const H = top + Math.max(...colH, 0) + pad;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#312e81';
    ctx.font = 'bold ' + (compact ? 30 : 38) + 'px Arial';
    ctx.fillText(o.title || '', pad, pad + (compact ? 30 : 38));
    if (o.subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = (compact ? 20 : 26) + 'px Arial';
      ctx.fillText(o.subtitle, pad, pad + (compact ? 60 : 78));
    }

    sections.forEach(sec => {
      const x0 = pad + sec.col * (colW + colGap);
      let y = top + sec.y;
      ctx.fillStyle = '#4f46e5';
      ctx.font = 'bold ' + (compact ? 17 : 22) + 'px Arial';
      ctx.fillText(sec.heading.toUpperCase(), x0, y + (compact ? 18 : 22));
      ctx.fillStyle = '#c7d2fe';
      ctx.fillRect(x0, y + (compact ? 24 : 32), colW, 2);
      y += headH;
      sec.lines.forEach(l => {
        let ly = y + pad2 / 2 + fs;
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold ' + fs + 'px Arial';
        l.tl.forEach(t => { ctx.fillText(t, x0, ly); ly += lh; });
        ctx.fillStyle = '#1e293b';
        ctx.font = fs + 'px Arial';
        l.vl.forEach(t => { ctx.fillText(t, x0 + (compact ? 0 : 0), ly); ly += lh; });
        y += l.h;
      });
    });

    canvas.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileSafe(o.filename) + '.png';
      a.click();
    }, 'image/png');
  }

  // Buttons for the three exports, plus the Compact choice. getOpts runs at click time.
  function bar(el, getOpts) {
    el.innerHTML = '<div class="hif-exp">' +
      '<label class="cmp"><input type="checkbox" data-cmp' + (isCompact() ? ' checked' : '') + '> Compact (fits one A4 page)</label>' +
      '<div class="btns">' +
      '<button class="pdf" data-f="pdf">Export to PDF</button>' +
      '<button data-f="txt">Export to text</button>' +
      '<button data-f="png">Export to image</button></div></div>';
    el.querySelector('[data-cmp]').onchange = e => {
      localStorage.setItem(KEY, e.target.checked ? 'yes' : 'no');
    };
    el.querySelectorAll('[data-f]').forEach(b => {
      b.onclick = () => {
        const o = getOpts();
        if (!o || !(o.sections || []).some(s => (s.rows || []).length)) {
          alert('There is nothing to export yet.');
          return;
        }
        const compact = isCompact();
        if (b.dataset.f === 'pdf') toPDF(o, compact);
        else if (b.dataset.f === 'txt') showText(o);
        else toPNG(o, compact);
      };
    });
  }

  // Add a fresh export bar at the end of a container.
  function append(container, getOpts) {
    const div = document.createElement('div');
    container.appendChild(div);
    bar(div, getOpts);
    return div;
  }

  return { bar, append, toText, toPDF, toPNG, showText };
})();
