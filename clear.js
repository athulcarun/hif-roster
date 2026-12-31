// Adds an X button at the far right of every text field in the app.
// Pressing it erases the field. Works for fields added later too.
// To skip a field, give it the attribute data-noclear.
(function () {
  const style = document.createElement('style');
  style.textContent = `
    .clr-wrap{position:relative;display:block;width:100%}
    .clr-wrap > input, .clr-wrap > textarea{padding-right:42px!important;width:100%}
    .clr-btn{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:30px;height:30px;
      border:0;border-radius:50%;background:#e2e8f0;color:#475569;font-size:18px;line-height:28px;
      text-align:center;cursor:pointer;padding:0;margin:0;display:none}
    .clr-wrap > textarea + .clr-btn{top:14px;transform:none}
    .clr-btn:hover{background:#cbd5e1}
  `;
  document.head.appendChild(style);

  const FIELDS = 'input[type=text],input[type=search],input[type=password],input:not([type]),textarea';

  function wrap(el) {
    if (el.dataset.clearWrapped || el.hasAttribute('data-noclear')) return;
    if (!el.parentNode) return;
    el.dataset.clearWrapped = '1';

    const box = document.createElement('div');
    box.className = 'clr-wrap';
    el.parentNode.insertBefore(box, el);
    box.appendChild(el);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'clr-btn';
    btn.textContent = '×';
    btn.setAttribute('aria-label', 'Clear this field');
    box.appendChild(btn);

    const sync = () => { btn.style.display = el.value ? 'block' : 'none'; };
    btn.onclick = () => {
      el.value = '';
      sync();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.focus();
    };
    el.addEventListener('input', sync);
    el.addEventListener('focus', sync);
    el.addEventListener('blur', () => setTimeout(sync, 150));
    sync();
  }

  function scan(root) {
    if (root.matches && root.matches(FIELDS)) wrap(root);
    if (root.querySelectorAll) root.querySelectorAll(FIELDS).forEach(wrap);
  }

  function start() {
    scan(document.body);
    new MutationObserver(muts => {
      muts.forEach(m => m.addedNodes.forEach(n => {
        if (n.nodeType === 1) scan(n);
      }));
    }).observe(document.body, { childList: true, subtree: true });
    // Keep the X in step when a page clears a field by code.
    setInterval(() => {
      document.querySelectorAll('.clr-wrap').forEach(box => {
        const el = box.querySelector('input,textarea');
        const btn = box.querySelector('.clr-btn');
        if (el && btn) btn.style.display = el.value ? 'block' : 'none';
      });
    }, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
