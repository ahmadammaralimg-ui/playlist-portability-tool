  // --- ROUTER, SIDEBAR AND TOP BAR ---
  const VIEWS = ['home', 'export', 'library', 'search'];
  let currentView = 'home';

  function renderView(name) {
    if (!VIEWS.includes(name)) name = 'home';
    currentView = name;
    VIEWS.forEach(v => { document.getElementById('view-' + v).hidden = v !== name; });
    document.querySelectorAll('.rail-btn').forEach(b => b.classList.toggle('active', b.dataset.view === name));
    window.scrollTo(0, 0);
  }

  // Changing the hash fires "hashchange", which draws the view (so the Back button works too).
  function showView(name) {
    if (location.hash.slice(1) === name) renderView(name);
    else location.hash = name;
  }

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  function initRouter() {
    if (window.matchMedia('(max-width: 800px)').matches) document.getElementById('shell').classList.add('side-hidden');
    renderView(location.hash.slice(1));
  }

  window.addEventListener('hashchange', () => renderView(location.hash.slice(1)));

  document.addEventListener('click', (e) => {
    const menu = document.getElementById('account-menu');
    if (!e.target.closest('.menu-wrap') || e.target.closest('.menu-item')) menu.classList.remove('open');

    const nav = e.target.closest('[data-view]');
    if (nav) { e.preventDefault(); return showView(nav.dataset.view); }

    const go = e.target.closest('[data-go]');
    if (go) {
      if (go.dataset.go === 'create') return openCreate();
      if (go.dataset.go === 'library-add') { showView('library'); return document.getElementById('search-input').focus(); }
      return showView(go.dataset.go);
    }

    const btn = e.target.closest('button');
    const id = btn ? btn.id : '';
    if (id === 'menu-toggle') document.getElementById('shell').classList.toggle('side-hidden');
    if (id === 'avatar-btn') menu.classList.toggle('open');
    if (id === 'menu-login') openLogin();
    if (id === 'menu-profile') openProfile();
    if (id === 'menu-logout') logout();
    if (id === 'about-btn') document.getElementById('about-overlay').classList.add('open');
  });
