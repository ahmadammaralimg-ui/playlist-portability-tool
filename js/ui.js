// --- UI & STATE HELPERS ---
  function updateAuthBadges() {
    const spBadge = document.getElementById('badge-spotify');
    const ytBadge = document.getElementById('badge-youtube');
    spBadge.textContent = state.spotifyToken ? 'Spotify: Connected' : 'Spotify: Off';
    spBadge.classList.toggle('connected', Boolean(state.spotifyToken));
    ytBadge.textContent = state.youtubeToken ? 'YouTube: Connected' : 'YouTube: Off';
    ytBadge.classList.toggle('connected', Boolean(state.youtubeToken));
    spBadge.title = state.spotifyToken ? 'Click to log out of Spotify' : 'Click to log in to Spotify';
    ytBadge.title = state.youtubeToken ? 'Click to log out of YouTube Music' : 'Click to log in to YouTube Music';
  }

  function openModal(target) {
    activeTarget = target;
    document.getElementById('modal-title').textContent =
      target === 'source' ? 'Pull your playlist from' : 'Save your playlist to';
    document.getElementById('tag-spotify').textContent = state.spotifyToken ? 'Connected' : 'Log In';
    document.getElementById('tag-youtube').textContent = state.youtubeToken ? 'Connected' : 'Log In';
    overlay.classList.add('open');
  }

  function openSettings() {
    document.getElementById('key-spotify').value = localStorage.getItem('key_spotify') || '';
    document.getElementById('key-google').value = localStorage.getItem('key_google') || '';
    // Don't ask for a key that is already set in config.js
    document.getElementById('key-spotify').closest('.field').style.display = hasSpotifyConfig ? 'none' : '';
    document.getElementById('key-google').closest('.field').style.display = hasGoogleConfig ? 'none' : '';
    settingsOverlay.classList.add('open');
  }

  function closeModals() {
    document.querySelectorAll('.overlay.open').forEach(o => o.classList.remove('open'));
  }

  function renderBox(target) {
    const box = document.getElementById('box-' + target);
    const label = box.querySelector('.box-label').outerHTML;
    const choice = state[target];
    box.classList.toggle('active', Boolean(choice));
    box.innerHTML = label + (choice
      ? `<div class="chosen">${escapeHtml(choice)}<small>${target === 'source' ? `${state.tracks.length} tracks loaded` : 'Destination set'}</small></div>
         <button class="change" data-target="${target}">Change</button>`
      : `<button class="plus" data-target="${target}" aria-label="Choose a ${target}">+</button>`);
  }

  function renderTable() {
    const tbody = document.getElementById('tracks');
    const selectedCount = state.tracks.filter(t => t.selected).length;
    document.getElementById('track-count').textContent = `${selectedCount} of ${state.tracks.length}`;

    if (!state.tracks.length) {
      tbody.innerHTML = '<tr><td class="empty" colspan="5">Pick a source to load your tracks here.</td></tr>';
      return;
    }
    tbody.innerHTML = state.tracks.map((t, i) => `
      <tr>
        <td><input type="checkbox" data-idx="${i}" ${t.selected ? 'checked' : ''}></td>
        <td>${escapeHtml(t.artist)}</td>
        <td>${escapeHtml(t.title)}</td>
        <td>${escapeHtml(t.album || '—')}</td>
        <td><span class="badge ${t.status === 'Ready' ? 'pending' : ''}" title="${escapeHtml(t.matchNote || '')}">${escapeHtml(t.status)}</span></td>
      </tr>
    `).join('');
  }

  function updateActionBar() {
    const bar = document.getElementById('action-bar');
    const btn = document.getElementById('run-transfer');
    bar.classList.toggle('visible', state.tracks.length > 0);

    if (!state.destination) {
      btn.disabled = true;
      btn.textContent = 'Select Destination';
    } else if (state.destination === '.csv' || state.destination === '.json') {
      btn.disabled = false;
      btn.textContent = `Download ${state.destination.toUpperCase()} Backup`;
    } else {
      btn.disabled = false;
      btn.textContent = `Transfer to ${state.destination}`;
    }
  }

  function loadTracks(sourceName, rawTracks, playlistTitle) {
    state.source = sourceName;
    if (playlistTitle) {
      state.playlistName = playlistTitle;
      document.getElementById('playlist-name').value = playlistTitle;
    }
    state.tracks = rawTracks.map((t, i) => ({
      id: i + 1,
      artist: t.artist || 'Unknown Artist',
      title: t.title || 'Untitled',
      album: t.album || '',
      isrc: t.isrc || '',
      durationMs: t.durationMs || 0,
      raw: t.raw || '',
      selected: true,
      status: 'Ready'
    }));
    renderBox('source');
    renderTable();
    updateActionBar();
  }

  // --- CSV & JSON FILE HANDLERS ---
  function parseCSV(text) {
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/^"|"$/g, ''));
    const artistIdx = headers.findIndex(h => h.includes('artist'));
    const titleIdx = headers.findIndex(h => h.includes('title') || h.includes('song') || h.includes('track'));
    const albumIdx = headers.findIndex(h => h.includes('album'));
    const isrcIdx = headers.findIndex(h => h.includes('isrc'));
    const durationIdx = headers.findIndex(h => h.includes('duration') || h.includes('length'));

    return lines.slice(1).map(line => {
      const cols = line.match(/(".*?"|[^",\s]+)(?=\s*,|\s*$)/g) || line.split(',');
      const clean = idx => idx >= 0 && cols[idx] ? cols[idx].replace(/^"|"$/g, '').trim() : '';
      return {
        artist: clean(artistIdx >= 0 ? artistIdx : 0),
        title: clean(titleIdx >= 0 ? titleIdx : 1),
        album: clean(albumIdx),
        isrc: clean(isrcIdx),
        durationMs: parseDurationValue(clean(durationIdx))
      };
    }).filter(t => t.title);
  }

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await file.text();
    const baseName = file.name.replace(/\.(csv|json)$/i, '');

    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : (parsed.playlist?.tracks || parsed.tracks || []);
        const normalized = list.map(item => ({
          artist: Array.isArray(item.artists) ? item.artists.join(', ') : (item.artist || item.artistName || ''),
          title: item.title || item.trackName || item.name || '',
          album: item.album || item.albumName || '',
          isrc: item.isrc || '',
          durationMs: parseDurationValue(item.durationMs ?? item.duration_ms ?? item.duration),
          raw: item.raw || ''
        }));
        loadTracks(`.json (${file.name})`, normalized, parsed.playlist?.name || baseName);
      } else {
        loadTracks(`.csv (${file.name})`, parseCSV(text), baseName);
      }
    } catch (err) {
      alert('Could not parse file: ' + err.message);
    }
    fileInput.value = '';
  });

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  // --- EVENT LISTENERS ---
  document.addEventListener('click', (e) => {
    const trigger = e.target.closest('[data-target]');
    if (trigger) return openModal(trigger.dataset.target);

    const opt = e.target.closest('.opt');
    if (opt && activeTarget) {
      const choice = opt.dataset.choice;
      const isFile = opt.dataset.file;

      if (isFile) {
        if (activeTarget === 'source') {
          fileInput.accept = isFile === 'csv' ? '.csv,text/csv' : '.json,application/json';
          closeModals();
          fileInput.click();
        } else {
          state.destination = choice;
          renderBox('destination');
          updateActionBar();
          closeModals();
        }
        return;
      }

      if (choice === 'Spotify') {
        closeModals();
        if (!state.spotifyToken) return startSpotifyLogin();
        if (activeTarget === 'source') return openSpotifyPlaylists();
        state.destination = 'Spotify';
        renderBox('destination');
        updateActionBar();
        return;
      }

      if (choice === 'YouTube Music') {
        closeModals();
        if (!state.youtubeToken) return startYouTubeLogin(activeTarget);
        if (activeTarget === 'source') return openYouTubePlaylists();
        state.destination = 'YouTube Music';
        renderBox('destination');
        updateActionBar();
        return;
      }
    }

    const spPl = e.target.closest('[data-sp-playlist]');
    if (spPl) return loadSpotifyTracks(spPl.dataset.spPlaylist, spPl.dataset.spName);

    const ytPl = e.target.closest('[data-yt-playlist]');
    if (ytPl) return loadYouTubeTracks(ytPl.dataset.ytPlaylist, ytPl.dataset.ytName);

    if (e.target.id === 'open-settings') openSettings();
    if (e.target.id === 'badge-spotify') {
      if (!state.spotifyToken) { activeTarget = null; startSpotifyLogin(); }
      else if (confirm('Log out of Spotify?')) logoutSpotify();
    }
    if (e.target.id === 'badge-youtube') {
      if (!state.youtubeToken) { activeTarget = null; startYouTubeLogin(null); }
      else if (confirm('Log out of YouTube Music?')) logoutYouTube();
    }
    if (e.target.id === 'save-keys') {
      localStorage.setItem('key_spotify', document.getElementById('key-spotify').value.trim());
      localStorage.setItem('key_google', document.getElementById('key-google').value.trim());
      closeModals();
    }
    if (e.target.id === 'run-transfer') executeTransfer().catch(transferFailed);
    if (e.target.classList.contains('overlay') || e.target.hasAttribute('data-close')) closeModals();
  });

  document.getElementById('tracks').addEventListener('change', (e) => {
    if (e.target.matches('input[type="checkbox"]')) {
      state.tracks[Number(e.target.dataset.idx)].selected = e.target.checked;
      renderTable();
    }
  });

  document.getElementById('check-all').addEventListener('change', (e) => {
    state.tracks.forEach(t => t.selected = e.target.checked);
    renderTable();
  });

  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });