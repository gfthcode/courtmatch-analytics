(() => {
  const controls = Array.from(document.querySelectorAll('.metrics button'));
  const status = document.querySelector('#status');
  const manual = document.querySelector('#permalink');
  const language = document.querySelector('.switch');
  const link = new URL(document.querySelector('[rel="canonical"]').href);
  function select(control) {
    for (const button of controls) {
      const active = button === control;
      button.setAttribute('aria-pressed', String(active));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !active;
    }
    const metric = control.getAttribute('aria-controls');
    link.search = metric === 'rate' ? '' : '?metric=' + metric;
    const otherLanguage = new URL(language.href);
    otherLanguage.search = link.search;
    language.href = otherLanguage.href;
    status.textContent = '';
    manual.hidden = true;
  }
  const metric = new URL(location.href).searchParams.get('metric');
  select(controls.find(button => button.getAttribute('aria-controls') === metric) || controls[0]);
  for (const button of controls) button.addEventListener('click', () => {
    select(button);
    history.replaceState(null, '', location.pathname + link.search);
  });
  const copy = document.querySelector('#copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(link.href);
      status.textContent = copy.dataset.success;
      manual.hidden = true;
    } catch {
      manual.value = link.href;
      manual.hidden = false;
      manual.select();
      status.textContent = copy.dataset.fallback;
    }
  });
})();
