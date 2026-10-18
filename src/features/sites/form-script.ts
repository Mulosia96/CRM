import type { FormRow } from './forms'

const LABELS = { name: 'Nome e cognome', email: 'Email', phone: 'Telefono', message: 'Messaggio' } as const

/**
 * The script a site pastes: it draws the form inside <div data-crm-form="id"> and sends it with fetch.
 * Every text goes in with textContent (never innerHTML), so nothing typed in the CRM runs as code.
 */
export function formScript(form: FormRow, endpoint: string): string {
  const config = {
    id: form.id,
    endpoint,
    fields: form.fields.map(f => ({ key: f, label: LABELS[f] })),
    consentText: form.consentText,
    requireConsent: form.requireConsentEmail,
  }
  const json = JSON.stringify(config).replace(/</g, '\\u003c')
  return `/* Modulo del CRM: ${form.id} */
(function () {
  var cfg = ${json};
  var css = '.crm-form{display:grid;gap:.75rem;max-width:32rem;font:inherit}.crm-form label{display:grid;gap:.25rem}' +
    '.crm-form input,.crm-form textarea{font:inherit;padding:.5rem;border:1px solid #bbb;border-radius:.375rem}' +
    '.crm-form .crm-consent{display:flex;gap:.5rem;align-items:flex-start}.crm-form button{font:inherit;padding:.6rem 1rem;cursor:pointer}' +
    '.crm-form .crm-hp{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}';
  function el(tag, props, text) {
    var n = document.createElement(tag);
    for (var k in props) if (props[k] !== undefined && props[k] !== null) n.setAttribute(k, props[k]);
    if (text) n.textContent = text;
    return n;
  }
  function build(root) {
    if (root.getAttribute('data-crm-ready')) return;
    root.setAttribute('data-crm-ready', '1');
    if (!document.getElementById('crm-form-style')) {
      var st = el('style', { id: 'crm-form-style' }, css);
      document.head.appendChild(st);
    }
    var form = el('form', { 'class': 'crm-form', novalidate: '' });
    var inputs = {};
    cfg.fields.forEach(function (f) {
      var id = 'crm-' + cfg.id + '-' + f.key;
      var label = el('label', { 'for': id });
      label.appendChild(el('span', {}, f.label));
      var input = f.key === 'message'
        ? el('textarea', { id: id, name: f.key, rows: '4' })
        : el('input', { id: id, name: f.key, type: f.key === 'email' ? 'email' : f.key === 'phone' ? 'tel' : 'text',
            autocomplete: f.key === 'name' ? 'name' : f.key === 'email' ? 'email' : f.key === 'phone' ? 'tel' : null });
      inputs[f.key] = input;
      label.appendChild(input);
      form.appendChild(label);
    });
    var hp = el('div', { 'class': 'crm-hp', 'aria-hidden': 'true' });
    var hpLabel = el('label', {}, 'Lascia vuoto questo campo');
    var website = el('input', { name: 'website', type: 'text', tabindex: '-1', autocomplete: 'off' });
    hpLabel.appendChild(website);
    hp.appendChild(hpLabel);
    form.appendChild(hp);
    var consent = null;
    if (cfg.consentText) {
      var cl = el('label', { 'class': 'crm-consent' });
      consent = el('input', { type: 'checkbox', name: 'consentEmail' });
      cl.appendChild(consent);
      cl.appendChild(el('span', {}, cfg.consentText));
      form.appendChild(cl);
    }
    var button = el('button', { type: 'submit' }, 'Invia');
    form.appendChild(button);
    var status = el('p', { role: 'status', 'aria-live': 'polite' });
    form.appendChild(status);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cfg.requireConsent && consent && !consent.checked) { status.textContent = 'Per inviare il modulo serve il consenso.'; return; }
      var data = { website: website.value, consentEmail: consent ? consent.checked : false };
      for (var k in inputs) data[k] = inputs[k].value;
      button.disabled = true;
      status.textContent = 'Invio in corso…';
      fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (res.ok) { var done = el('p', { role: 'status' }, res.j.message); root.replaceChild(done, form); return; }
          status.textContent = (res.j && res.j.error) || 'Invio non riuscito, riprova.';
          button.disabled = false;
        })
        .catch(function () { status.textContent = 'Invio non riuscito: controlla la connessione e riprova.'; button.disabled = false; });
    });
    root.appendChild(form);
  }
  function start() {
    var nodes = document.querySelectorAll('[data-crm-form="' + cfg.id + '"]');
    for (var i = 0; i < nodes.length; i++) build(nodes[i]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
`
}
