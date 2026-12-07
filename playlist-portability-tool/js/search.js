  // --- SEARCH: find songs on the connected platforms and like them ---
  let searchResults = [];
  let searchSeq = 0;

  async function searchSpotifyTracks(q) {
    const res = await spFetch(`https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error('Spotify returned ' + res.status);
    const data = await res.json();
    return (data.tracks?.items || []).map(i => ({
      artist: (i.artists || []).map(a => a.name).join(', '),
      title: i.name,
      album: i.album?.name || '',
      isrc: i.external_ids?.isrc || '',
      durationMs: i.duration_ms || 0,
      source: 'Spotify'
    }));
  }

  async function searchYouTubeTracks(q) {
    const data = await ytJson(await ytFetch(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=10&q=${encodeURIComponent(q)}`));
    return (data.items || []).map(i => {
      const p = parseYouTubeTrack(i.snippet.title, i.snippet.channelTitle);
      return { artist: p.artist, title: p.title, album: '', isrc: '', durationMs: 0, source: 'YouTube Music' };
    });
  }

  function searchError(err) {
    return (err.message === 'SPOTIFY_AUTH' || err.message === 'YT_AUTH') ? 'session expired, log in again.' : err.message;
  }

  const searchMessageRow = (msg) => `<tr><td class="empty" colspan="4">${msg}</td></tr>`;

  function renderSearchRows() {
    const tbody = document.getElementById('search-rows');
    if (!searchResults.length) return;
    tbody.innerHTML = searchResults.map((t, i) => `
      <tr>
        <td>${escapeHtml(t.title)}</td>
        <td>${escapeHtml(t.artist)}</td>
        <td><span class="badge pending">${escapeHtml(t.source)}</span></td>
        <td><button class="like-btn ${isLiked(t) ? 'on' : ''}" data-like="${i}" aria-label="Like this song" title="Like">${isLiked(t) ? '♥' : '♡'}</button></td>
      </tr>`).join('');
  }

  async function runSearch(q) {
    const mySeq = ++searchSeq;
    const note = document.getElementById('search-note');
    const tbody = document.getElementById('search-rows');
    searchResults = [];
    showView('search');
    document.getElementById('search-query').textContent = `“${q}”`;

    if (!state.spotifyToken && !state.youtubeToken) {
      note.textContent = 'Connect Spotify or YouTube Music with the buttons at the top to search.';
      tbody.innerHTML = searchMessageRow('Nothing to search yet.');
      return;
    }
    note.textContent = '';
    tbody.innerHTML = searchMessageRow('Searching…');

    const problems = [];
    const jobs = [];
    if (state.spotifyToken) jobs.push(searchSpotifyTracks(q).catch(err => { problems.push('Spotify: ' + searchError(err)); return []; }));
    if (state.youtubeToken) jobs.push(searchYouTubeTracks(q).catch(err => { problems.push('YouTube Music: ' + searchError(err)); return []; }));
    const results = (await Promise.all(jobs)).flat();
    if (mySeq !== searchSeq) return;                       // a newer search replaced this one

    searchResults = results;
    note.textContent = problems.concat(state.youtubeToken ? ['Each YouTube search uses about 100 of your 10,000 daily API units.'] : []).join(' ');
    if (results.length) renderSearchRows();
    else tbody.innerHTML = searchMessageRow('No results.');
  }

  document.getElementById('search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = document.getElementById('search-input').value.trim();
    if (q) runSearch(q);
  });

  document.getElementById('search-rows').addEventListener('click', (e) => {
    const b = e.target.closest('[data-like]');
    if (b) toggleLike(searchResults[Number(b.dataset.like)]);
  });
