// --- CLEANUP: title cleaning, fuzzy matching and scoring ---
  // Pure functions only (no DOM, no API calls), so they are easy to test and tune.

  // Tune the matching here.
  const CLEANUP_CONFIG = {
    acceptScore: 0.8,          // at or above this: a match, the track is added
    reviewScore: 0.6,          // between review and accept: "Low confidence"
    addLowConfidence: false,   // true = also add the low-confidence matches
    stopSearchingAt: 0.9       // skip the extra search once a result is this good
  };

  // --- Text helpers ---
  function normalizeText(str) {
    return String(str || '')
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')    // strip accents
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')                    // keep letters/numbers of any language
      .replace(/\s+/g, ' ')
      .trim();
  }

  function compactText(str) {
    return normalizeText(str).replace(/ /g, '');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // 0 to 1: how alike two strings are (ignores case, accents, punctuation and spacing).
  function similarity(a, b) {
    const na = normalizeText(a), nb = normalizeText(b);
    if (!na || !nb) return 0;
    const ca = na.replace(/ /g, ''), cb = nb.replace(/ /g, '');
    if (ca === cb) return 1;
    const lev = 1 - levenshtein(ca, cb) / Math.max(ca.length, cb.length);
    const ta = new Set(na.split(' ')), tb = new Set(nb.split(' '));
    let common = 0;
    ta.forEach(w => { if (tb.has(w)) common++; });
    const dice = (2 * common) / (ta.size + tb.size);
    return Math.max(lev, dice * 0.9);
  }

  // "A, B & C" / "A feat. B" -> ['A', 'B', 'C']
  function splitArtists(str) {
    return String(str || '')
      .split(/\s*(?:,|&|;|\/|\+)\s*|\s+(?:and|x|feat\.?|ft\.?|featuring|with)\s+/i)
      .map(s => s.trim())
      .filter(Boolean);
  }

  function isUnknownArtist(str) {
    return !str || /^unknown artist$/i.test(String(str).trim());
  }

  // --- Title cleaning ---
  const BRACKET_RE = /\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}|【[^】]*】/g;
  const JUNK_WORDS = new Set([
    'official', 'music', 'video', 'videoclip', 'clip', 'audio', 'lyrics', 'lyric', 'lyrical',
    'visualizer', 'visualiser', 'hd', 'hq', '4k', '8k', 'uhd', '1080p', '720p', 'full', 'mv',
    'explicit', 'clean', 'with', 'out', 'now', 'premiere', 'remastered', 'remaster',
    'closed', 'captions', 'cc', 'subtitulado', 'legendado', 'letra', 'sub', 'subs'
  ]);
  const TRAILING_JUNK = /\s*(?:[-–—|:]\s*)?(?:official\s+(?:music\s+)?(?:video|audio|lyric\s+video|visuali[sz]er|mv)|lyric\s+video|lyrics?|music\s+video|visuali[sz]er)\s*$|\s*[-–—|]\s*(?:hd|hq|4k|8k|uhd|1080p|720p)\s*$/i;
  const REMASTER_SUFFIX = /\s+[-–—]\s+(?:\d{4}\s+)?(?:digital\s+)?remaster(?:ed)?(?:\s+(?:version|\d{4}))?\s*$/i;
  const FEAT_BRACKET = /[\(\[]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^\)\]]+)[\)\]]/i;
  const FEAT_TRAILING = /\s+(?:feat\.?|ft\.?|featuring)\s+(.+)$/i;

  // A bracket is junk when every word in it is a junk word or a number: (Official Video), [4K], (Remastered 2011)
  function isJunkBracket(content) {
    const words = normalizeText(content).split(' ').filter(Boolean);
    return words.every(w => JUNK_WORDS.has(w) || /^\d+$/.test(w));
  }

  // "Song (Official Video) ft. X" -> { title: 'Song', featuring: ['X'] }
  function cleanTitle(raw) {
    let t = String(raw || '').replace(BRACKET_RE, m => isJunkBracket(m.slice(1, -1)) ? ' ' : m);
    for (let i = 0; i < 3; i++) t = t.replace(TRAILING_JUNK, '').replace(REMASTER_SUFFIX, '');

    let featuring = [];
    const m = t.match(FEAT_BRACKET) || t.match(FEAT_TRAILING);
    if (m) {
      featuring = splitArtists(m[1]);
      t = t.replace(m[0], ' ');
    }
    t = t.replace(/\s+/g, ' ').replace(/^[\s\-–—|:]+|[\s\-–—|:]+$/g, '').trim();
    return { title: t, featuring };
  }

  // "AdeleVEVO" -> "Adele", "Daft Punk - Topic" -> "Daft Punk"
  function cleanChannelName(name) {
    let n = String(name || '').trim();
    for (let i = 0; i < 2; i++) {
      const hadVevo = /vevo\s*$/i.test(n);
      n = n.replace(/\s*[-–]\s*topic\s*$/i, '').replace(/\s*vevo\s*$/i, '').replace(/\s+(?:official|music)(?:\s+channel)?\s*$/i, '').trim();
      if (hadVevo) n = n.replace(/([a-z])([A-Z])/g, '$1 $2');      // ArianaGrande -> Ariana Grande
    }
    return n;
  }

  function mentionsChannel(text, channel) {
    const c = compactText(channel), t = compactText(text);
    if (!c || !t) return false;
    return t.includes(c) || (t.length >= 3 && c.includes(t));
  }

  // Turns a raw YouTube video (title + channel) into { artist, title }.
  function parseYouTubeTrack(rawTitle, channel) {
    const isTopic = /[-–]\s*topic\s*$/i.test(channel || '');       // auto-generated artist channel: title is already clean
    const channelName = cleanChannelName(channel);
    const cleaned = cleanTitle(rawTitle);
    let artist = channelName, title = cleaned.title;

    if (!isTopic) {
      const parts = cleaned.title.split(/\s+[-–—]\s+/);
      if (parts.length >= 2) {
        const left = parts[0], right = parts.slice(1).join(' - ');
        const leftHit = mentionsChannel(left, channelName), rightHit = mentionsChannel(right, channelName);
        if (rightHit && !leftHit) {                                 // "Title - Artist"
          artist = right; title = left;
        } else if (!leftHit && !rightHit && /^(?:live|acoustic|remix|instrumental|demo|karaoke|cover|extended|unplugged|remaster)/.test(normalizeText(right))) {
          title = cleaned.title;                                    // "Song - Live at X": not an artist split
        } else {                                                    // "Artist - Title"
          artist = left; title = right;
        }
      }
    }
    if (!artist) artist = 'Unknown Artist';
    return { artist: [artist].concat(cleaned.featuring).join(', '), title };
  }

  // --- Version detection (live, remix, cover, ...) ---
  const VERSION_FLAGS = {
    live: /\blive\b/,
    remix: /\b(?:remix|remixed|rmx|bootleg)\b/,
    cover: /\bcover(?:ed)?\b/,
    acoustic: /\bacoustic\b/,
    unplugged: /\bunplugged\b/,
    instrumental: /\binstrumental\b/,
    karaoke: /\bkaraoke\b/,
    demo: /\bdemo\b/,
    spedUp: /\bsped up\b|\bspeed up\b/,
    slowed: /\bslowed\b/,
    reverb: /\breverb\b/,
    nightcore: /\bnightcore\b/,
    '8d': /\b8d\b/,
    tribute: /\btribute\b/,
    mashup: /\bmashup\b/,
    bassBoosted: /\bbass boosted\b/,
    lofi: /\blo fi\b|\blofi\b/
  };

  function detectVersions(text) {
    const n = normalizeText(text);
    const found = new Set();
    for (const key in VERSION_FLAGS) if (VERSION_FLAGS[key].test(n)) found.add(key);
    return found;
  }

  // "Song (Live at X)" / "Song - Live" -> "Song" (the version is scored separately)
  function stripVersionInfo(title) {
    let t = String(title || '').replace(BRACKET_RE, m => detectVersions(m).size ? ' ' : m);
    t = t.replace(/\s+[-–—]\s+[^-–—]*$/, m => detectVersions(m).size ? ' ' : m);
    return t.replace(/\s+/g, ' ').trim();
  }

  // --- Durations ---
  // YouTube: 'PT3M45S' -> 225000
  function parseIsoDuration(iso) {
    const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
    if (!m) return 0;
    return (((Number(m[1]) || 0) * 60 + (Number(m[2]) || 0)) * 60 + (Number(m[3]) || 0)) * 1000;
  }

  // Files: accepts 225000 (ms), 225 (seconds), '3:45' or '1:02:03'. Returns milliseconds, or 0 if unknown.
  function parseDurationValue(v) {
    if (v === undefined || v === null || v === '') return 0;
    const s = String(v).trim();
    if (s.includes(':')) {
      const parts = s.split(':').map(Number);
      if (parts.some(isNaN)) return 0;
      return parts.reduce((acc, p) => acc * 60 + p, 0) * 1000;
    }
    const n = Number(s);
    if (!isFinite(n) || n <= 0) return 0;
    return n > 20000 ? Math.round(n) : Math.round(n * 1000);
  }

  function durationAdjust(aMs, bMs) {
    if (!aMs || !bMs) return 0;                                     // unknown: no opinion
    const diff = Math.abs(aMs - bMs) / 1000;
    if (diff <= 3) return 0.05;
    if (diff <= 8) return 0;
    if (diff <= 20) return -0.1;
    if (diff <= 45) return -0.2;
    return -0.35;
  }

  // --- Scoring ---
  // source / candidate: { artist (string or array), title, album, durationMs } -> 0 to 1
  function scoreCandidate(src, cand) {
    const s = cleanTitle(src.title), c = cleanTitle(cand.title);
    const titleSim = similarity(stripVersionInfo(s.title), stripVersionInfo(c.title));

    let artistSim = 0.6;                                            // unknown artist: neutral
    if (!isUnknownArtist(src.artist)) {
      const srcArtists = splitArtists(src.artist).concat(s.featuring);
      const candArtists = (Array.isArray(cand.artist) ? cand.artist : splitArtists(cand.artist)).concat(c.featuring);
      artistSim = similarity(src.artist, candArtists.join(' '));
      for (const a of srcArtists) for (const b of candArtists) artistSim = Math.max(artistSim, similarity(a, b));
    }

    const srcVer = detectVersions(src.title + ' ' + (src.album || ''));
    const candVer = detectVersions(cand.title + ' ' + (cand.album || ''));
    let penalty = 0;
    candVer.forEach(k => { if (!srcVer.has(k)) penalty += 0.3; });  // candidate is live/remix/cover, source is not
    srcVer.forEach(k => { if (!candVer.has(k)) penalty += 0.2; });  // source is live/remix/cover, candidate is not
    penalty = Math.min(penalty, 0.6);

    const score = 0.6 * titleSim + 0.4 * artistSim + durationAdjust(src.durationMs, cand.durationMs) - penalty;
    return Math.max(0, Math.min(1, score));
  }

  // Returns { candidate, score } for the best candidate, or null. Ties keep the platform's own ranking.
  function pickBestMatch(src, candidates) {
    let best = null;
    for (const cand of candidates) {
      const score = scoreCandidate(src, cand);
      if (!best || score > best.score) best = { candidate: cand, score };
    }
    return best;
  }

  // Turns a best match into a status for the table: level is 'match', 'review' or 'none'
  function matchOutcome(best) {
    if (!best) return { level: 'none', status: 'Not Found', note: '' };
    const pct = Math.round(best.score * 100);
    const names = [].concat(best.candidate.artist).join(', ');
    const note = `${names} – ${best.candidate.title}`;
    if (best.score >= CLEANUP_CONFIG.acceptScore) return { level: 'match', status: `Matched (${pct}%)`, note };
    if (best.score >= CLEANUP_CONFIG.reviewScore) return { level: 'review', status: `Low confidence (${pct}%)`, note };
    return { level: 'none', status: 'Not Found', note: `Closest: ${note} (${pct}%)` };
  }

  function shouldAddMatch(outcome) {
    return outcome.level === 'match' || (outcome.level === 'review' && CLEANUP_CONFIG.addLowConfidence);
  }

  // What to type into a destination search box for a track.
  function buildSearchTerms(track) {
    const c = cleanTitle(track.title);
    const artist = isUnknownArtist(track.artist) ? '' : (splitArtists(track.artist)[0] || '');
    return {
      artist,
      baseTitle: stripVersionInfo(c.title) || c.title,              // without "(Live)", "- Remix" ...
      fullTitle: c.title                                            // with version info kept
    };
  }