"""Zero-dependency HTTP + JSON API server for the BBC Sounds Podcast Recommendation System website.

Connects directly to the project's shared ../database.db SQLite database and serves:
- Static frontend files from ./website/
- Podcast cover artwork from ../bbc_podcasts_pictures/ at /media/covers/<file>
- Bundled BBC Reith Sans web fonts from ../BBCReithSans/Web/WOFF2/ at /media/fonts/<file>
- REST API endpoints under /api/* mirroring all desktop GUI features and SQLite tables.

Run from anywhere:
    python website/server.py
"""
from __future__ import annotations

import argparse
from difflib import SequenceMatcher
import hashlib
import hmac
from http import HTTPStatus
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import random
import re
import secrets
import sqlite3
import sys
import threading
import time
import unicodedata
from urllib.parse import parse_qs, unquote, urlparse
import webbrowser

WEBSITE_DIR = Path(__file__).resolve().parent
ROOT_DIR = WEBSITE_DIR.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from last_listened import get_last_listened, order_listening_history, record_last_listened  # noqa: E402

DATABASE_PATH = ROOT_DIR / "database.db"
PICTURES_DIR = ROOT_DIR / "bbc_podcasts_pictures"
WEB_FONTS_DIR = ROOT_DIR / "BBCReithSans" / "Web" / "WOFF2"
LOGO_PATH = ROOT_DIR / "bbc sounds logo.png"

GENRE_LIST = [
    "News", "Travel", "History", "Comedy", "True Crime", "Technology",
    "Science", "Business", "Gaming", "Entertainment", "Sport", "Health",
]
DURATION_RANGES = {"Short": (0, 30), "Medium": (25, 45), "Long": (45, 60)}
VALID_AVATARS = ("default", "vinyl", "headphones", "mic", "waves", "owl", "bot", "sunset")
VALID_THEMES = ("dark", "light", "high_contrast")
VALID_AGES = ("16-18", "19-25", "26-35", "36-50", "50+")

GENRE_DETAILS = {
    "News": ("#6e0b15", "N", "Headlines, investigations and current affairs", ("#a31625", "#2d050a", "#ff5c6c")),
    "Travel": ("#085160", "✈", "Journeys, places and stories from around the world", ("#0e7c90", "#04242c", "#4ce0f5")),
    "History": ("#5f3a12", "H", "People and events that shaped our world", ("#8f571b", "#291806", "#ffbe6b")),
    "Comedy": ("#9b3209", "☺", "Stand-up, panel shows and funny conversations", ("#d14710", "#3d1203", "#ff9466")),
    "True Crime": ("#230c33", "?", "Real cases, mysteries and investigations", ("#4a186b", "#12051c", "#c88aff")),
    "Technology": ("#0b285e", ">_", "Digital culture, inventions and the future", ("#1648a1", "#05122b", "#6ea8ff")),
    "Science": ("#0d4b47", "Σ", "Discoveries, nature and how things work", ("#157a73", "#05211f", "#5ef2e6")),
    "Business": ("#172d4b", "£", "Money, markets, careers and entrepreneurship", ("#274f82", "#0a1424", "#82b4f5")),
    "Gaming": ("#3a1066", "◈", "Games, creators and player culture", ("#641db0", "#18062b", "#be85ff")),
    "Entertainment": ("#6e1142", "★", "Film, television, music and celebrity stories", ("#ab1b67", "#2e061b", "#ff7ac1")),
    "Sport": ("#114d24", "⚡", "Matches, athletes and expert sporting analysis", ("#1c7d3b", "#07210f", "#66ed91")),
    "Health": ("#164e63", "♥", "Wellbeing, medicine and healthier living", ("#227a99", "#082029", "#73dbfa")),
}

mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")

_DB_LOCK = threading.RLock()
_SESSIONS_LOCK = threading.Lock()
_SESSIONS: dict[str, dict] = {}
_RATE_LIMIT_LOCK = threading.Lock()
_LOGIN_RATE_LIMIT: dict[str, dict] = {}
_SORT_SQL_CACHE: list[str | None] = [None]
_PICTURE_INDEX_CACHE: list[tuple | None] = [None]


def format_user_id(raw_value):
    """Normalize numeric Listener IDs to int while preserving string IDs if any exist."""
    cleaned = str(raw_value or "").strip()
    if cleaned.isdigit():
        return int(cleaned)
    return cleaned


def sanitize_column_name(col_name: str) -> str:
    """Safely quote an identifier inspected from PRAGMA table_info."""
    return '"' + str(col_name).replace('"', '""') + '"'


def get_db() -> sqlite3.Connection:
    """Open a configured SQLite connection to the shared project database.db."""
    conn = sqlite3.connect(str(DATABASE_PATH), timeout=10, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA temp_store = MEMORY")
        conn.execute("PRAGMA cache_size = -8000")
    except sqlite3.Error:
        pass
    return conn


def get_row_field(row, key_name: str, default_val=None):
    """Case-insensitive lookup on a sqlite3.Row."""
    if row is None:
        return default_val
    lookup = {k.lower(): row[k] for k in row.keys()}
    return lookup.get(key_name.lower(), default_val)


def ensure_schema():
    """Ensure all optional columns and auxiliary tables exist in database.db (matching desktop GUI)."""
    with _DB_LOCK:
        conn = get_db()
        try:
            with conn:
                l_cols = {r[1].lower() for r in conn.execute("PRAGMA table_info(listeners)").fetchall()}
                if "name" not in l_cols:
                    conn.execute("ALTER TABLE listeners ADD COLUMN Name TEXT")
                if "avatar" not in l_cols:
                    conn.execute("ALTER TABLE listeners ADD COLUMN Avatar TEXT")
                if "password" not in l_cols:
                    conn.execute("ALTER TABLE listeners ADD COLUMN Password TEXT")

                conn.execute(
                    "CREATE TABLE IF NOT EXISTS user_accessibility ("
                    "ListenerID PRIMARY KEY NOT NULL, "
                    "TextScale REAL NOT NULL DEFAULT 1.0, "
                    "Theme TEXT NOT NULL DEFAULT 'dark', "
                    "Language TEXT NOT NULL DEFAULT 'en', "
                    "ReducedMotion INTEGER NOT NULL DEFAULT 0, "
                    "ScreenReader INTEGER NOT NULL DEFAULT 0)"
                )
                a_cols = {r[1].lower() for r in conn.execute("PRAGMA table_info(user_accessibility)").fetchall()}
                for col, ddl in (
                    ("language", "Language TEXT NOT NULL DEFAULT 'en'"),
                    ("reducedmotion", "ReducedMotion INTEGER NOT NULL DEFAULT 0"),
                    ("screenreader", "ScreenReader INTEGER NOT NULL DEFAULT 0"),
                ):
                    if col not in a_cols:
                        conn.execute(f"ALTER TABLE user_accessibility ADD COLUMN {ddl}")

                conn.execute(
                    "CREATE TABLE IF NOT EXISTS user_downloads ("
                    "ListenerID NOT NULL, "
                    "PodcastID NOT NULL, "
                    "DownloadedAt REAL NOT NULL DEFAULT 0, "
                    "PRIMARY KEY (ListenerID, PodcastID))"
                )
                conn.execute(
                    "CREATE TABLE IF NOT EXISTS last_listened ("
                    "ListenerID PRIMARY KEY NOT NULL, PodcastID NOT NULL)"
                )
                conn.execute(
                    "CREATE TABLE IF NOT EXISTS listening_recency ("
                    "ListenerID NOT NULL, PodcastID NOT NULL, PlayOrder INTEGER NOT NULL, "
                    "PRIMARY KEY (ListenerID, PodcastID))"
                )
        finally:
            conn.close()


# --- Password hashing & validation (identical scrypt format to gui_parts/db_queries.py) ---

def validate_password_strength(password: str) -> tuple[bool, str]:
    pw = str(password or "")
    if len(pw) < 8:
        return False, "Password must be at least 8 characters long."
    if len(pw) > 128:
        return False, "Password must be 128 characters or fewer."
    missing = []
    if not any(ch.isupper() for ch in pw):
        missing.append("an uppercase letter")
    if not any(ch.islower() for ch in pw):
        missing.append("a lowercase letter")
    if not any(ch.isdigit() for ch in pw):
        missing.append("a number")
    if missing:
        return False, "Password must include " + ", ".join(missing) + "."
    return True, ""


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(
        str(password).encode("utf-8"),
        salt=salt,
        n=2**14,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt.hex()}${digest.hex()}"


def check_password_hash(password: str, stored_value) -> bool:
    stored = str(stored_value or "")
    if not stored.startswith("scrypt$"):
        legacy_plain = stored if stored != "" else "1"
        return hmac.compare_digest(str(password), legacy_plain)
    try:
        _scheme, salt_hex, hash_hex = stored.split("$", 2)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.scrypt(
            str(password).encode("utf-8"),
            salt=salt,
            n=2**14,
            r=8,
            p=1,
            dklen=len(expected),
        )
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def verify_and_upgrade_password(conn: sqlite3.Connection, listener_id, password_text: str, stored_value) -> bool:
    stored = str(stored_value or "")
    if stored.startswith("scrypt$"):
        return check_password_hash(password_text, stored)
    legacy_plain = stored if stored != "" else "1"
    hashed = hash_password(legacy_plain)
    conn.execute("UPDATE listeners SET Password = ? WHERE ListenerID = ?", (hashed, listener_id))
    return hmac.compare_digest(str(password_text), legacy_plain)


# --- Podcast cover picture matching (identical to gui_parts/widgets.py) ---

_NOISE_WORDS = {"bbc", "podcast", "podcasts", "the", "show", "radio", "sounds"}


def _normalize_title_key(text: str) -> tuple[str, str]:
    norm = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode("ascii").lower()
    tokens = re.findall(r"[a-z0-9]+", norm)
    return " ".join(tokens), "".join(tokens)


def _strip_noise_words(spaced: str) -> list[str]:
    tokens = [t for t in spaced.split() if t not in _NOISE_WORDS]
    return tokens if tokens else spaced.split()


def _get_picture_index():
    if _PICTURE_INDEX_CACHE[0] is not None:
        return _PICTURE_INDEX_CACHE[0]
    by_spaced = {}
    by_compact = {}
    by_stripped = {}
    by_pid = {}
    entries = []
    if PICTURES_DIR.is_dir():
        exts = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
        for path in sorted(PICTURES_DIR.iterdir()):
            if not path.is_file() or path.suffix.lower() not in exts:
                continue
            stem = path.stem
            m_pid = re.match(r"^(?:podcast[_-]*)?0*(\d+)(?:[_-]|$)", stem, flags=re.IGNORECASE)
            if m_pid:
                by_pid.setdefault(int(m_pid.group(1)), path.name)
            spaced, compact = _normalize_title_key(stem)
            if not compact:
                continue
            by_spaced.setdefault(spaced, path.name)
            by_compact.setdefault(compact, path.name)
            core = _strip_noise_words(spaced)
            core_compact = "".join(core)
            if core_compact:
                by_stripped.setdefault(core_compact, path.name)
            entries.append((spaced, compact, core_compact, set(core), path.name))
    idx = (by_spaced, by_compact, by_stripped, by_pid, entries)
    _PICTURE_INDEX_CACHE[0] = idx
    return idx


def find_podcast_cover_url(title_text: str, pid=None) -> str | None:
    spaced, compact = _normalize_title_key(title_text)
    by_spaced, by_compact, by_stripped, by_pid, entries = _get_picture_index()
    if not entries:
        return None
    if spaced in by_spaced:
        return f"/media/covers/{by_spaced[spaced]}"
    if compact in by_compact:
        return f"/media/covers/{by_compact[compact]}"
    core_tokens = _strip_noise_words(spaced)
    core_compact = "".join(core_tokens)
    if core_compact and core_compact in by_stripped:
        return f"/media/covers/{by_stripped[core_compact]}"
    if pid is not None:
        try:
            pid_int = int(str(pid).strip())
            if pid_int in by_pid:
                return f"/media/covers/{by_pid[pid_int]}"
        except (TypeError, ValueError):
            pass
        pid_str = str(pid).strip().lower()
        if pid_str in by_compact:
            return f"/media/covers/{by_compact[pid_str]}"
    title_token_set = set(core_tokens) if core_tokens else set(spaced.split())
    best_name = None
    best_score = 0.0
    for _f_sp, _f_cp, f_core_cp, f_tokens, fname in entries:
        if core_compact and f_core_cp and (core_compact in f_core_cp or f_core_cp in core_compact):
            ratio = min(len(core_compact), len(f_core_cp)) / float(max(len(core_compact), len(f_core_cp)))
            if ratio >= 0.60 and ratio > best_score:
                best_score = ratio
                best_name = fname
                continue
        if title_token_set and f_tokens:
            overlap = len(title_token_set & f_tokens)
            union = len(title_token_set | f_tokens)
            score = overlap / float(union)
            if score >= 0.60 and score > best_score:
                best_score = score
                best_name = fname
    return f"/media/covers/{best_name}" if best_name else None


# --- Core query helpers ---

def determine_sort_sql(conn: sqlite3.Connection) -> str:
    if _SORT_SQL_CACHE[0] is not None:
        return _SORT_SQL_CACHE[0]
    columns_map = {r[1].lower(): r[1] for r in conn.execute("PRAGMA table_info(podcasts)")}
    for candidate in ("averagerating", "average_rating", "ratingaverage"):
        if candidate in columns_map:
            _SORT_SQL_CACHE[0] = sanitize_column_name(columns_map[candidate]) + " DESC"
            break
    else:
        _SORT_SQL_CACHE[0] = "Title COLLATE NOCASE ASC"
    return _SORT_SQL_CACHE[0]


def get_podcast_averages(conn: sqlite3.Connection) -> dict[int, float]:
    rows = conn.execute(
        "SELECT PodcastID, AVG(RatingGiven) FROM listening_history "
        "WHERE RatingGiven BETWEEN 1 AND 5 GROUP BY PodcastID"
    ).fetchall()
    return {r[0]: float(r[1]) for r in rows if r[1] is not None}


def shuffle_podcasts(rows, limit: int, averages: dict) -> list:
    def draw_priority(row):
        score = max(0.25, float(averages.get(row[0], 2.5)))
        return random.expovariate(score)
    return sorted(rows, key=draw_priority)[:limit]


def serialize_podcast_card(row, averages: dict, *, user_rating=None, times_listened=None) -> dict:
    pid = row[0]
    title = str(row[1] or f"Podcast {pid}")
    category = str(row[2] or "Programme")
    length_mins = row[3] if len(row) > 3 else None
    avg = averages.get(pid)
    g_info = GENRE_DETAILS.get(category, ("#373e79", category[:1].upper(), "", ("#4a539e", "#191d38", "#ff914d")))
    item = {
        "id": pid,
        "title": title,
        "category": category,
        "length_mins": int(length_mins) if length_mins is not None else None,
        "average_rating": round(float(avg), 1) if avg is not None else None,
        "average_text": f"★ {avg:.1f} / 5 average" if avg is not None else "Not yet rated",
        "cover_url": find_podcast_cover_url(title, pid=pid),
        "fallback_color": g_info[0],
        "fallback_glyph": g_info[1],
        "accent_color": g_info[3][2],
    }
    if user_rating is not None:
        item["user_rating"] = int(user_rating)
    if times_listened is not None:
        item["times_listened"] = int(times_listened)
    return item


def query_podcasts(conn: sqlite3.Connection, search_term: str = "", item_limit: int = 100, *, shuffle: bool = False):
    averages = get_podcast_averages(conn)
    cleaned = " ".join(str(search_term or "").strip().split())
    if not cleaned:
        q_sql = "SELECT PodcastID, Title, Category, AverageLengthMins FROM podcasts"
        params: list = []
        if not shuffle:
            q_sql += f" ORDER BY {determine_sort_sql(conn)} LIMIT ?"
            params.append(item_limit)
        rows = conn.execute(q_sql, params).fetchall()
        chosen = shuffle_podcasts(rows, item_limit, averages) if shuffle else rows
        return [serialize_podcast_card(r, averages) for r in chosen]

    all_rows = conn.execute(
        "SELECT PodcastID, Title, Category, AverageLengthMins, BBCRegion, AudienceRating FROM podcasts"
    ).fetchall()
    if not all_rows:
        return []

    q = cleaned.lower()
    q_tokens = [tok for tok in q.split() if tok]

    def row_rating(r):
        avg = averages.get(r[0])
        if avg is not None:
            return float(avg)
        return float(r[5]) if r[5] is not None else 2.5

    def direct_match_rank(r):
        title_l = str(r[1] or "").lower().strip()
        cat_l = str(r[2] or "").lower().strip()
        reg_l = str(r[4] or "").lower().strip()
        if title_l == q:
            tier = 0
        elif title_l.startswith(q):
            tier = 1
        elif q in title_l:
            tier = 2
        elif cat_l == q or reg_l == q:
            tier = 3
        elif q in cat_l or q in reg_l:
            tier = 4
        elif q_tokens and all((tok in title_l or tok in cat_l or tok in reg_l) for tok in q_tokens):
            tier = 5
        else:
            return None
        return (tier, len(title_l), -row_rating(r))

    direct_candidates = []
    for r in all_rows:
        rk = direct_match_rank(r)
        if rk is not None:
            direct_candidates.append((rk, r))

    if direct_candidates:
        direct_candidates.sort(key=lambda item: item[0])
        primary_row = direct_candidates[0][1]
    else:
        best_score = 0.0
        primary_row = None
        for r in all_rows:
            title_l = str(r[1] or "").lower().strip()
            cat_l = str(r[2] or "").lower().strip()
            reg_l = str(r[4] or "").lower().strip()
            fuzzy = max(
                SequenceMatcher(None, q, title_l).ratio(),
                SequenceMatcher(None, q, cat_l).ratio() * 0.9,
                SequenceMatcher(None, q, reg_l).ratio() * 0.85,
            )
            if fuzzy > best_score:
                best_score = fuzzy
                primary_row = r
        if primary_row is None or best_score < 0.35:
            return []

    primary_id = primary_row[0]
    primary_title = str(primary_row[1] or "").lower().strip()
    primary_cat = str(primary_row[2] or "").lower().strip()
    primary_reg = str(primary_row[4] or "").lower().strip()
    query_matched_title = (q in primary_title) or (
        bool(q_tokens) and any(tok in primary_title for tok in q_tokens)
    )
    ref_tokens = {tok for tok in q_tokens if len(tok) >= 2}
    if query_matched_title:
        ref_tokens |= {tok for tok in primary_title.split() if len(tok) >= 2}

    related_pool = []
    for r in all_rows:
        if r[0] == primary_id:
            continue
        title_l = str(r[1] or "").lower().strip()
        cat_l = str(r[2] or "").lower().strip()
        reg_l = str(r[4] or "").lower().strip()
        sim = 0.0
        if q in title_l:
            sim += 4.5
        if q in cat_l:
            sim += 4.0
        if q in reg_l:
            sim += 3.5
        if primary_cat and cat_l == primary_cat:
            sim += 2.6
        if primary_reg and reg_l == primary_reg:
            sim += 2.0

        title_tokens = {tok for tok in title_l.split() if len(tok) >= 2}
        if ref_tokens and title_tokens:
            overlap = len(ref_tokens & title_tokens) / float(len(ref_tokens))
            sim += overlap * 1.6
        title_ratio = SequenceMatcher(None, q, title_l).ratio()
        if query_matched_title:
            title_ratio = max(title_ratio, SequenceMatcher(None, primary_title, title_l).ratio() * 0.85)
        if title_ratio >= 0.45:
            sim += title_ratio * 1.8

        if sim >= 2.0:
            rating = max(0.5, row_rating(r))
            jitter = random.uniform(-0.85, 0.85) if shuffle else 0.0
            score = rating * 2.0 + sim * 0.65 + jitter
            related_pool.append((-score, title_l, r))

    related_pool.sort(key=lambda item: (item[0], item[1]))
    ordered = [primary_row] + [r for _, _, r in related_pool]
    return [serialize_podcast_card(r, averages) for r in ordered[:item_limit]]


def get_custom_recommendations(conn: sqlite3.Connection, listener_row, count_limit: int = 16, *, shuffle: bool = False):
    averages = get_podcast_averages(conn)
    user_genres = [
        g.strip()
        for g in str(get_row_field(listener_row, "FavoriteGenres", "") or "").split(",")
        if g.strip()
    ]
    preferred_len = get_row_field(listener_row, "LengthPreference", None)
    if not user_genres or preferred_len not in DURATION_RANGES:
        return []
    low_limit, high_limit = DURATION_RANGES[preferred_len]
    marks = ",".join("?" for _ in user_genres)
    q_sql = (
        "SELECT PodcastID, Title, Category, AverageLengthMins FROM podcasts "
        f"WHERE Category IN ({marks}) AND AverageLengthMins BETWEEN ? AND ?"
    )
    params = (*user_genres, low_limit, high_limit)
    if not shuffle:
        q_sql += f" ORDER BY {determine_sort_sql(conn)} LIMIT ?"
        params += (count_limit,)
    rows = conn.execute(q_sql, params).fetchall()
    chosen = shuffle_podcasts(rows, count_limit, averages) if shuffle else rows
    return [serialize_podcast_card(r, averages) for r in chosen]


def load_accessibility(conn: sqlite3.Connection, listener_id) -> dict:
    row = conn.execute(
        "SELECT TextScale, Theme, Language, ReducedMotion, ScreenReader "
        "FROM user_accessibility WHERE ListenerID = ?",
        (listener_id,),
    ).fetchone()
    if not row:
        return {
            "text_scale": 1.0,
            "theme": "dark",
            "language": "en",
            "reduced_motion": False,
            "screen_reader": False,
        }
    try:
        scale = round(max(0.80, min(1.40, float(row[0]))), 2)
    except (TypeError, ValueError):
        scale = 1.0
    theme = str(row[1] or "dark").strip().lower()
    if theme not in VALID_THEMES:
        theme = "dark"
    lang = "cy" if str(row[2] or "").strip().lower() == "cy" else "en"
    return {
        "text_scale": scale,
        "theme": theme,
        "language": lang,
        "reduced_motion": bool(row[3]),
        "screen_reader": bool(row[4]),
    }


def serialize_last_listened(conn: sqlite3.Connection, listener_id, dismissed_pid=None):
    recent = get_last_listened(conn, listener_id)
    if recent is None:
        return None
    if dismissed_pid is not None and str(recent[0]) == str(dismissed_pid):
        return None
    averages = get_podcast_averages(conn)
    avg = averages.get(recent[0])
    g_info = GENRE_DETAILS.get(str(recent[2] or ""), ("#373e79", "P", "", ("#4a539e", "#191d38", "#ff914d")))
    return {
        "id": recent[0],
        "title": recent[1],
        "category": recent[2] or "Programme",
        "average_rating": round(float(avg), 1) if avg is not None else None,
        "average_text": f"★ {avg:.1f} / 5 average" if avg is not None else "Not yet rated",
        "cover_url": find_podcast_cover_url(recent[1], pid=recent[0]),
        "fallback_color": g_info[0],
        "fallback_glyph": g_info[1],
    }


def build_user_session_payload(conn: sqlite3.Connection, listener_id, dismissed_pid=None) -> dict | None:
    row = conn.execute("SELECT * FROM listeners WHERE ListenerID = ?", (listener_id,)).fetchone()
    if row is None:
        return None
    name_val = str(get_row_field(row, "Name", None) or get_row_field(row, "Username", None) or "").strip()
    avatar_val = str(get_row_field(row, "Avatar", "default") or "default").strip()
    if avatar_val not in VALID_AVATARS:
        avatar_val = "default"
    fav_genres = [
        g.strip() for g in str(get_row_field(row, "FavoriteGenres", "") or "").split(",") if g.strip()
    ]
    fav_podcasts = [
        p.strip() for p in str(get_row_field(row, "FavoritePodcasts", "") or "").split(",") if p.strip()
    ]
    length_pref = get_row_field(row, "LengthPreference", "") or ""
    survey_done = bool(get_row_field(row, "CompleteSurvey", 0))
    return {
        "listener_id": row["ListenerID"],
        "name": name_val,
        "avatar": avatar_val,
        "age_group": get_row_field(row, "AgeGroup", "") or "",
        "favorite_genres": fav_genres,
        "favorite_podcasts": fav_podcasts,
        "length_preference": length_pref,
        "complete_survey": survey_done,
        "accessibility": load_accessibility(conn, listener_id),
        "last_listened": serialize_last_listened(conn, listener_id, dismissed_pid=dismissed_pid),
    }


def get_genres_catalog(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute(
        "SELECT DISTINCT Category FROM podcasts "
        "WHERE Category IS NOT NULL AND TRIM(Category) <> '' "
        "ORDER BY Category COLLATE NOCASE"
    ).fetchall()
    avail = {str(r[0]).strip() for r in rows}
    ordered = [g for g in GENRE_LIST if g in avail]
    ordered.extend(sorted(avail.difference(ordered), key=str.casefold))
    result = []
    for name in ordered:
        base_col, glyph, desc, (grad_top, grad_bot, accent) = GENRE_DETAILS.get(
            name,
            ("#373e79", name[:1].upper(), f"Explore {name.lower()} shows and stories", ("#4a539e", "#1a1e3b", "#ff914d")),
        )
        result.append({
            "name": name,
            "icon": glyph,
            "description": desc,
            "base_color": base_col,
            "grad_top": grad_top,
            "grad_bottom": grad_bot,
            "accent": accent,
        })
    return result


class BBCSoundsRequestHandler(BaseHTTPRequestHandler):
    server_version = "BBCSoundsWeb/1.0"

    def log_message(self, fmt: str, *args):
        # Keep console logs concise and clean.
        sys.stderr.write(f"[BBC Sounds Web] {self.address_string()} - {fmt % args}\n")

    # --- Response & Cookie helpers ---

    def _get_session(self) -> tuple[str | None, dict | None]:
        raw_cookie = self.headers.get("Cookie", "")
        if raw_cookie:
            cookie = SimpleCookie()
            try:
                cookie.load(raw_cookie)
                if "bbc_session" in cookie:
                    token = cookie["bbc_session"].value
                    with _SESSIONS_LOCK:
                        sess = _SESSIONS.get(token)
                        if sess is not None:
                            return token, sess
            except Exception:
                pass
        auth_hdr = self.headers.get("X-Session-Token", "").strip()
        if auth_hdr:
            with _SESSIONS_LOCK:
                sess = _SESSIONS.get(auth_hdr)
                if sess is not None:
                    return auth_hdr, sess
        return None, None

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or 0)
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 1024 * 256))
        try:
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:
            return {}

    def _send_json(self, payload: dict, status: int = 200, *, set_cookie: str | None = None, clear_cookie: bool = False):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if set_cookie is not None:
            self.send_header(
                "Set-Cookie",
                f"bbc_session={set_cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800",
            )
        elif clear_cookie:
            self.send_header(
                "Set-Cookie",
                "bbc_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
            )
        self.end_headers()
        self.wfile.write(body)

    def _serve_file(self, target_path: Path, *, cache_seconds: int = 0):
        if not target_path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return
        ctype, _ = mimetypes.guess_type(str(target_path))
        if not ctype:
            ctype = "application/octet-stream"
        data = target_path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        if cache_seconds > 0:
            self.send_header("Cache-Control", f"public, max-age={cache_seconds}")
        else:
            self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    # --- HTTP Verbs ---

    def do_GET(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query)

        if path.startswith("/api/"):
            self._handle_api_get(path, qs)
            return

        if path == "/media/logo.png":
            self._serve_file(LOGO_PATH, cache_seconds=3600)
            return

        if path.startswith("/media/covers/"):
            fname = Path(path.removeprefix("/media/covers/")).name
            candidate = (PICTURES_DIR / fname).resolve()
            if candidate.parent == PICTURES_DIR.resolve():
                self._serve_file(candidate, cache_seconds=3600)
                return
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        if path.startswith("/media/fonts/"):
            fname = Path(path.removeprefix("/media/fonts/")).name
            candidate = (WEB_FONTS_DIR / fname).resolve()
            if candidate.parent == WEB_FONTS_DIR.resolve():
                self._serve_file(candidate, cache_seconds=86400)
                return
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        # Static website files from ./website/
        if path in ("/", "/index.html"):
            self._serve_file(WEBSITE_DIR / "index.html")
            return

        rel = path.lstrip("/")
        candidate = (WEBSITE_DIR / rel).resolve()
        if WEBSITE_DIR.resolve() in candidate.parents and candidate.is_file() and candidate.name != "server.py":
            self._serve_file(candidate)
            return

        # SPA fallback to index.html for client-side routes
        self._serve_file(WEBSITE_DIR / "index.html")

    def do_POST(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if not path.startswith("/api/"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self._handle_api_post(path)

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        if not path.startswith("/api/"):
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        self._handle_api_delete(path)

    # --- API Routing ---

    def _require_user(self):
        _tok, sess = self._get_session()
        if not sess or sess.get("listener_id") is None:
            self._send_json({"error": "Not signed in."}, status=401)
            return None
        return sess

    def _handle_api_get(self, path: str, qs: dict):
        try:
            if path == "/api/session":
                _tok, sess = self._get_session()
                with get_db() as conn:
                    genres = get_genres_catalog(conn)
                    if not sess or sess.get("listener_id") is None:
                        self._send_json({"authenticated": False, "genres": genres, "all_genres": GENRE_LIST})
                        return
                    user_payload = build_user_session_payload(
                        conn, sess["listener_id"], dismissed_pid=sess.get("dismissed_last_listened")
                    )
                    if user_payload is None:
                        self._send_json({"authenticated": False, "genres": genres, "all_genres": GENRE_LIST})
                        return
                    self._send_json({
                        "authenticated": True,
                        "user": user_payload,
                        "genres": genres,
                        "all_genres": GENRE_LIST,
                    })
                return

            sess = self._require_user()
            if sess is None:
                return
            uid = sess["listener_id"]
            dismissed = sess.get("dismissed_last_listened")

            with get_db() as conn:
                if path == "/api/home":
                    listener_row = conn.execute(
                        "SELECT * FROM listeners WHERE ListenerID = ?", (uid,)
                    ).fetchone()
                    averages = get_podcast_averages(conn)
                    fav_ids = [
                        x.strip()
                        for x in str(get_row_field(listener_row, "FavoritePodcasts", "") or "").split(",")
                        if x.strip()
                    ]
                    h_counts = conn.execute(
                        "SELECT COUNT(*), COUNT(h.RatingGiven) "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ?",
                        (uid,),
                    ).fetchone()
                    h_rows = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins, "
                        "h.TimesListened, h.RatingGiven "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ? ORDER BY COALESCE(h.TimesListened, 0) DESC, "
                        "p.Title COLLATE NOCASE LIMIT 16",
                        (uid,),
                    ).fetchall()
                    fav_count = 0
                    if fav_ids:
                        ph = ",".join("?" for _ in fav_ids)
                        fav_count = conn.execute(
                            f"SELECT COUNT(*) FROM podcasts WHERE PodcastID IN ({ph})", fav_ids
                        ).fetchone()[0]

                    recs = get_custom_recommendations(conn, listener_row, 8)
                    recent_cards = [serialize_podcast_card(r, averages, times_listened=r[4]) for r in h_rows[:8]]
                    catalogue_cards = query_podcasts(conn, "", 8, shuffle=False) if not recent_cards else []
                    self._send_json({
                        "stats": {
                            "history_count": int(h_counts[0] or 0),
                            "favourite_count": int(fav_count or 0),
                            "rating_count": int(h_counts[1] or 0),
                        },
                        "made_for_you": recs,
                        "pick_up": recent_cards,
                        "catalogue": catalogue_cards,
                        "user": build_user_session_payload(conn, uid, dismissed_pid=dismissed),
                    })
                    return

                if path == "/api/podcasts":
                    q = (qs.get("q", [""])[0] or "").strip()
                    limit = max(1, min(100, int(qs.get("limit", ["100"])[0] or 100)))
                    shuffle = qs.get("shuffle", ["0"])[0] in ("1", "true", "yes")
                    items = query_podcasts(conn, q, item_limit=limit, shuffle=shuffle)
                    self._send_json({"items": items, "genres": get_genres_catalog(conn)})
                    return

                m_pod = re.match(r"^/api/podcasts/(\d+)$", path)
                if m_pod:
                    pid = int(m_pod.group(1))
                    rec = conn.execute(
                        "SELECT PodcastID, Title, Category, AverageLengthMins, "
                        "BBCRegion, DownloadCount, AwardWinner, ReleaseFrequency "
                        "FROM podcasts WHERE PodcastID = ?",
                        (pid,),
                    ).fetchone()
                    if not rec:
                        self._send_json({"error": "Programme unavailable."}, status=404)
                        return
                    averages = get_podcast_averages(conn)
                    h_rec = conn.execute(
                        "SELECT TimesListened, RatingGiven FROM listening_history "
                        "WHERE ListenerID = ? AND PodcastID = ?",
                        (uid, pid),
                    ).fetchone()
                    r_rows = conn.execute(
                        "SELECT RatingGiven, COUNT(*) FROM listening_history "
                        "WHERE PodcastID = ? AND RatingGiven BETWEEN 1 AND 5 GROUP BY RatingGiven",
                        (pid,),
                    ).fetchall()
                    rating_counts = {str(s): 0 for s in (5, 4, 3, 2, 1)}
                    for sv, cnt in r_rows:
                        si = str(int(round(float(sv))))
                        if si in rating_counts:
                            rating_counts[si] += int(cnt)
                    listener_row = conn.execute(
                        "SELECT FavoritePodcasts FROM listeners WHERE ListenerID = ?", (uid,)
                    ).fetchone()
                    fav_tokens = [
                        v.strip()
                        for v in str(get_row_field(listener_row, "FavoritePodcasts", "") or "").split(",")
                        if v.strip()
                    ]
                    dl_row = conn.execute(
                        "SELECT 1 FROM user_downloads WHERE ListenerID = ? AND PodcastID = ?",
                        (uid, pid),
                    ).fetchone()
                    card = serialize_podcast_card(rec, averages)
                    card.update({
                        "region": str(rec[4]).strip() if rec[4] else "UK-wide",
                        "download_count": int(rec[5]) if rec[5] is not None else 0,
                        "award_winner": str(rec[6] or "").strip().lower() in ("yes", "1", "true"),
                        "release_frequency": str(rec[7]).strip() if rec[7] else "Not listed",
                        "times_listened": int(h_rec[0] or 0) if h_rec else 0,
                        "user_rating": int(h_rec[1]) if (h_rec and h_rec[1] is not None) else 0,
                        "rating_counts": rating_counts,
                        "total_ratings": sum(rating_counts.values()),
                        "is_favourite": str(pid) in fav_tokens,
                        "is_downloaded": dl_row is not None,
                    })
                    self._send_json({"podcast": card})
                    return

                if path == "/api/recommendations":
                    listener_row = conn.execute(
                        "SELECT * FROM listeners WHERE ListenerID = ?", (uid,)
                    ).fetchone()
                    genres_val = str(get_row_field(listener_row, "FavoriteGenres", "") or "").strip()
                    length_val = str(get_row_field(listener_row, "LengthPreference", "") or "").strip()
                    if not genres_val or not length_val:
                        fallback = query_podcasts(conn, "", item_limit=12, shuffle=True)
                        self._send_json({
                            "configured": False,
                            "genres": [],
                            "length_preference": "",
                            "length_range": None,
                            "items": [],
                            "fallback": fallback,
                        })
                        return
                    recs = get_custom_recommendations(conn, listener_row, 40, shuffle=True)
                    self._send_json({
                        "configured": True,
                        "genres": [g.strip() for g in genres_val.split(",") if g.strip()],
                        "length_preference": length_val,
                        "length_range": DURATION_RANGES.get(length_val),
                        "items": recs,
                        "fallback": [],
                    })
                    return

                if path == "/api/favourites":
                    listener_row = conn.execute(
                        "SELECT FavoritePodcasts FROM listeners WHERE ListenerID = ?", (uid,)
                    ).fetchone()
                    id_list = [
                        x.strip()
                        for x in str(get_row_field(listener_row, "FavoritePodcasts", "") or "").split(",")
                        if x.strip()
                    ]
                    averages = get_podcast_averages(conn)
                    if not id_list:
                        self._send_json({"items": []})
                        return
                    ph = ",".join("?" for _ in id_list)
                    rows = conn.execute(
                        f"SELECT PodcastID, Title, Category, AverageLengthMins FROM podcasts "
                        f"WHERE PodcastID IN ({ph}) ORDER BY Title COLLATE NOCASE",
                        id_list,
                    ).fetchall()
                    self._send_json({"items": [serialize_podcast_card(r, averages) for r in rows]})
                    return

                if path == "/api/downloads":
                    averages = get_podcast_averages(conn)
                    rows = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins "
                        "FROM user_downloads d JOIN podcasts p ON p.PodcastID = d.PodcastID "
                        "WHERE d.ListenerID = ? "
                        "ORDER BY d.DownloadedAt DESC, p.Title COLLATE NOCASE",
                        (uid,),
                    ).fetchall()
                    self._send_json({"items": [serialize_podcast_card(r, averages) for r in rows]})
                    return

                if path == "/api/history":
                    averages = get_podcast_averages(conn)
                    rows = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins, "
                        "h.TimesListened, h.RatingGiven "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ? ORDER BY COALESCE(h.TimesListened, 0) DESC, "
                        "p.Title COLLATE NOCASE",
                        (uid,),
                    ).fetchall()
                    ordered = order_listening_history(conn, uid, rows, 0, 4)
                    self._send_json({
                        "items": [
                            serialize_podcast_card(r, averages, user_rating=r[5], times_listened=r[4])
                            for r in ordered
                        ]
                    })
                    return

                if path == "/api/ratings":
                    averages = get_podcast_averages(conn)
                    rows = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins, "
                        "h.RatingGiven, h.TimesListened "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ? AND h.RatingGiven IS NOT NULL "
                        "ORDER BY p.Title COLLATE NOCASE",
                        (uid,),
                    ).fetchall()
                    self._send_json({
                        "items": [
                            serialize_podcast_card(r, averages, user_rating=r[4], times_listened=r[5])
                            for r in rows
                        ]
                    })
                    return

                if path == "/api/report":
                    averages = get_podcast_averages(conn)
                    h_sum = conn.execute(
                        "SELECT COUNT(*), COALESCE(SUM(COALESCE(h.TimesListened, 0)), 0) "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ?",
                        (uid,),
                    ).fetchone()
                    top_prog = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins, "
                        "h.TimesListened, h.RatingGiven "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ? ORDER BY COALESCE(h.TimesListened, 0) DESC, "
                        "p.Title COLLATE NOCASE LIMIT 1",
                        (uid,),
                    ).fetchone()
                    r_sum = conn.execute(
                        "SELECT COUNT(h.RatingGiven), AVG(h.RatingGiven) "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ?",
                        (uid,),
                    ).fetchone()
                    r_rows = conn.execute(
                        "SELECT p.PodcastID, p.Title, p.Category, p.AverageLengthMins, "
                        "h.RatingGiven, h.TimesListened "
                        "FROM listening_history h JOIN podcasts p ON p.PodcastID = h.PodcastID "
                        "WHERE h.ListenerID = ? AND h.RatingGiven IS NOT NULL "
                        "ORDER BY p.Title COLLATE NOCASE LIMIT 8",
                        (uid,),
                    ).fetchall()
                    self._send_json({
                        "total_plays": int(h_sum[1] or 0),
                        "unique_programmes": int(h_sum[0] or 0),
                        "ratings_count": int(r_sum[0] or 0),
                        "average_rating": round(float(r_sum[1]), 1) if r_sum[1] is not None else None,
                        "most_played": (
                            serialize_podcast_card(top_prog, averages, user_rating=top_prog[5], times_listened=top_prog[4])
                            if top_prog else None
                        ),
                        "rated_programmes": [
                            serialize_podcast_card(r, averages, user_rating=r[4], times_listened=r[5])
                            for r in r_rows
                        ],
                    })
                    return

            self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")
        except sqlite3.Error as err:
            self._send_json({"error": f"Database error: {err}"}, status=500)

    def _handle_api_post(self, path: str):
        body = self._read_json()
        client_ip = self.client_address[0] if self.client_address else "local"

        try:
            # --- Public Auth Endpoints ---
            if path == "/api/auth/login":
                now = time.monotonic()
                with _RATE_LIMIT_LOCK:
                    rl = _LOGIN_RATE_LIMIT.setdefault(
                        client_ip, {"failures": 0, "lockout_count": 0, "locked_until": 0.0}
                    )
                    if now < rl["locked_until"]:
                        secs = max(1, int(rl["locked_until"] - now + 0.999))
                        self._send_json(
                            {"error": f"Too many failed attempts. Try again in {secs}s.", "retry_after": secs},
                            status=429,
                        )
                        return

                raw_id = str(body.get("listener_id", "")).strip()
                pw_in = str(body.get("password", ""))
                if not raw_id:
                    self._send_json({"error": "Enter your listener ID to continue."}, status=400)
                    return
                if not pw_in:
                    self._send_json({"error": "Enter your password to continue."}, status=400)
                    return

                generic_err = "Invalid listener ID or password. Try again or reset your password."
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            found = conn.execute(
                                "SELECT ListenerID, CompleteSurvey, Password FROM listeners WHERE ListenerID = ?",
                                (format_user_id(raw_id),),
                            ).fetchone()
                            if not found:
                                check_password_hash(pw_in, "scrypt$" + "00" * 16 + "$" + "00" * 32)
                                auth_ok = False
                            else:
                                auth_ok = verify_and_upgrade_password(conn, found["ListenerID"], pw_in, found["Password"])

                            if not auth_ok:
                                with _RATE_LIMIT_LOCK:
                                    rl = _LOGIN_RATE_LIMIT[client_ip]
                                    rl["failures"] += 1
                                    rem = 5 - rl["failures"]
                                    if rem <= 0:
                                        rl["failures"] = 0
                                        rl["lockout_count"] += 1
                                        cooldown = min(60, 15 * (2 ** (rl["lockout_count"] - 1)))
                                        rl["locked_until"] = time.monotonic() + cooldown
                                        self._send_json(
                                            {"error": f"Too many failed attempts. Try again in {cooldown}s.", "retry_after": cooldown},
                                            status=429,
                                        )
                                        return
                                    msg = (
                                        f"{generic_err} ({rem} {'attempt' if rem == 1 else 'attempts'} left before cooldown)"
                                        if rem <= 3 else generic_err
                                    )
                                self._send_json({"error": msg}, status=401)
                                return

                            with _RATE_LIMIT_LOCK:
                                _LOGIN_RATE_LIMIT[client_ip] = {"failures": 0, "lockout_count": 0, "locked_until": 0.0}

                            uid = found["ListenerID"]
                            token = secrets.token_urlsafe(32)
                            with _SESSIONS_LOCK:
                                _SESSIONS[token] = {"listener_id": uid, "dismissed_last_listened": None}
                            user_payload = build_user_session_payload(conn, uid)
                            genres = get_genres_catalog(conn)
                    finally:
                        conn.close()

                self._send_json(
                    {"ok": True, "token": token, "user": user_payload, "genres": genres, "all_genres": GENRE_LIST},
                    set_cookie=token,
                )
                return

            if path == "/api/auth/logout":
                tok, _sess = self._get_session()
                if tok:
                    with _SESSIONS_LOCK:
                        _SESSIONS.pop(tok, None)
                self._send_json({"ok": True}, clear_cookie=True)
                return

            if path == "/api/auth/register":
                age_group = str(body.get("age_group", "19-25")).strip()
                pw = str(body.get("password", ""))
                cfm = str(body.get("confirm_password", pw))
                ok_pw, pw_msg = validate_password_strength(pw)
                if not ok_pw:
                    self._send_json({"error": pw_msg}, status=400)
                    return
                if pw != cfm:
                    self._send_json({"error": "Passwords must match."}, status=400)
                    return
                chosen_age = age_group if age_group in VALID_AGES else "19-25"
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            row = conn.execute("SELECT MAX(ListenerID) FROM listeners").fetchone()
                            next_id = int(row[0] if (row and row[0] is not None) else 1000) + 1
                            hashed_pw = hash_password(pw)
                            conn.execute(
                                "INSERT INTO listeners "
                                "(ListenerID, AgeGroup, PreferredCategory, ListeningHoursPerWeek, CompleteSurvey, "
                                "LengthPreference, FavoritePodcasts, FavoriteGenres, Name, Avatar, Password) "
                                "VALUES (?, ?, '', 0, 0, 'Medium', '', '', NULL, 'default', ?)",
                                (next_id, chosen_age, hashed_pw),
                            )
                    finally:
                        conn.close()
                self._send_json({"ok": True, "listener_id": next_id})
                return

            if path == "/api/auth/reset-password":
                raw_id = str(body.get("listener_id", "")).strip()
                new_pw = str(body.get("new_password", ""))
                cfm_pw = str(body.get("confirm_password", new_pw))
                if not raw_id:
                    self._send_json({"error": "Enter your listener ID first."}, status=400)
                    return
                ok_pw, pw_msg = validate_password_strength(new_pw)
                if not ok_pw:
                    self._send_json({"error": pw_msg}, status=400)
                    return
                if new_pw != cfm_pw:
                    self._send_json({"error": "Passwords must match."}, status=400)
                    return
                formatted_id = format_user_id(raw_id)
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            exists = conn.execute(
                                "SELECT ListenerID, Password FROM listeners WHERE ListenerID = ?",
                                (formatted_id,),
                            ).fetchone()
                            if not exists:
                                self._send_json({"error": "We couldn't find that listener ID."}, status=404)
                                return
                            old_pw = exists[1] if exists[1] is not None else ""
                            if check_password_hash(new_pw, old_pw):
                                self._send_json(
                                    {"error": "New password cannot be the same as your current password."},
                                    status=400,
                                )
                                return
                            conn.execute(
                                "UPDATE listeners SET Password = ? WHERE ListenerID = ?",
                                (hash_password(new_pw), exists[0]),
                            )
                    finally:
                        conn.close()
                self._send_json({"ok": True, "listener_id": exists[0]})
                return

            # --- Authenticated Endpoints ---
            sess = self._require_user()
            if sess is None:
                return
            uid = sess["listener_id"]

            if path == "/api/mini-bar/dismiss":
                pid = body.get("podcast_id")
                sess["dismissed_last_listened"] = pid
                self._send_json({"ok": True})
                return

            m_act = re.match(r"^/api/podcasts/(\d+)/(listen|favourite|download|rate)$", path)
            if m_act:
                pid = int(m_act.group(1))
                action = m_act.group(2)

                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            pod_exists = conn.execute(
                                "SELECT PodcastID, Title, Category FROM podcasts WHERE PodcastID = ?", (pid,)
                            ).fetchone()
                            if not pod_exists:
                                self._send_json({"error": "Programme unavailable."}, status=404)
                                return

                            if action == "listen":
                                existing = conn.execute(
                                    "SELECT TimesListened FROM listening_history "
                                    "WHERE ListenerID = ? AND PodcastID = ?",
                                    (uid, pid),
                                ).fetchone()
                                is_first = (existing is None) or (not (existing[0] or 0))
                                if existing:
                                    new_count = int(existing[0] or 0) + 1
                                    conn.execute(
                                        "UPDATE listening_history SET TimesListened = COALESCE(TimesListened, 0) + 1 "
                                        "WHERE ListenerID = ? AND PodcastID = ?",
                                        (uid, pid),
                                    )
                                else:
                                    new_count = 1
                                    conn.execute(
                                        "INSERT INTO listening_history (PodcastID, ListenerID, TimesListened) "
                                        "VALUES (?, ?, 1)",
                                        (pid, uid),
                                    )
                                record_last_listened(conn, uid, pid)
                                sess["dismissed_last_listened"] = None
                                last_bar = serialize_last_listened(conn, uid)
                                self._send_json({
                                    "ok": True,
                                    "times_listened": new_count,
                                    "first_time": is_first,
                                    "last_listened": last_bar,
                                })
                                return

                            if action == "favourite":
                                rec = conn.execute(
                                    "SELECT FavoritePodcasts FROM listeners WHERE ListenerID = ?", (uid,)
                                ).fetchone()
                                tokens = [
                                    x.strip() for x in str((rec[0] if rec else "") or "").split(",") if x.strip()
                                ]
                                target_s = str(pid)
                                was_added = target_s not in tokens
                                if was_added:
                                    tokens.append(target_s)
                                else:
                                    tokens.remove(target_s)
                                conn.execute(
                                    "UPDATE listeners SET FavoritePodcasts = ? WHERE ListenerID = ?",
                                    (",".join(tokens), uid),
                                )
                                self._send_json({
                                    "ok": True,
                                    "is_favourite": was_added,
                                    "favorite_podcasts": tokens,
                                })
                                return

                            if action == "download":
                                ex_dl = conn.execute(
                                    "SELECT 1 FROM user_downloads WHERE ListenerID = ? AND PodcastID = ?",
                                    (uid, pid),
                                ).fetchone()
                                was_added = ex_dl is None
                                if was_added:
                                    conn.execute(
                                        "INSERT INTO user_downloads (ListenerID, PodcastID, DownloadedAt) "
                                        "VALUES (?, ?, ?)",
                                        (uid, pid, time.time()),
                                    )
                                    conn.execute(
                                        "UPDATE podcasts SET DownloadCount = COALESCE(DownloadCount, 0) + 1 "
                                        "WHERE PodcastID = ?",
                                        (pid,),
                                    )
                                else:
                                    conn.execute(
                                        "DELETE FROM user_downloads WHERE ListenerID = ? AND PodcastID = ?",
                                        (uid, pid),
                                    )
                                    conn.execute(
                                        "UPDATE podcasts SET DownloadCount = MAX(0, COALESCE(DownloadCount, 0) - 1) "
                                        "WHERE PodcastID = ?",
                                        (pid,),
                                    )
                                new_dl_cnt = conn.execute(
                                    "SELECT COALESCE(DownloadCount, 0) FROM podcasts WHERE PodcastID = ?", (pid,)
                                ).fetchone()[0]
                                self._send_json({
                                    "ok": True,
                                    "is_downloaded": was_added,
                                    "download_count": int(new_dl_cnt),
                                })
                                return

                            if action == "rate":
                                score = int(body.get("rating", 0) or 0)
                                if score < 1 or score > 5:
                                    self._send_json({"error": "Rating must be between 1 and 5."}, status=400)
                                    return
                                prior = conn.execute(
                                    "SELECT TimesListened, RatingGiven FROM listening_history "
                                    "WHERE ListenerID = ? AND PodcastID = ?",
                                    (uid, pid),
                                ).fetchone()
                                if not prior or (not prior[0] and prior[1] is None):
                                    self._send_json(
                                        {"error": "You can't rate this programme until you've listened to it."},
                                        status=400,
                                    )
                                    return
                                conn.execute(
                                    "UPDATE listening_history SET RatingGiven = ? "
                                    "WHERE ListenerID = ? AND PodcastID = ?",
                                    (score, uid, pid),
                                )
                                r_rows = conn.execute(
                                    "SELECT RatingGiven, COUNT(*) FROM listening_history "
                                    "WHERE PodcastID = ? AND RatingGiven BETWEEN 1 AND 5 GROUP BY RatingGiven",
                                    (pid,),
                                ).fetchall()
                                rating_counts = {str(s): 0 for s in (5, 4, 3, 2, 1)}
                                for sv, cnt in r_rows:
                                    si = str(int(round(float(sv))))
                                    if si in rating_counts:
                                        rating_counts[si] += int(cnt)
                                averages = get_podcast_averages(conn)
                                avg = averages.get(pid)
                                self._send_json({
                                    "ok": True,
                                    "user_rating": score,
                                    "rating_counts": rating_counts,
                                    "total_ratings": sum(rating_counts.values()),
                                    "average_rating": round(float(avg), 1) if avg is not None else None,
                                    "average_text": f"★ {avg:.1f} / 5 average" if avg is not None else "Not yet rated",
                                })
                                return
                    finally:
                        conn.close()

            if path == "/api/profile/name":
                cleaned = " ".join(str(body.get("name", "") or "").split()).strip()[:40]
                stored = cleaned if cleaned else None
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            conn.execute("UPDATE listeners SET Name = ? WHERE ListenerID = ?", (stored, uid))
                    finally:
                        conn.close()
                self._send_json({"ok": True, "name": cleaned})
                return

            if path == "/api/profile/avatar":
                av = str(body.get("avatar", "default") or "default").strip()
                stored = av if av in VALID_AVATARS else "default"
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            conn.execute("UPDATE listeners SET Avatar = ? WHERE ListenerID = ?", (stored, uid))
                    finally:
                        conn.close()
                self._send_json({"ok": True, "avatar": stored})
                return

            if path == "/api/profile/password":
                cur_pw = str(body.get("current_password", ""))
                new_pw = str(body.get("new_password", ""))
                cfm_pw = str(body.get("confirm_password", new_pw))
                if not cur_pw:
                    self._send_json({"error": "Enter your current password."}, status=400)
                    return
                ok_pw, pw_msg = validate_password_strength(new_pw)
                if not ok_pw:
                    self._send_json({"error": pw_msg}, status=400)
                    return
                if new_pw != cfm_pw:
                    self._send_json({"error": "Passwords must match."}, status=400)
                    return
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            row = conn.execute(
                                "SELECT Password FROM listeners WHERE ListenerID = ?", (uid,)
                            ).fetchone()
                            if not row or not verify_and_upgrade_password(conn, uid, cur_pw, row[0]):
                                self._send_json({"error": "Current password is incorrect."}, status=400)
                                return
                            if new_pw == cur_pw:
                                self._send_json(
                                    {"error": "New password cannot be the same as your current password."},
                                    status=400,
                                )
                                return
                            conn.execute(
                                "UPDATE listeners SET Password = ? WHERE ListenerID = ?",
                                (hash_password(new_pw), uid),
                            )
                    finally:
                        conn.close()
                self._send_json({"ok": True})
                return

            if path == "/api/profile/preferences":
                raw_genres = body.get("genres") or []
                genres = []
                for g in raw_genres:
                    gs = str(g).strip()
                    if gs and gs in GENRE_LIST and gs not in genres:
                        genres.append(gs)
                genres = genres[:5]
                if not genres:
                    self._send_json({"error": "Select at least one favourite genre to continue."}, status=400)
                    return
                length_pref = str(body.get("length_preference", "Medium")).strip()
                if length_pref not in DURATION_RANGES:
                    length_pref = "Medium"
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            conn.execute(
                                "UPDATE listeners SET CompleteSurvey = 1, FavoriteGenres = ?, LengthPreference = ? "
                                "WHERE ListenerID = ?",
                                (",".join(genres), length_pref, uid),
                            )
                            user_payload = build_user_session_payload(
                                conn, uid, dismissed_pid=sess.get("dismissed_last_listened")
                            )
                    finally:
                        conn.close()
                self._send_json({"ok": True, "user": user_payload})
                return

            if path == "/api/profile/accessibility":
                with _DB_LOCK:
                    conn = get_db()
                    try:
                        with conn:
                            cur = load_accessibility(conn, uid)
                            if body.get("reset"):
                                cur = {
                                    "text_scale": 1.0,
                                    "theme": "dark",
                                    "language": "en",
                                    "reduced_motion": False,
                                    "screen_reader": False,
                                }
                            else:
                                if "text_scale" in body:
                                    cur["text_scale"] = round(max(0.80, min(1.40, float(body["text_scale"]))), 2)
                                if "theme" in body and body["theme"] in VALID_THEMES:
                                    cur["theme"] = body["theme"]
                                if "language" in body:
                                    cur["language"] = "cy" if str(body["language"]).lower() == "cy" else "en"
                                if "reduced_motion" in body:
                                    cur["reduced_motion"] = bool(body["reduced_motion"])
                                if "screen_reader" in body:
                                    cur["screen_reader"] = bool(body["screen_reader"])
                            conn.execute(
                                "INSERT INTO user_accessibility "
                                "(ListenerID, TextScale, Theme, Language, ReducedMotion, ScreenReader) "
                                "VALUES (?, ?, ?, ?, ?, ?) "
                                "ON CONFLICT(ListenerID) DO UPDATE SET "
                                "TextScale = excluded.TextScale, Theme = excluded.Theme, "
                                "Language = excluded.Language, ReducedMotion = excluded.ReducedMotion, "
                                "ScreenReader = excluded.ScreenReader",
                                (
                                    uid,
                                    cur["text_scale"],
                                    cur["theme"],
                                    cur["language"],
                                    1 if cur["reduced_motion"] else 0,
                                    1 if cur["screen_reader"] else 0,
                                ),
                            )
                    finally:
                        conn.close()
                self._send_json({"ok": True, "accessibility": cur})
                return

            self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")
        except sqlite3.Error as err:
            self._send_json({"error": f"Database error: {err}"}, status=500)

    def _handle_api_delete(self, path: str):
        sess = self._require_user()
        if sess is None:
            return
        uid = sess["listener_id"]
        try:
            with _DB_LOCK:
                conn = get_db()
                try:
                    with conn:
                        if path == "/api/history":
                            conn.execute("DELETE FROM listening_history WHERE ListenerID = ?", (uid,))
                            self._send_json({
                                "ok": True,
                                "last_listened": serialize_last_listened(
                                    conn, uid, dismissed_pid=sess.get("dismissed_last_listened")
                                ),
                            })
                            return

                        m_hist = re.match(r"^/api/history/(\d+)$", path)
                        if m_hist:
                            pid = int(m_hist.group(1))
                            conn.execute(
                                "DELETE FROM listening_history WHERE ListenerID = ? AND PodcastID = ?",
                                (uid, pid),
                            )
                            self._send_json({
                                "ok": True,
                                "last_listened": serialize_last_listened(
                                    conn, uid, dismissed_pid=sess.get("dismissed_last_listened")
                                ),
                            })
                            return

                        m_rate = re.match(r"^/api/podcasts/(\d+)/rate$", path)
                        if m_rate:
                            pid = int(m_rate.group(1))
                            conn.execute(
                                "UPDATE listening_history SET RatingGiven = NULL "
                                "WHERE ListenerID = ? AND PodcastID = ?",
                                (uid, pid),
                            )
                            self._send_json({"ok": True})
                            return

                        if path == "/api/profile/preferences":
                            conn.execute(
                                "UPDATE listeners SET CompleteSurvey = 0, FavoriteGenres = '', LengthPreference = NULL "
                                "WHERE ListenerID = ?",
                                (uid,),
                            )
                            self._send_json({
                                "ok": True,
                                "user": build_user_session_payload(
                                    conn, uid, dismissed_pid=sess.get("dismissed_last_listened")
                                ),
                            })
                            return
                finally:
                    conn.close()
            self.send_error(HTTPStatus.NOT_FOUND, "Unknown API endpoint")
        except sqlite3.Error as err:
            self._send_json({"error": f"Database error: {err}"}, status=500)


def run_server(host: str = "127.0.0.1", port: int = 8000, open_browser: bool = False):
    ensure_schema()
    httpd = ThreadingHTTPServer((host, port), BBCSoundsRequestHandler)
    url = f"http://{host}:{port}"
    print(f"BBC Sounds web app running at {url}")
    print(f"Using shared SQLite database: {DATABASE_PATH}")
    if open_browser:
        threading.Timer(0.35, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down BBC Sounds web server...")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run the BBC Sounds Podcast Recommendation System web server.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port number (default: 8000)")
    parser.add_argument("--open", action="store_true", help="Automatically open the website in your default browser")
    args = parser.parse_args()
    run_server(host=args.host, port=args.port, open_browser=args.open)
