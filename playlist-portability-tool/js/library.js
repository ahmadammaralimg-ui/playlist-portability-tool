  // --- LIBRARY: liked songs, saved playlists and the "create playlist" modal ---
  const trackKey = (t) => (t.isrc ? 'isrc:' + t.isrc : compactText(t.artist) + '|' + compactText(t.title));
  const isLiked = (t) => userData.liked.some(l => trackKey(l) === trackKey(t));
  const pickTrack = (t) => ({ artist: t.artist, title: t.title, album: t.album || '', isrc: t.isrc || '', durationMs: t.durationMs || 0 });

  function toggleLike(t) {
    if (!t) return;
    if (!session) return openLogin('Log in to keep liked songs on this device.');
    const key = trackKey(t);
    const i = userData.liked.findIndex(l => trackKey(l) === key);
    if (i >= 0) userData.liked.splice(i, 1);
    else userData.liked.unshift({ ...pickTrack(t), source: t.source || '', addedAt: Date.now() });
    persistUserData();
    renderLibrary();
    renderSearchRows();
  }

  function renderLibrary() {
    const loggedIn = Boolean(session);
    document.getElementById('lib-gate').hidden = loggedIn;
    document.getElementById('lib-content').hidden = !loggedIn;

    const side = document.getElementById('side-playlists');
    if (!loggedIn) {
      side.innerHTML = '<p class="muted">Log in to see your saved playlists here.</p><button class="side-item" data-login>Log in</button>';
    } else if (!userData.playlists.length) {
      side.innerHTML = '<p class="muted">No saved playlists yet. Load one in Export and press "Save to library".</p>';
    } else {
      side.innerHTML = userData.playlists.map(p =>
        `<button class="side-item" data-open-pl="${p.id}" title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</button>`).join('');
    }
    if (!loggedIn) return;

    document.getElementById('liked-count').textContent = userData.liked.length;
    document.getElementById('liked-rows').innerHTML = userData.liked.length
      ? userData.liked.map((t, i) => `
        <tr>
          <td>${escapeHtml(t.title)}</td>
          <td>${escapeHtml(t.artist)}</td>
          <td><span class="badge pending">${escapeHtml(t.source || '—')}</span></td>
          <td><button class="like-btn on" data-unlike="${i}" aria-label="Remove from liked songs" title="Remove">♥</button></td>
        </tr>`).join('')
      : '<tr><td class="empty" colspan="4">No liked songs yet. Search above and tap ♡ on a result.</td></tr>';

    document.getElementById('lib-playlists').innerHTML = userData.playlists.length
      ? userData.playlists.map(p => `
        <div class="pl-card">
          <strong title="${escapeHtml(p.name)}">${escapeHtml(p.name)}</strong>
          <span class="muted">${p.tracks.length} tracks${p.from ? ' · from ' + escapeHtml(p.from) : ''}</span>
          <div class="pl-actions">
            <button class="btn-ghost" data-open-pl="${p.id}">Open / export</button>
            <button class="btn-ghost" data-del-pl="${p.id}">Delete</button>
          </div>
        </div>`).join('')
      : '<p class="muted">No saved playlists yet.</p>';
  }

  // Loads a saved playlist into the Export page as the source.
  function openSavedPlaylist(id) {
    const p = userData.playlists.find(x => x.id === id);
    if (!p) return;
    loadTracks('My library', p.tracks, p.name);
    showView('export');
  }

  function deleteSavedPlaylist(id) {
    const p = userData.playlists.find(x => x.id === id);
    if (!p || !confirm(`Delete the saved playlist "${p.name}"?`)) return;
    userData.playlists = userData.playlists.filter(x => x.id !== id);
    persistUserData();
    renderLibrary();
  }

  function saveCurrentToLibrary() {
    if (!session) return openLogin('Log in to save playlists to your library.');
    const tracks = state.tracks.filter(t => t.selected).map(pickTrack);
    if (!tracks.length) return toast('Select at least one track first.');
    const name = document.getElementById('playlist-name').value.trim() || 'My playlist';
    userData.playlists.unshift({ id: randomString(9), name, tracks, from: state.source || '', createdAt: Date.now() });
    persistUserData();
    renderLibrary();
    toast(`Saved "${name}" to your library`);
  }

  // --- Create playlist modal ---
  function openCreate() {
    document.getElementById('create-name').value = '';
    document.getElementById('create-songs').value = '';
    document.getElementById('create-error').textContent = '';
    document.getElementById('create-overlay').classList.add('open');
    document.getElementById('create-name').focus();
  }

  // "Artist - Title" -> { artist, title }; a line without a dash is treated as a title only
  function parseSongLine(line) {
    const s = line.trim();
    if (!s) return null;
    const parts = s.split(/\s+[-–—]\s+/);
    return parts.length >= 2 ? { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() } : { artist: '', title: s };
  }

  function submitCreate() {
    const name = document.getElementById('create-name').value.trim() || 'New playlist';
    const tracks = document.getElementById('create-songs').value.split(/\r?\n/).map(parseSongLine).filter(Boolean);
    if (!tracks.length) { document.getElementById('create-error').textContent = 'Add at least one song, one per line.'; return; }
    closeModals();
    if (session) {
      const id = randomString(9);
      userData.playlists.unshift({ id, name, tracks: tracks.map(pickTrack), from: 'Created here', createdAt: Date.now() });
      persistUserData();
      renderLibrary();
      openSavedPlaylist(id);
    } else {
      loadTracks('New playlist', tracks, name);
      showView('export');
      toast('Log in to keep this playlist in your library.');
    }
  }

  document.addEventListener('click', (e) => {
    const open = e.target.closest('[data-open-pl]');
    if (open) return openSavedPlaylist(open.dataset.openPl);
    const del = e.target.closest('[data-del-pl]');
    if (del) return deleteSavedPlaylist(del.dataset.delPl);
    const unlike = e.target.closest('[data-unlike]');
    if (unlike) return toggleLike(userData.liked[Number(unlike.dataset.unlike)]);

    const btn = e.target.closest('button');
    const id = btn ? btn.id : '';
    if (id === 'save-library') saveCurrentToLibrary();
    if (id === 'create-submit') submitCreate();
  });
