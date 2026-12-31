// Shared export for every page: PDF (browser print), text, and image (PNG).
// A page gives an options object: { title, subtitle, filename, sections: [{ heading, rows: [{ label, value }] }] }
const HIFExport = (function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fileSafe = s => String(s || 'export').replace(/[\\/:*?"<>|]/g, '_');

  const style = document.createElement('style');
  style.textContent = `
    .hif-exp{display:flex;gap:8px;flex-wrap:wrap;margin:16px 0 6px}
    .hif-exp button{flex:1;min-width:120px;font:inherit;font-weight:700;font-size:.92rem;border:0;border-radius:12px;padding:12px 10px;background:#fff;color:#312e81;box-shadow:0 2px 8px rgba(15,23,42,.10);cursor:pointer}
    .hif-exp button.pdf{background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff}
    #hifExportArea{display:none}
    @media print{
      @page{size:A4 portrait;margin:10mm}
      body.hif-exporting > *:not(#hifExportArea){display:none!important}
      body.hif-exporting #hifExportArea{display:block!important;font-family:Arial,sans-serif;color:#000}
      #hifExportArea h1{font-size:14pt;margin:0 0 2px}
      #hifExportArea .sub2{font-size:9.5pt;color:#333;margin:0 0 8px}
      #hifExportArea h2{font-size:11pt;margin:12px 0 4px;border-bottom:1px solid #000;padding-bottom:2px}
      #hifExportArea table{width:100%;border-collapse:collapse;font-size:9.5pt;line-height:1.3}
      #hifExportArea td{padding:2px 6px;border-bottom:1px solid #ccc;vertical-align:top}
      #hifExportArea td.l{width:36%;font-weight:700}
    }`;
  document.head.appendChild(style);

  function toText(o) {
    const out = [o.title || ''];
    if (o.subtitle) out.push(o.subtitle);
    (o.sections || []).forEach(sec => {
      out.push('');
      if (sec.heading) out.push(sec.heading.toUpperCase());
      (sec.rows || []).forEach(r => {
        if (r.label && r.value) out.push(r.label + ': ' + r.value);
        else out.push(r.label || r.value || '');
      });
    });
    return out.join('\n');
  }

  function showText(o) {
    const txt = toText(o);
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
  function toPDF(o) {
    let area = document.getElementById('hifExportArea');
    if (!area) {
      area = document.createElement('div');
      area.id = 'hifExportArea';
      document.body.appendChild(area);
    }
    const body = (o.sections || []).map(sec => `
      <h2>${esc(sec.heading || '')}</h2>
      <table>${(sec.rows || []).map(r => `<tr>${r.label ? `<td class="l">${esc(r.label)}</td>` : ''}<td>${esc(r.value || '')}</td></tr>`).join('')}</table>`).join('');
    area.innerHTML = `<h1>${esc(o.title || '')}</h1>${o.subtitle ? `<div class="sub2">${esc(o.subtitle)}</div>` : ''}${body}`;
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

  // Image: one PNG page with every section.
  function toPNG(o) {
    const W = 1200, pad = 48, colT = 360, gap = 24, colN = W - pad * 2 - colT - gap;
    const lh = 34;
    const m = document.createElement('canvas').getContext('2d');
    const blocks = [];
    let y = pad + 90 + (o.subtitle ? 36 : 0);
    (o.sections || []).forEach(sec => {
      blocks.push({ kind: 'head', text: sec.heading || '', y });
      y += 46;
      (sec.rows || []).forEach(r => {
        m.font = 'bold 24px Arial';
        const tl = r.label ? wrap(m, r.label, colT) : [];
        m.font = '24px Arial';
        const vl = wrap(m, r.value || '', r.label ? colN : W - pad * 2);
        const h = Math.max(tl.length, vl.length, 1) * lh + 18;
        blocks.push({ kind: 'row', tl, vl, y, h, full: !r.label });
        y += h;
      });
      y += 22;
    });
    const H = y + pad;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#312e81';
    ctx.font = 'bold 38px Arial';
    ctx.fillText(o.title || '', pad, pad + 38);
    if (o.subtitle) {
      ctx.fillStyle = '#475569';
      ctx.font = '26px Arial';
      ctx.fillText(o.subtitle, pad, pad + 78);
    }
    blocks.forEach(b => {
      if (b.kind === 'head') {
        ctx.fillStyle = '#4f46e5';
        ctx.font = 'bold 22px Arial';
        ctx.fillText(b.text.toUpperCase(), pad, b.y + 22);
        ctx.fillStyle = '#c7d2fe';
        ctx.fillRect(pad, b.y + 32, W - pad * 2, 2);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 24px Arial';
        b.tl.forEach((l, k) => ctx.fillText(l, pad, b.y + 30 + k * lh));
        ctx.fillStyle = '#1e293b';
        ctx.font = '24px Arial';
        const x = b.full ? pad : pad + colT + gap;
        b.vl.forEach((l, k) => ctx.fillText(l, x, b.y + 30 + k * lh));
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(pad, b.y + b.h - 4, W - pad * 2, 1);
      }
    });
    canvas.toBlob(blob => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileSafe(o.filename) + '.png';
      a.click();
    }, 'image/png');
  }

  // Buttons for the three exports. getOpts is called at click time so the content is always current.
  function bar(el, getOpts) {
    el.innerHTML = '<div class="hif-exp">' +
      '<button class="pdf" data-f="pdf">Export to PDF</button>' +
      '<button data-f="txt">Export to text</button>' +
      '<button data-f="png">Export to image</button></div>';
    el.querySelectorAll('[data-f]').forEach(b => {
      b.onclick = () => {
        const o = getOpts();
        if (!o || !(o.sections || []).some(s => (s.rows || []).length)) {
          alert('There is nothing to export yet.');
          return;
        }
        if (b.dataset.f === 'pdf') toPDF(o);
        else if (b.dataset.f === 'txt') showText(o);
        else toPNG(o);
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
