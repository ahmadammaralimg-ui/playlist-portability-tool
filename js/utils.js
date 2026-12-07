  // --- TOKEN STORAGE (with expiry) ---
  const Auth = {
    save: (p, d) => localStorage.setItem('auth_' + p, JSON.stringify(d)),
    load: (p) => { try { return JSON.parse(localStorage.getItem('auth_' + p) || 'null'); } catch { return null; } },
    clear: (p) => localStorage.removeItem('auth_' + p)
  };
  function validGoogleToken() {
    const a = Auth.load('google');
    return a && a.expires_at > Date.now() + 30000 ? a.access_token : null;
  }
  function randomString(bytes = 32) {
    const arr = new Uint8Array(bytes);
    window.crypto.getRandomValues(arr);
    return base64UrlEncode(arr);
  }
  function base64UrlEncode(buffer) {
    return btoa(String.fromCharCode(...new Uint8Array(buffer)))
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  function cleanUrl() { window.history.replaceState({}, document.title, REDIRECT_URI); }

  // Shared error handler: re-prompts login when a token is missing/expired.
  function handleApiError(err, role, platform) {
    closeModals();
    if (err.message === 'SPOTIFY_AUTH' || err.message === 'YT_AUTH') {
      alert(`Your ${platform} session expired. Please log in again.`);
      activeTarget = role;
      if (platform === 'Spotify') startSpotifyLogin(); else startYouTubeLogin(role);
    } else {
      alert(`${platform} error: ${err.message}`);
    }
  }

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, m => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[m]));
  }
