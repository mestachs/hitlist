
Single page app to play around youtube and your musical culture: listen to a 20s snippet, guess the release year.

Let's [play](https://mestachs.github.io/hitlist) !

## Run locally

Needs [bun](https://bun.sh).

```sh
bun install
bun run dev      # http://localhost:5173/hitlist/
bun run lint
bun run build && bun run deploy   # publish to GitHub Pages
```

Playlists live in `public/playlist-*.json` (`videoId`, `title`, `artist`, `album`, `releaseYear`).
To make one, write `playlists/<name>.tsv` (`year<TAB>artist<TAB>title`, first line `# name: ...`) and run:

```sh
uv run scripts/build_playlist.py playlists/<name>.tsv public/playlist-<name>.json
```

It searches YouTube for each song and keeps the first video that can be embedded. Songs already in the JSON keep their videoId. Then add the playlist to `PLAYLISTS` in `src/App.jsx`.

TODO
 - allow user to contribute playlist (external gist)
