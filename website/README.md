# BBC Sounds Podcast Recommendation System — Web Edition

This folder contains the full web version of the BBC Sounds Podcast Recommendation System, wired directly to the project's shared `../database.db` SQLite database, `../bbc_podcasts_pictures/` artwork, and bundled `../BBCReithSans/Web/WOFF2/` web fonts.

## Running the Website

No external packages (`pip install`) are required — `server.py` uses Python's built-in `http.server` and `sqlite3` modules.

From the project root:

```powershell
python website/server.py --open
```

Or specify a custom host/port:

```powershell
python website/server.py --host 127.0.0.1 --port 8000 --open
```

Then open **http://127.0.0.1:8000** in your browser.

## Shared Database

- Reads and writes directly to `../database.db` (the exact same SQLite database used by `gui.py`), including:
  - `listeners` (Listener IDs, salted `scrypt` password hashes, display names, avatars, survey genres & length preferences, favourites)
  - `podcasts` (100 BBC programmes, categories, regions, release frequencies, awards, download counts)
  - `listening_history`, `last_listened`, `listening_recency`, `user_downloads`, and `user_accessibility` (theme, text size, English/Welsh language, reduced motion, screen reader)
- Existing legacy Listener IDs (e.g. `1001` with default password `1`, unless already changed) work identically across both the desktop app and website.
