  const warnEl = document.getElementById('file-protocol-warn');
  if (window.location.protocol === 'file:') {
    warnEl.style.display = 'block';
  } else if (window.location.hostname === 'localhost') {
    warnEl.style.display = 'block';
    const alt = window.location.href.replace('//localhost', '//127.0.0.1');
    warnEl.innerHTML = '<strong>Heads up:</strong> Spotify no longer accepts <code>http://localhost</code> redirect URIs. ' +
      'Open <a style="color:inherit" href="' + alt + '">' + alt + '</a> instead and register that exact URL in the Spotify dashboard.';
  }

  // Boot: restore sessions
  (() => {
    const sp = Auth.load('spotify');
    state.spotifyToken = sp && (sp.expires_at > Date.now() || sp.refresh_token) ? sp.access_token : null;
    state.youtubeToken = validGoogleToken();
  })();
  updateAuthBadges();
  restoreSession();
  renderAccountUI();
  initRouter();
  checkSpotifyCallback();
