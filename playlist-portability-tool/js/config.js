  // ============================================================
  //  CONFIG: paste your OAuth client IDs here ONCE and every visitor
  //  can just click "Log In". (Client IDs are public by design; the
  //  Spotify PKCE flow and Google token flow need no client secret.)
  //  If left empty, the app falls back to the ⚙ API Keys dialog.
  // ============================================================
  const CONFIG = {
    SPOTIFY_CLIENT_ID: '68ac2340a27841eb8ceae05dbb5207fc',   // from developer.spotify.com/dashboard
    GOOGLE_CLIENT_ID: '884881428985-agrdsidka3355hcrl2vjo0rmb27ddien.apps.googleusercontent.com',     // from console.cloud.google.com (OAuth Web client)
    SERVER_URL: ''   // optional: e.g. 'https://example.com/api' to enable "Server account" log in (see README)
  };
  const spotifyClientId = () => CONFIG.SPOTIFY_CLIENT_ID.trim() || localStorage.getItem('key_spotify') || '';
  const googleClientId  = () => CONFIG.GOOGLE_CLIENT_ID.trim()  || localStorage.getItem('key_google')  || '';

  // The API Keys button is only needed while at least one ID is missing from CONFIG.
  const hasSpotifyConfig = CONFIG.SPOTIFY_CLIENT_ID.trim() !== '';
  const hasGoogleConfig  = CONFIG.GOOGLE_CLIENT_ID.trim()  !== '';
  document.getElementById('open-settings').style.display =
    (hasSpotifyConfig && hasGoogleConfig) ? 'none' : '';

  const REDIRECT_URI = window.location.origin + window.location.pathname;
  document.getElementById('current-redirect-uri').textContent = REDIRECT_URI;
