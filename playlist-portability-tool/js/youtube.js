// --- 2. YOUTUBE: Google Identity Services token flow ---
  async function startYouTubeLogin(targetRole) {
    const clientId = googleClientId();
    if (!clientId) {
      alert('Please enter your Google OAuth Client ID in ⚙ API Keys first.');
      closeModals();
      openSettings();
      return;
    }
    if (!(window.google && window.google.accounts)) {
      for (let i = 0; i < 20 && !(window.google && window.google.accounts); i++) await sleep(150);
      if (!(window.google && window.google.accounts)) {
        alert('Google sign-in script failed to load. Check your connection or ad-blocker and try again.');
        return;
      }
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/youtube',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          alert('Google login failed: ' + (resp.error_description || resp.error || 'no token returned'));
          return;
        }
        Auth.save('google', {
          access_token: resp.access_token,
          expires_at: Date.now() + (Number(resp.expires_in) || 3600) * 1000
        });
        state.youtubeToken = resp.access_token;
        updateAuthBadges();
        if (targetRole === 'source') openYouTubePlaylists();
        if (targetRole === 'destination') {
          state.destination = 'YouTube Music';
          renderBox('destination');
          updateActionBar();
        }
      },
      error_callback: (err) => {
        if (err && err.type !== 'popup_closed') alert('Google login error: ' + (err.message || err.type));
      }
    });
    const forcePicker = Boolean(localStorage.getItem('force_picker_google'));
    localStorage.removeItem('force_picker_google');
    client.requestAccessToken(forcePicker ? { prompt: 'select_account' } : {});
  }

  async function ytFetch(url, opts = {}) {
    const token = validGoogleToken();
    if (!token) {
      state.youtubeToken = null;
      updateAuthBadges();
      throw new Error('YT_AUTH');
    }
    const res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
    if (res.status === 401) {
      Auth.clear('google');
      state.youtubeToken = null;
      updateAuthBadges();
      throw new Error('YT_AUTH');
    }
    return res;
  }

  async function ytJson(res) {
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.error) throw new Error(data.error?.message || ('YouTube returned ' + res.status));
    return data;
  }

  async function openYouTubePlaylists() {
    playlistOverlay.classList.add('open');
    const listEl = document.getElementById('playlist-list');
    document.getElementById('playlist-modal-title').textContent = 'Select a YouTube Music Playlist';
    listEl.innerHTML = 'Fetching your YouTube playlists...';
    try {
      const all = [];
      let pageToken = '';
      do {
        const res = await ytFetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50' + (pageToken ? `&pageToken=${pageToken}` : ''));
        const data = await ytJson(res);
        all.push(...(data.items || []));
        pageToken = data.nextPageToken || '';
      } while (pageToken);
      listEl.innerHTML = all.map(p => `
        <button class="opt" data-yt-playlist="${p.id}" data-yt-name="${escapeHtml(p.snippet.title)}">
          <span>${escapeHtml(p.snippet.title)}</span>
          <span class="tag">${p.contentDetails.itemCount} videos</span>
        </button>
      `).join('') || '<p style="color:var(--muted)">No playlists found on this Google account.</p>';
    } catch (err) {
      handleApiError(err, 'source', 'YouTube Music');
    }
  }

  async function loadYouTubeTracks(playlistId, playlistName) {
    closeModals();
    try {
      const tracks = [];
      let pageToken = '';
      do {
        const res = await ytFetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId=${playlistId}&maxResults=50` + (pageToken ? `&pageToken=${pageToken}` : ''));
        const data = await ytJson(res);
        for (const item of data.items || []) {
          if (item.snippet.title === 'Deleted video' || item.snippet.title === 'Private video') continue;
          const parsed = parseYouTubeTrack(item.snippet.title, item.snippet.videoOwnerChannelTitle);
          tracks.push({
            artist: parsed.artist,
            title: parsed.title,
            raw: item.snippet.title,
            album: '',
            isrc: '',
            videoId: item.snippet.resourceId?.videoId || ''
          });
        }
        pageToken = data.nextPageToken || '';
      } while (pageToken);
      await addYouTubeDurations(tracks);
      loadTracks('YouTube Music', tracks, playlistName);
    } catch (err) {
      handleApiError(err, 'source', 'YouTube Music');
    }
  }

  // Fetches each video's length (1 quota unit per 50 videos); used to tell studio, live and remix versions apart.
  async function addYouTubeDurations(tracks) {
    for (let i = 0; i < tracks.length; i += 50) {
      const chunk = tracks.slice(i, i + 50).filter(t => t.videoId);
      if (!chunk.length) continue;
      try {
        const res = await ytFetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${chunk.map(t => t.videoId).join(',')}`);
        const data = await ytJson(res);
        const byId = {};
        (data.items || []).forEach(v => { byId[v.id] = parseIsoDuration(v.contentDetails?.duration); });
        chunk.forEach(t => { t.durationMs = byId[t.videoId] || 0; });
      } catch (err) {
        if (err.message === 'YT_AUTH') throw err;
        break;                                               // durations are optional: carry on without them
      }
    }
  }

  // Returns { videoId, status, note }. videoId is only set when the track should be added.
  async function findYouTubeMatch(t) {
    const terms = buildSearchTerms(t);
    const q = `${terms.artist} ${terms.fullTitle}`.trim();
    const sData = await ytJson(await ytFetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=5&q=${encodeURIComponent(q)}`));
    const ids = (sData.items || []).map(i => i.id?.videoId).filter(Boolean);
    if (!ids.length) return { status: 'Not Found', note: '' };

    const vData = await ytJson(await ytFetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet,contentDetails&id=${ids.join(',')}`));
    const byId = {};
    (vData.items || []).forEach(v => { byId[v.id] = v; });
    const candidates = ids.filter(id => byId[id]).map(id => {
      const v = byId[id];
      const parsed = parseYouTubeTrack(v.snippet.title, v.snippet.channelTitle);
      return { videoId: id, artist: parsed.artist, title: parsed.title, album: '', durationMs: parseIsoDuration(v.contentDetails?.duration) };
    });

    const best = pickBestMatch(t, candidates);
    if (!best) return { status: 'Not Found', note: '' };
    const outcome = matchOutcome(best);
    return { videoId: shouldAddMatch(outcome) ? best.candidate.videoId : null, status: outcome.status, note: outcome.note };
  }

  function logoutYouTube() {
    const a = Auth.load('google');
    if (a && a.access_token && window.google && window.google.accounts) {
      window.google.accounts.oauth2.revoke(a.access_token, () => {});   // also removes the app's access
    }
    Auth.clear('google');
    localStorage.setItem('force_picker_google', '1');   // next login shows the account chooser
    state.youtubeToken = null;
    if (state.destination === 'YouTube Music') {
      state.destination = null;
      renderBox('destination');
      updateActionBar();
    }
    updateAuthBadges();
  }