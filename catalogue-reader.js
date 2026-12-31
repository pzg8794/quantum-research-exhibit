// The static articles are the source of truth, including when printed or read without JS.
(() => {
  const $ = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const studies = all('.study');
  const areas = all('.areas a');
  const menu = $('.menu');
  const input = $('#find');
  const index = $('#index');
  const reader = $('#reader');
  const pager = $('.pager');
  const guide = $('#scope');
  const library = $('#library');
  const normalize = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
  const entries = studies.map(study => {
    const topic = study.closest('.area');
    const title = study.querySelector('h3').textContent;
    const code = study.querySelector('.meta span:last-child').textContent;
    const label = areas.find(a => a.hash === '#' + topic.id).textContent;
    const text = normalize([code,title,topic.querySelector('h2').textContent,label,
      study.querySelector('p').textContent,study.querySelector('figcaption').textContent].join(' '));
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = '#' + study.id;
    const meta = document.createElement('span');
    meta.textContent = code;
    link.append(meta, title, $('#next svg').cloneNode(true));
    item.append(link);
    $('#index ol').append(item);
    return {study, topic, title, text, item};
  });

  let active = entries[0];
  let area = 'library';
  function group() {
    return entries.filter(e => area === 'library' || e.topic.id === area);
  }
  function chooseArea(id) {
    area = id;
    for (const a of areas) {
      if (a.hash === '#' + id) a.setAttribute('aria-current','true');
      else a.removeAttribute('aria-current');
    }
  }
  function read(entry) {
    active = entry;
    const list = group();
    const number = String(list.indexOf(entry)+1).padStart(2,'0') + ' / ' + list.length;
    for (const e of entries) e.study.hidden = e !== entry;
    for (const section of all('.area')) section.hidden = section !== entry.topic;
    entry.study.querySelector('.position').textContent = number;
    input.value = '';
    index.hidden = true;
    reader.hidden = pager.hidden = false;
    $('.live').textContent = number + ': ' + entry.title;
  }
  function browse() {
    const terms = normalize(input.value).split(' ');
    let matches = 0;
    for (const e of entries) {
      e.item.hidden = !terms.every(term => e.text.includes(term));
      if (!e.item.hidden) matches++;
    }
    index.hidden = false;
    reader.hidden = pager.hidden = true;
    $('#empty').hidden = matches !== 0;
    $('#count').textContent = input.value.trim() ? matches + (matches === 1 ? ' study' : ' studies') : 'Searchable index';
  }
  // Change the study without making readers lose their place to a fragment jump.
  function focusReader() {
    if (library.getBoundingClientRect().top < 0 || matchMedia('(max-width: 850px)').matches) {
      library.scrollIntoView({block:'start'});
    }
  }
  function step(by) {
    const list = group();
    const entry = list[(list.indexOf(active) + by + list.length) % list.length];
    read(entry);
    history.replaceState({area}, '', '#' + entry.study.id);
    focusReader();
  }
  function showGuide() {
    menu.setAttribute('aria-expanded','false');
    guide.open = true;
    guide.scrollIntoView({block:'start'});
    guide.querySelector('summary').focus({preventScroll:true});
  }
  function followHash() {
    const id = location.hash.slice(1);
    if (id === 'scope') { showGuide(); return; }
    const match = entries.find(e => e.study.id === id);
    const topic = areas.find(a => a.hash === '#' + id);
    chooseArea(topic ? id : match && history.state?.area === match.topic.id ? match.topic.id : 'library');
    read(match || group()[0]);
    if (id && (match || topic)) library.scrollIntoView({block:'start'});
  }

  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#browse').onclick = () => {
    chooseArea('library');
    browse();
    library.scrollIntoView({block:'start'});
    input.focus({preventScroll:true});
  };
  function closeIndex() {
    read(active);
    history.replaceState({area},'', '#' + active.study.id);
    active.study.focus({preventScroll:true});
    focusReader();
  }
  $('#close-index').onclick = closeIndex;
  $('#reset').onclick = () => { input.value = ''; browse(); input.focus(); };
  input.oninput = () => {
    chooseArea('library');
    if (input.value.trim()) browse();
    else {
      read(active);
      history.replaceState({area},'', '#' + active.study.id);
    }
  };
  input.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (index.hidden) browse();
      else $('#index li:not([hidden]) a')?.click();
    }
  };
  index.querySelector('ol').onclick = event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.pushState(null,'',link.hash);
    followHash();
    active.study.focus({preventScroll:true});
  };
  areas.forEach(a => a.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    chooseArea(a.hash.slice(1));
    read(group()[0]);
    history.pushState({area},'',a.hash);
    focusReader();
  }));
  menu.onclick = () => menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (!index.hidden) closeIndex();
    else if (menu.getAttribute('aria-expanded') === 'true') {
      menu.setAttribute('aria-expanded','false');
      menu.focus();
    }
  });
  all('a[href="#scope"]').forEach(a => a.addEventListener('click', event => {
    if (location.hash === '#scope') { event.preventDefault(); showGuide(); }
  }));
  guide.addEventListener('toggle', () => {
    if (!guide.open && location.hash === '#scope') {
      history.replaceState({area},'', '#' + active.study.id);
      read(active);
      focusReader();
      active.study.focus({preventScroll:true});
    }
  });
  window.addEventListener('hashchange', followHash);
  document.body.classList.add('ready');
  $('.search').hidden = menu.hidden = false;
  followHash();
})();
