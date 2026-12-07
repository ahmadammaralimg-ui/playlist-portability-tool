# Music Porter (Playlist Portability Tool)

## Description
Music Porter helps listeners move playlists between Spotify, YouTube Music and local `.csv` / `.json` files.
Matching and exporting happen in the browser, so your playlists stay private.

## Steps to run the web app
1. Download all the files and keep the folder structure (see below).
2. Open the `playlist-tool` folder in VS Code (File > Open Folder).
3. Start Live Server (or run `python3 -m http.server 5500 --bind 127.0.0.1` inside the folder).
4. Open `http://127.0.0.1:5500/` in your browser. Do not open `index.html` directly from the file system.

## Project structure
```
playlist-tool/
├── index.html
├── css/style.css          light and dark theme (follows the browser setting)
├── images/                logo and favicon
└── js/
    ├── config.js          OAuth client IDs and the optional SERVER_URL
    ├── state.js, utils.js shared state and helpers
    ├── cleanup.js         title cleaning and match scoring
    ├── spotify.js, youtube.js, transfer.js
    ├── ui.js              export page rendering and events
    ├── account.js         profiles: this device or server account
    ├── library.js         liked songs, saved playlists, create playlist
    ├── search.js          search across connected platforms
    ├── router.js          pages (#home, #export, #library, #search), sidebar, top bar
    └── main.js            start-up
```

## Accounts (optional)
Logging in only stores light data: student status, liked songs and saved playlists.

- **On this device (default):** a profile stored in this browser (`localStorage`). A passcode is optional; it is stored as a salted PBKDF2 hash and only locks the profile inside this app. It is not encryption, so anyone with access to the browser profile can read the saved data.
- **Server account:** set `SERVER_URL` in `js/config.js` (for example `https://example.com/api`). The "Server account" tab then appears. Your server needs these endpoints (JSON in and out, CORS enabled for the site):

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/register` | `{ "email", "password" }` | `{ "token", "user": { "id", "name" } }` |
| POST | `/auth/login` | `{ "email", "password" }` | `{ "token", "user": { "id", "name" } }` |
| GET | `/me/data` | none (header `Authorization: Bearer <token>`) | `{ "student": { "isStudent", "school" }, "liked": [], "playlists": [] }` |
| PUT | `/me/data` | the same object | any 2xx |

Errors should return a non-2xx status with `{ "error": "message" }`. A `401` logs the user out.

## Notes
- Search uses Spotify and YouTube Music only when they are connected. Each YouTube search uses about 100 of the 10,000 daily API units.
- Spotify (development mode) and Google (testing mode) only allow the accounts you added in their consoles.

## Contact
Email: aam464@student.bham.ac.uk
