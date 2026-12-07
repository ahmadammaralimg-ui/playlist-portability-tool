// --- 1. SPOTIFY: Authorization Code + PKCE ---
  async function startSpotifyLogin() {
    const clientId = spotifyClientId();
    if (!clientId) {
      alert('Please enter your Spotify Client ID in ⚙ API Keys first.');
      closeModals();
      openSettings();
      return;
    }
    const verifier = randomString(48);
    const oauthState = randomString(16);
    localStorage.setItem('spotify_code_verifier', verifier);
    localStorage.setItem('spotify_oauth_state', oauthState);
    localStorage.setItem('pending_target', activeTarget || '');
    localStorage.setItem('return_view', currentView);
    const forcePicker = Boolean(localStorage.getItem('force_picker_spotify'));
    localStorage.removeItem('force_picker_spotify');

    const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const params = new URLSearchParams({
      client_id: clientId,
      response_type: 'code',
      redirect_uri: REDIRECT_URI,
      code_challenge_method: 'S256',
      code_challenge: base64UrlEncode(digest),
      state: oauthState,
      ...(forcePicker ? { show_dialog: 'true' } : {}),
      scope: 'playlist-read-private playlist-read-collaborative playlist-modify-private playlist-modify-public'
    });
    window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
  }

  async function spotifyTokenRequest(body) {
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body)
    });
    return res.json();
  }

  async function checkSpotifyCallback() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('error')) {
      cleanUrl();
      alert('Spotify login was cancelled or failed: ' + params.get('error'));
      return;
    }
    const code = params.get('code');
    if (!code) return;

    const clientId = spotifyClientId();
    const verifier = localStorage.getItem('spotify_code_verifier');
    const expectedState = localStorage.getItem('spotify_oauth_state');
    if (!clientId || !verifier) return;
    if (params.get('state') !== expectedState) {
      cleanUrl();
      alert('Spotify login failed: state mismatch (possible CSRF). Please try again.');
      return;
    }

    try {
      const data = await spotifyTokenRequest({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: REDIRECT_URI,
        code_verifier: verifier
      });
      cleanUrl();
      localStorage.removeItem('spotify_code_verifier');
      localStorage.removeItem('spotify_oauth_state');

      if (!data.access_token) {
        alert('Spotify Login Error: ' + (data.error_description || data.error));
        return;
      }
      Auth.save('spotify', {
        access_token: data.access_token,
        refresh_token: data.refresh_token || null,
        expires_at: Date.now() + data.expires_in * 1000
      });
      state.spotifyToken = data.access_token;
      updateAuthBadges();
      showView(localStorage.getItem('return_view') || 'home');
      localStorage.removeItem('return_view');

      const pending = localStorage.getItem('pending_target');
      localStorage.removeItem('pending_target');
      if (pending === 'source') openSpotifyPlaylists();
      if (pending === 'destination') {
        state.destination = 'Spotify';
        renderBox('destination');
        updateActionBar();
      }
    } catch (err) {
      alert('Spotify Token Exchange Failed: ' + err.message);
    }
  }

  // Returns a valid access token, silently refreshing it when expired.
  async function getSpotifyToken() {
    let a = Auth.load('spotify');
    if (!a) return null;
    if (a.expires_at > Date.now() + 30000) return a.access_token;
    if (!a.refresh_token) return null;
    const data = await spotifyTokenRequest({
      client_id: spotifyClientId(),
      grant_type: 'refresh_token',
      refresh_token: a.refresh_token
    });
    if (!data.access_token) {
      Auth.clear('spotify');
      state.spotifyToken = null;
      updateAuthBadges();
      return null;
    }
    a = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || a.refresh_token,
      expires_at: Date.now() + data.expires_in * 1000
    };
    Auth.save('spotify', a);
    state.spotifyToken = a.access_token;
    return a.access_token;
  }

  async function spFetch(url, opts = {}, retried = false) {
    const token = await getSpotifyToken();
    if (!token) throw new Error('SPOTIFY_AUTH');
    const res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
    if (res.status === 429 && !retried) {
      await sleep((Number(res.headers.get('Retry-After')) || 2) * 1000);
      return spFetch(url, opts, true);
    }
    if (res.status === 401) {
      Auth.clear('spotify');
      state.spotifyToken = null;
      updateAuthBadges();
      throw new Error('SPOTIFY_AUTH');
    }
    return res;
  }

  async function openSpotifyPlaylists() {
    playlistOverlay.classList.add('open');
    const listEl = document.getElementById('playlist-list');
    document.getElementById('playlist-modal-title').textContent = 'Select a Spotify Playlist';
    listEl.innerHTML = 'Fetching your Spotify playlists...';
    try {
      let url = 'https://api.spotify.com/v1/me/playlists?limit=50';
      const all = [];
      while (url) {
        const res = await spFetch(url);
        if (!res.ok) throw new Error('Spotify returned ' + res.status);
        const data = await res.json();
        all.push(...(data.items || []));
        url = data.next;
      }
      listEl.innerHTML = all.filter(Boolean).map(p => {
        const total = (p.items || p.tracks)?.total;
        return `
        <button class="opt" data-sp-playlist="${p.id}" data-sp-name="${escapeHtml(p.name)}">
          <span>${escapeHtml(p.name)}</span>
          <span class="tag">${total ?? '?'} tracks</span>
        </button>`;
      }).join('') || '<p style="color:var(--muted)">No playlists found.</p>';
    } catch (err) {
      handleApiError(err, 'source', 'Spotify');
    }
  }

  async function loadSpotifyTracks(playlistId, playlistName) {
    closeModals();
    try {
      const tracks = [];
      let url = `https://api.spotify.com/v1/playlists/${playlistId}/items?limit=100`;
      let triedLegacy = false;
      while (url) {
        let res = await spFetch(url);
        if (!res.ok && !triedLegacy && !tracks.length) {      // older endpoint name
          triedLegacy = true;
          url = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100`;
          res = await spFetch(url);
        }
        if (!res.ok) throw new Error('Spotify returned ' + res.status);
        const data = await res.json();
        for (const i of data.items || []) {
          const tr = i.item || i.track;
          if (!tr || tr.type === 'episode') continue;
          tracks.push({
            artist: (tr.artists || []).map(a => a.name).join(', '),
            title: tr.name,
            album: tr.album?.name || '',
            isrc: tr.external_ids?.isrc || '',
            durationMs: tr.duration_ms || 0
          });
        }
        url = data.next;
      }
      loadTracks('Spotify', tracks, playlistName);
    } catch (err) {
      handleApiError(err, 'source', 'Spotify');
    }
  }

  function logoutSpotify() {
    Auth.clear('spotify');
    localStorage.removeItem('spotify_code_verifier');
    localStorage.removeItem('spotify_oauth_state');
    localStorage.setItem('force_picker_spotify', '1');   // next login shows the account chooser
    state.spotifyToken = null;
    if (state.destination === 'Spotify') {
      state.destination = null;
      renderBox('destination');
      updateActionBar();
    }
    updateAuthBadges();
  }

  // --- Spotify matching (used by transfer.js) ---
  async function spotifySearch(q) {
    const res = await spFetch(`https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`);
    if (!res.ok) return { error: res.status, items: [] };
    const data = await res.json();
    const items = (data.tracks?.items || []).map(i => ({
      uri: i.uri,
      artist: (i.artists || []).map(a => a.name),
      title: i.name,
      album: i.album?.name || '',
      durationMs: i.duration_ms || 0
    }));
    return { items };
  }

  // Returns { uri, status, note }. uri is only set when the track should be added.
  async function findSpotifyMatch(t) {
    // 1. An ISRC identifies one exact recording, so trust it when it returns something
    if (t.isrc) {
      const r = await spotifySearch(`isrc:${t.isrc}`);
      if (r.items.length) {
        const best = pickBestMatch(t, r.items);               // several releases can share an ISRC
        return { uri: best.candidate.uri, status: 'Matched (ISRC)', note: `${best.candidate.artist.join(', ')} – ${best.candidate.title}` };
      }
    }

    // 2. Otherwise search by cleaned title + artist and score every result
    const terms = buildSearchTerms(t);
    const queries = [];
    if (terms.artist) queries.push(`track:"${terms.baseTitle.replace(/"/g, '')}" artist:"${terms.artist.replace(/"/g, '')}"`);
    queries.push(`${terms.artist} ${terms.fullTitle}`.trim());

    let pool = [], best = null, failed = false;
    for (const q of queries) {
      const r = await spotifySearch(q);
      if (r.error) { failed = true; continue; }
      pool = pool.concat(r.items.filter(i => !pool.some(p => p.uri === i.uri)));
      best = pickBestMatch(t, pool);
      if (best && best.score >= CLEANUP_CONFIG.stopSearchingAt) break;
    }
    if (!best) return { status: failed ? 'Error' : 'Not Found', note: '' };

    const outcome = matchOutcome(best);
    return { uri: shouldAddMatch(outcome) ? best.candidate.uri : null, status: outcome.status, note: outcome.note };
  }