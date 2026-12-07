  const state = {
    source: null,
    destination: null,
    playlistName: 'My Exported Playlist',
    tracks: [],
    spotifyToken: null,
    youtubeToken: null
  };

  let activeTarget = null;
  const overlay = document.getElementById('overlay');
  const playlistOverlay = document.getElementById('playlist-overlay');
  const settingsOverlay = document.getElementById('settings-overlay');
  const fileInput = document.getElementById('file-input');
