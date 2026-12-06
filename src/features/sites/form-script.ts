import type { PublicForm } from './forms'

/**
 * The script a site pastes: it draws the form inside <div data-crm-form="id"> and sends it with fetch.
 * Every text goes in with textContent (never innerHTML), so nothing typed in the CRM runs as code.
 * The address and the pasted code of today's forms stay the same (tappa 13, choice 3A).
 */
export function formScript(form: PublicForm, endpoint: string, turnstileKey: string | null = null): string {
  const config = {
    id: form.id,
    endpoint,
    fields: form.fields,
    consentText: form.consentText,
    requireConsent: form.requireConsentEmail,
    privacyUrl: form.privacyUrl,
    turnstile: turnstileKey,
  }
  const json = JSON.stringify(config).replace(/</g, '\\u003c')
  return `/* Modulo del CRM: ${form.id} */
(function () {
  var cfg = ${json};
  var css = '.crm-form{display:grid;gap:.75rem;max-width:32rem;font:inherit}.crm-form label{display:grid;gap:.25rem}' +
    '.crm-form input,.crm-form textarea,.crm-form select{font:inherit;padding:.5rem;border:1px solid #767676;border-radius:.375rem}' +
    '.crm-form .crm-check{display:flex;gap:.5rem;align-items:flex-start}.crm-form button{font:inherit;padding:.6rem 1rem;cursor:pointer}' +
    '.crm-form .crm-help{font-size:.875em;opacity:.85}.crm-form .crm-privacy{font-size:.875em}' +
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
    var shownAt = Date.now();
    if (!document.getElementById('crm-form-style')) {
      var st = el('style', { id: 'crm-form-style' }, css);
      document.head.appendChild(st);
    }
    var form = el('form', { 'class': 'crm-form', novalidate: '' });
    var inputs = {};
    cfg.fields.forEach(function (f, i) {
      var id = 'crm-' + cfg.id + '-' + i;
      var helpId = f.help ? id + '-help' : null;
      var label = el('label', { 'for': id, 'class': f.input === 'checkbox' ? 'crm-check' : null });
      var input;
      if (f.input === 'textarea') input = el('textarea', { id: id, name: f.key, rows: '4' });
      else if (f.input === 'select') {
        input = el('select', { id: id, name: f.key });
        input.appendChild(el('option', { value: '' }, 'Scegli…'));
        (f.options || []).forEach(function (o) { input.appendChild(el('option', { value: o }, o)); });
      } else input = el('input', { id: id, name: f.key, type: f.input, autocomplete: f.autocomplete || null });
      if (f.required) { input.setAttribute('required', ''); input.setAttribute('aria-required', 'true'); }
      if (helpId) input.setAttribute('aria-describedby', helpId);
      inputs[f.key] = input;
      // The asterisk is only for the eyes: screen readers already say "required".
      var text = el('span', {}, f.label);
      if (f.required) text.appendChild(el('span', { 'aria-hidden': 'true' }, ' *'));
      if (f.input === 'checkbox') { label.appendChild(input); label.appendChild(text); }
      else { label.appendChild(text); label.appendChild(input); }
      if (helpId) label.appendChild(el('span', { id: helpId, 'class': 'crm-help' }, f.help));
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
      var cl = el('label', { 'class': 'crm-check' });
      consent = el('input', { type: 'checkbox', name: 'consentEmail' });
      cl.appendChild(consent);
      cl.appendChild(el('span', {}, cfg.consentText));
      form.appendChild(cl);
    }
    if (cfg.privacyUrl) {
      var pv = el('p', { 'class': 'crm-privacy' }, 'Inviando il modulo dichiari di aver letto l’');
      var a = el('a', { href: cfg.privacyUrl, target: '_blank', rel: 'noopener' }, 'informativa sulla privacy');
      pv.appendChild(a);
      pv.appendChild(document.createTextNode('.'));
      form.appendChild(pv);
    }
    var ts = null;
    if (cfg.turnstile) {
      ts = el('div', { 'class': 'cf-turnstile', 'data-sitekey': cfg.turnstile });
      form.appendChild(ts);
      if (!document.getElementById('crm-turnstile')) {
        var s = el('script', { id: 'crm-turnstile', src: 'https://challenges.cloudflare.com/turnstile/v0/api.js', async: '' });
        document.head.appendChild(s);
      }
    }
    var button = el('button', { type: 'submit' }, 'Invia');
    form.appendChild(button);
    var status = el('p', { role: 'status', 'aria-live': 'polite' });
    form.appendChild(status);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (cfg.requireConsent && consent && !consent.checked) { status.textContent = 'Per inviare il modulo serve il consenso.'; return; }
      var values = {};
      for (var k in inputs) values[k] = inputs[k].type === 'checkbox' ? inputs[k].checked : inputs[k].value;
      var data = { values: values, website: website.value, consentEmail: consent ? consent.checked : false, t: Date.now() - shownAt };
      if (ts) { var tok = form.querySelector('[name="cf-turnstile-response"]'); data.turnstile = tok ? tok.value : ''; }
      button.disabled = true;
      status.textContent = 'Invio in corso…';
      fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (res.ok) {
            if (res.j.redirectUrl) { window.location.href = res.j.redirectUrl; return; }
            var done = el('p', { role: 'status' }, res.j.message); root.replaceChild(done, form); return;
          }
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
