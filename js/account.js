  // --- ACCOUNTS: local-first profiles (this device) or an optional server account ---
  // Only light data is stored: student status, liked songs and saved playlists.
  const emptyUserData = () => ({ student: { isStudent: false, school: '' }, liked: [], playlists: [] });
  let session = null;                       // { provider: 'local' | 'server', id, name, token? }
  let userData = emptyUserData();
  let loginProvider = 'local';
  let loginMode = 'login';                  // 'login' or 'signup'

  const serverEnabled = () => Boolean((CONFIG.SERVER_URL || '').trim());
  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const localAccounts = () => readJson('mp_accounts', []);
  const dataKey = (s) => `mp_data_${s.provider}_${s.id}`;

  function normalizeData(d) {
    const base = emptyUserData();
    if (!d || typeof d !== 'object') return base;
    return {
      student: { ...base.student, ...(d.student || {}) },
      liked: Array.isArray(d.liked) ? d.liked : [],
      playlists: Array.isArray(d.playlists) ? d.playlists : []
    };
  }

  // --- Local provider: profiles stored in this browser ---
  const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

  async function hashPasscode(pass, saltB64) {
    const salt = saltB64 ? Uint8Array.from(atob(saltB64), c => c.charCodeAt(0)) : window.crypto.getRandomValues(new Uint8Array(16));
    const key = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
    return { salt: toB64(salt), hash: toB64(bits) };
  }

  async function localSignup(name, pass) {
    const accounts = localAccounts();
    if (accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) throw new Error('That name is already used on this device.');
    const acc = { id: randomString(9), name, salt: null, hash: null };
    if (pass) Object.assign(acc, await hashPasscode(pass));
    accounts.push(acc);
    localStorage.setItem('mp_accounts', JSON.stringify(accounts));
    return { provider: 'local', id: acc.id, name: acc.name };
  }

  async function localLogin(name, pass) {
    const acc = localAccounts().find(a => a.name.toLowerCase() === name.toLowerCase());
    if (!acc) throw new Error('No profile with that name on this device.');
    if (acc.hash) {
      const { hash } = await hashPasscode(pass || '', acc.salt);
      if (hash !== acc.hash) throw new Error('Wrong passcode.');
    }
    return { provider: 'local', id: acc.id, name: acc.name };
  }

  // --- Server provider: expects POST /auth/login, POST /auth/register, GET and PUT /me/data (see README) ---
  async function serverRequest(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}) };
    const res = await fetch(CONFIG.SERVER_URL.trim().replace(/\/$/, '') + path, { ...opts, headers });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 && session) { logout(); throw new Error('Session expired. Please log in again.'); }
    if (!res.ok) throw new Error(data.error || data.message || `Server returned ${res.status}`);
    return data;
  }

  async function serverAuth(kind, email, password) {
    const d = await serverRequest('/auth/' + kind, { method: 'POST', body: JSON.stringify({ email, password }) });
    if (!d.token) throw new Error('The server did not return a token.');
    return { provider: 'server', id: String(d.user?.id ?? email), name: d.user?.name || email, token: d.token };
  }

  // --- Session ---
  function restoreSession() {
    const s = readJson('mp_session', null);
    const valid = s && (s.provider === 'server' ? serverEnabled() : localAccounts().some(a => a.id === s.id));
    if (!valid) { localStorage.removeItem('mp_session'); return; }
    session = s;
    userData = normalizeData(readJson(dataKey(s), null));
  }

  async function finishLogin(s) {
    session = s;
    localStorage.setItem('mp_session', JSON.stringify(s));
    userData = normalizeData(readJson(dataKey(s), null));
    if (s.provider === 'server') {
      try {
        userData = normalizeData(await serverRequest('/me/data'));
        localStorage.setItem(dataKey(s), JSON.stringify(userData));
      } catch { /* new account or offline: keep the local copy */ }
    }
    renderAccountUI();
  }

  function logout() {
    session = null;
    userData = emptyUserData();
    localStorage.removeItem('mp_session');
    renderAccountUI();
    toast('Logged out');
  }

  // Saves on this device and, for server accounts, syncs to the server too.
  function persistUserData() {
    if (!session) return;
    localStorage.setItem(dataKey(session), JSON.stringify(userData));
    if (session.provider === 'server') {
      serverRequest('/me/data', { method: 'PUT', body: JSON.stringify(userData) })
        .catch(() => toast('Could not sync with the server. Saved on this device.'));
    }
  }

  // --- Top bar, menu and home page text ---
  function renderAccountUI() {
    const initial = session ? (session.name.trim()[0] || '?').toUpperCase() : '';
    document.getElementById('avatar-ico').hidden = Boolean(session);
    document.getElementById('avatar-initial').hidden = !session;
    document.getElementById('avatar-initial').textContent = initial;
    document.getElementById('menu-name').textContent = session
      ? `${session.name}${userData.student.isStudent ? ' · Student' : ''}`
      : 'Not logged in';
    document.getElementById('menu-profile').hidden = !session;
    document.getElementById('menu-login').hidden = Boolean(session);
    document.getElementById('menu-logout').hidden = !session;
    document.getElementById('welcome').textContent = session ? `Welcome back, ${session.name}` : 'Welcome to Music Porter';
    renderLibrary();
  }

  // --- Log in / Sign up modal ---
  function openLogin(message) {
    loginMode = 'login';
    if (loginProvider === 'server' && !serverEnabled()) loginProvider = 'local';
    syncLoginForm();
    const note = document.getElementById('login-note');
    note.textContent = message || '';
    note.hidden = !message;
    document.getElementById('login-error').textContent = '';
    document.getElementById('login-pass').value = '';
    document.getElementById('login-overlay').classList.add('open');
    document.getElementById('login-name').focus();
  }

  function syncLoginForm() {
    const server = loginProvider === 'server';
    const signup = loginMode === 'signup';
    document.getElementById('login-provider').hidden = !serverEnabled();
    document.querySelectorAll('#login-provider [data-provider]').forEach(b => b.classList.toggle('on', b.dataset.provider === loginProvider));
    document.getElementById('login-title').textContent = signup ? (server ? 'Create account' : 'Create profile') : 'Log in';
    document.getElementById('login-name-label').textContent = server ? 'Email' : 'Profile name';
    document.getElementById('login-name').type = server ? 'email' : 'text';
    document.getElementById('login-pass-label').textContent = server ? 'Password' : 'Passcode (optional)';
    document.getElementById('login-pass').autocomplete = signup ? 'new-password' : 'current-password';
    document.getElementById('login-hint').textContent = server
      ? 'Signs in to your server account. Your liked songs and playlists sync there.'
      : 'Saved only in this browser on this computer. A passcode is optional and only locks the profile inside this app.';
    document.getElementById('login-submit').textContent = signup ? 'Create and log in' : 'Log in';
    document.getElementById('login-switch').textContent = signup ? 'Already have one? Log in' : (server ? 'New here? Create an account' : 'New here? Create a profile');

    const profiles = localAccounts();
    const chips = document.getElementById('local-profiles');
    chips.hidden = server || signup || !profiles.length;
    chips.innerHTML = profiles.map(a => `<button class="chip" data-profile="${escapeHtml(a.name)}">${escapeHtml(a.name)}</button>`).join('');
  }

  async function submitLogin() {
    const server = loginProvider === 'server';
    const name = document.getElementById('login-name').value.trim();
    const pass = document.getElementById('login-pass').value;
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-submit');
    errEl.textContent = '';
    if (!name) { errEl.textContent = server ? 'Enter your email.' : 'Enter a profile name.'; return; }
    if (server && !pass) { errEl.textContent = 'Enter your password.'; return; }

    btn.disabled = true;
    try {
      let s;
      if (server) s = await serverAuth(loginMode === 'login' ? 'login' : 'register', name, pass);
      else s = loginMode === 'login' ? await localLogin(name, pass) : await localSignup(name, pass);
      await finishLogin(s);
      document.getElementById('login-pass').value = '';
      closeModals();
      toast(`Welcome, ${s.name}`);
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      btn.disabled = false;
    }
  }

  // --- Profile settings modal ---
  function openProfile() {
    if (!session) return openLogin();
    document.getElementById('profile-summary').textContent =
      `Signed in as ${session.name} (${session.provider === 'server' ? 'server account' : 'profile on this device'}).`;
    document.getElementById('profile-student').checked = userData.student.isStudent;
    document.getElementById('profile-school').value = userData.student.school || '';
    document.getElementById('profile-school').disabled = !userData.student.isStudent;
    document.getElementById('profile-delete').hidden = session.provider !== 'local';
    document.getElementById('profile-overlay').classList.add('open');
  }

  function saveProfile() {
    const isStudent = document.getElementById('profile-student').checked;
    userData.student = { isStudent, school: isStudent ? document.getElementById('profile-school').value.trim() : '' };
    persistUserData();
    renderAccountUI();
    closeModals();
    toast('Profile saved');
  }

  function deleteLocalProfile() {
    if (!session || session.provider !== 'local') return;
    if (!confirm(`Delete the profile "${session.name}" and its saved data from this device?`)) return;
    localStorage.setItem('mp_accounts', JSON.stringify(localAccounts().filter(a => a.id !== session.id)));
    localStorage.removeItem(dataKey(session));
    closeModals();
    logout();
  }

  // --- Events ---
  document.addEventListener('click', (e) => {
    const provider = e.target.closest('[data-provider]');
    if (provider) { loginProvider = provider.dataset.provider; return syncLoginForm(); }

    const chip = e.target.closest('[data-profile]');
    if (chip) { document.getElementById('login-name').value = chip.dataset.profile; return document.getElementById('login-pass').focus(); }

    if (e.target.closest('[data-login]')) return openLogin();

    const btn = e.target.closest('button');
    const id = btn ? btn.id : '';
    if (id === 'login-submit') submitLogin();
    if (id === 'login-switch') { loginMode = loginMode === 'login' ? 'signup' : 'login'; syncLoginForm(); }
    if (id === 'profile-save') saveProfile();
    if (id === 'profile-delete') deleteLocalProfile();
  });

  document.getElementById('profile-student').addEventListener('change', (e) => {
    document.getElementById('profile-school').disabled = !e.target.checked;
  });

  ['login-name', 'login-pass'].forEach(id => {
    document.getElementById(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') submitLogin(); });
  });
