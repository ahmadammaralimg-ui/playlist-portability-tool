// --- LIVE TRANSFER EXECUTION ---
  async function executeTransfer() {
    const selected = state.tracks.filter(t => t.selected);
    if (!selected.length) return alert('Select at least one track.');

    const name = document.getElementById('playlist-name').value.trim() || 'Exported Playlist';
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    if (state.destination === '.json') {
      const payload = {
        schemaVersion: '1.0',
        exportedAt: new Date().toISOString(),
        sourcePlatform: state.source,
        playlist: { name, tracks: selected.map(({ selected, status, matchNote, ...rest }) => rest) }
      };
      triggerDownload(`${slug}.json`, JSON.stringify(payload, null, 2), 'application/json');
      selected.forEach(t => t.status = 'Exported');
      renderTable();
      return;
    }

    if (state.destination === '.csv') {
      const header = 'Artist,Title,Album,ISRC,DurationMs\n';
      const rows = selected.map(t =>
        [t.artist, t.title, t.album, t.isrc, t.durationMs].map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')
      ).join('\n');
      triggerDownload(`${slug}.csv`, header + rows, 'text/csv;charset=utf-8;');
      selected.forEach(t => t.status = 'Exported');
      renderTable();
      return;
    }

    const progWrap = document.getElementById('progress-wrap');
    const progFill = document.getElementById('progress-fill');
    const progStatus = document.getElementById('progress-status');
    const progCount = document.getElementById('progress-count');
    progWrap.classList.add('visible');

    // Transfer to Spotify
    if (state.destination === 'Spotify') {
      const jsonHeaders = { 'Content-Type': 'application/json' };
      const body = JSON.stringify({ name, public: false });
      let createRes = await spFetch('https://api.spotify.com/v1/me/playlists', { method: 'POST', headers: jsonHeaders, body });
      if (!createRes.ok) {                                   // legacy endpoint
        const me = await (await spFetch('https://api.spotify.com/v1/me')).json();
        createRes = await spFetch(`https://api.spotify.com/v1/users/${me.id}/playlists`, { method: 'POST', headers: jsonHeaders, body });
      }
      if (!createRes.ok) throw new Error('Could not create Spotify playlist (HTTP ' + createRes.status + ')');
      const newPlaylist = await createRes.json();
      const uris = [];

      for (let i = 0; i < selected.length; i++) {
        const t = selected[i];
        progStatus.textContent = `Searching Spotify for "${t.title}"...`;
        progCount.textContent = `${i + 1} / ${selected.length}`;
        progFill.style.width = `${Math.round(((i + 1) / selected.length) * 100)}%`;

        const m = await findSpotifyMatch(t);
        if (m.uri) uris.push(m.uri);
        t.status = m.status;
        t.matchNote = m.note;
        renderTable();
      }

      for (let i = 0; i < uris.length; i += 100) {
        const payload = JSON.stringify({ uris: uris.slice(i, i + 100) });
        let r = await spFetch(`https://api.spotify.com/v1/playlists/${newPlaylist.id}/items`, { method: 'POST', headers: jsonHeaders, body: payload });
        if (!r.ok) r = await spFetch(`https://api.spotify.com/v1/playlists/${newPlaylist.id}/tracks`, { method: 'POST', headers: jsonHeaders, body: payload });
        if (!r.ok) throw new Error('Could not add tracks to playlist (HTTP ' + r.status + ')');
      }
      progStatus.textContent = transferSummary(uris.length, selected, 'Spotify');
    }

    // Transfer to YouTube Music
    if (state.destination === 'YouTube Music') {
      const jsonHeaders = { 'Content-Type': 'application/json' };
      const newPlaylist = await ytJson(await ytFetch('https://www.googleapis.com/youtube/v3/playlists?part=snippet,status', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ snippet: { title: name }, status: { privacyStatus: 'private' } })
      }));

      let added = 0;
      for (let i = 0; i < selected.length; i++) {
        const t = selected[i];
        progStatus.textContent = `Adding "${t.title}" to YouTube Music...`;
        progCount.textContent = `${i + 1} / ${selected.length}`;
        progFill.style.width = `${Math.round(((i + 1) / selected.length) * 100)}%`;

        const m = await findYouTubeMatch(t);
        t.status = m.status;
        t.matchNote = m.note;
        if (m.videoId) {
          const ins = await ytFetch('https://www.googleapis.com/youtube/v3/playlistItems?part=snippet', {
            method: 'POST',
            headers: jsonHeaders,
            body: JSON.stringify({ snippet: { playlistId: newPlaylist.id, resourceId: { kind: 'youtube#video', videoId: m.videoId } } })
          });
          t.status = ins.ok ? m.status : 'Error';
          if (ins.ok) added++;
        }
        renderTable();
      }
      progStatus.textContent = transferSummary(added, selected, 'YouTube Music');
    }
  }

  function transferSummary(added, selected, platform) {
    const review = selected.filter(t => t.status.startsWith('Low confidence')).length;
    const missing = selected.filter(t => t.status === 'Not Found').length;
    let msg = `Done! Added ${added} of ${selected.length} tracks to ${platform}.`;
    if (review) msg += ` ${review} low-confidence ${CLEANUP_CONFIG.addLowConfidence ? 'added' : 'skipped'}.`;
    if (missing) msg += ` ${missing} not found.`;
    return msg;
  }

  function transferFailed(err) {
    const platform = state.destination;
    if (err.message === 'SPOTIFY_AUTH' || err.message === 'YT_AUTH') return handleApiError(err, 'destination', platform);
    document.getElementById('progress-status').textContent = 'Transfer stopped: ' + err.message;
    alert('Transfer stopped: ' + err.message);
  }