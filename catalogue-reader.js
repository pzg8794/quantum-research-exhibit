// The HTML contains the complete library. Filtering never turns it into a carousel.
(() => {
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const controls = all('.areas a');
  const search = $('#find');
  const clear = $('#reset');
  const guide = $('#scope');
  const library = $('#library');
  const sections = all('.area');
  const plain = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
  const entries = all('.study').map(article => {
    const section = article.closest('.area');
    const label = controls.find(a => a.hash === '#' + section.id).textContent;
    const keywords = ['.meta span:last-child','h3','p','figcaption'].map(q => article.querySelector(q).textContent);
    const text = plain([label,section.querySelector('h2').textContent,...keywords].join(' '));
    const button = article.querySelector('.show');
    const finding = article.querySelector('p');
    function expand(open) {
      article.classList.toggle('expanded',open);
      finding.hidden = !open;
      button.setAttribute('aria-expanded',String(open));
    }
    expand(false);
    button.hidden = false;
    button.addEventListener('click',() => expand(finding.hidden));
    return {article, section, text, expand};
  });
  let area = '#library';
  function filter() {
    const terms = plain(search.value).split(' ');
    let n = 0;
    for (const a of controls) {
      if (a.hash === area) a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    }
    for (const e of entries) {
      e.article.hidden = (area !== '#library' && area !== '#' + e.section.id)
        || !terms.every(term => e.text.includes(term));
      e.article.classList.remove('first','last');
      if (!e.article.hidden) n++;
    }
    for (const section of sections) {
      const visible = section.querySelectorAll('.study:not([hidden])');
      section.hidden = !visible.length;
      visible[0]?.classList.add('first');
      visible[visible.length-1]?.classList.add('last');
    }
    $('#count').textContent = n === entries.length ? n + ' studies' : n + ' of ' + entries.length + ' studies';
    $('#empty').hidden = n > 0;
    clear.hidden = !search.value;
  }
  function route() {
    const hash = location.hash;
    if (hash === '#scope') {
      guide.open = true;
      guide.scrollIntoView();
      return;
    }
    const target = entries.find(e => '#' + e.article.id === hash);
    area = controls.some(a => a.hash === hash) ? hash : '#library';
    search.value = '';
    filter();
    if (target) {
      target.expand(true);
      target.article.scrollIntoView();
    } else if (hash === area) library.scrollIntoView();
  }
  for (const a of controls) a.addEventListener('click',event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== a.hash) history.pushState(null,'',a.hash);
    route();
  });
  search.addEventListener('input',() => {
    if (location.hash.startsWith('#study-')) history.replaceState(null,'',area);
    filter();
  });
  function reset() { search.value = ''; filter(); search.focus(); }
  clear.onclick = reset;
  search.addEventListener('keydown',event => {
    if (event.key === 'Escape') reset();
    if (event.key === 'Enter') {
      const first = entries.find(e => !e.article.hidden);
      if (first) { first.expand(true); first.article.focus(); }
    }
  });
  guide.addEventListener('toggle',() => {
    if (!guide.open && location.hash === '#scope') history.replaceState(null,'',area);
  });
  window.addEventListener('hashchange',route);
  document.body.classList.add('ready');
  $('.search').hidden = false;
  route();
})();
