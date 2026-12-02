# /// script
# requires-python = ">=3.11"
# dependencies = ["httpx"]
# ///
"""Turn a song list into a playlist JSON for the game.

Input: a TSV file with `year<TAB>artist<TAB>title` per line (`#` lines are comments),
the first line `# name: <playlist name>` gives the playlist name.

For each song, searches YouTube, keeps the first result that can be embedded
(checked with oEmbed) and whose title looks like the song. Songs already in the output
JSON keep their videoId, so re-running only looks up new lines.

    uv run scripts/build_playlist.py playlists/hits.tsv public/playlist-hits.json
"""

import json
import re
import sys
import time
import unicodedata
from pathlib import Path

import httpx

UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) hitlist-playlist-builder", "Accept-Language": "en"}


def norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9 ]+", " ", text)


def looks_like(song_title: str, video_title: str) -> bool:
    words = [w for w in norm(song_title).split() if len(w) > 2] or norm(song_title).split()
    return any(w in norm(video_title) for w in words)


GOOD = re.compile(r"official|officiel|clip|vevo|topic", re.I)
BAD = re.compile(r"\blive\b|lyric|paroles|cover|karaoke|reaction|remix|tonight show|performance|instrumental", re.I)


def quality(meta: dict) -> int:
    """Prefer the artist's official clip over live versions, lyric videos, covers..."""
    text = f"{meta['title']} {meta['author_name']}"
    return 10 * bool(GOOD.search(text)) - 20 * bool(BAD.search(meta["title"]))


def search(client: httpx.Client, query: str) -> list[str]:
    r = client.get("https://www.youtube.com/results", params={"search_query": query})
    r.raise_for_status()
    if "google.com/sorry" in str(r.url) or "ytInitialData" not in r.text:
        sys.exit(f"YouTube search blocked or changed (got {r.url}); re-run later.")
    ids = re.findall(r'"videoRenderer":\{"videoId":"([\w-]{11})"', r.text)
    return list(dict.fromkeys(ids))[:5]


def oembed(client: httpx.Client, video_id: str) -> dict | None:
    r = client.get(
        "https://www.youtube.com/oembed",
        params={"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"},
    )
    return r.json() if r.status_code == 200 else None  # 401: embedding disabled


def playable(client: httpx.Client, video_id: str) -> bool:
    """oEmbed says 200 for age-restricted videos too: they then need a login and never play in the game."""
    page = client.get("https://www.youtube.com/watch", params={"v": video_id}).text
    status = re.search(r'"playabilityStatus":\{"status":"(\w+)"', page)
    embed = re.search(r'"playableInEmbed":(\w+)', page)
    # no status found (consent page, layout change): don't reject
    return (not status or status.group(1) == "OK") and (not embed or embed.group(1) == "true")


def read_tsv(path: Path) -> tuple[str, list[tuple[str, str, str]]]:
    name, songs = path.stem, []
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("# name:"):
            name = line.split(":", 1)[1].strip()
        elif line.strip() and not line.startswith("#"):
            year, artist, title = (part.strip() for part in line.split("\t"))
            songs.append((year, artist, title))
    return name, songs


def main(tsv: str, out: str) -> None:
    name, songs = read_tsv(Path(tsv))
    out_path = Path(out)
    # reuse videoIds from every playlist next to the output (this one last, so it wins)
    known = {}
    for other in sorted(out_path.parent.glob("playlist-*.json"), key=lambda p: p == out_path):
        for s in json.loads(other.read_text(encoding="utf-8"))["songs"]:
            if s.get("videoId"):
                known[(norm(s["artist"]), norm(s["title"]))] = s["videoId"]

    result, missing = [], []
    with httpx.Client(headers=UA, timeout=20, follow_redirects=True) as client:
        for year, artist, title in songs:
            video_id = known.get((norm(artist), norm(title)))
            if not video_id:
                best = None
                for rank, candidate in enumerate(search(client, f"{artist} {title} official")):
                    meta = oembed(client, candidate)
                    if meta and looks_like(title, meta["title"]) and playable(client, candidate):
                        score = quality(meta) - rank
                        if best is None or score > best[0]:
                            best = (score, candidate, meta["title"])
                if best:
                    video_id = best[1]
                    print(f"  {year} {artist} - {title}  ->  {video_id}  ({best[2]})")
                time.sleep(0.3)
            if video_id:
                result.append(
                    {
                        "videoId": video_id,
                        "title": title,
                        "artist": artist,
                        "album": None,
                        "releaseYear": year,
                        "genre": None,
                        "description": None,
                    }
                )
            else:
                missing.append(f"{year} {artist} - {title}")

    out_path.write_text(json.dumps({"name": name, "songs": result}, indent=4, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{out}: {len(result)} songs, {len(missing)} not found")
    for m in missing:
        print("  missing:", m)


if __name__ == "__main__":
    main(*sys.argv[1:])
