import { useEffect, useRef, useState } from "react";
import "./App.css";
import SnippetPlayer from "./SnippetPlayer";
import Question from "./Question";
import { evaluate, QUESTIONS, randomQuestion, shuffle } from "./questions";
import { detectLang, LANGS, translator } from "./i18n";

const PLAYLISTS = [
  { id: "en", file: "playlist-en.json", flag: "🇬🇧" },
  { id: "fr", file: "playlist-fr.json", flag: "🇫🇷" },
  { id: "hits", file: "playlist-hits.json", flag: "🌍" },
  { id: "french-classics", file: "playlist-french-classics.json", flag: "🥖" },
  { id: "dance", file: "playlist-dance.json", flag: "🪩" },
  { id: "ados-fr", file: "playlist-ados-fr.json", flag: "🎧" },
  { id: "rap", file: "playlist-rap.json", flag: "🎤" },
  { id: "belgian", file: "playlist-belgian.json", flag: "🇧🇪" },
];
const ROUNDS = 10;

// The audio lives in YouTube's cross-origin iframe, so it can't be analysed:
// the bars dance while the song plays and freeze when it is paused.
const EQ_BARS = Array.from({ length: 28 }, (_, i) => ({
  duration: 0.45 + ((i * 37) % 11) / 20,
  delay: -((i * 53) % 17) / 10,
  peak: 0.45 + ((i * 29) % 13) / 24,
}));
function Equalizer({ on }) {
  return (
    <div className={`eq ${on ? "on" : ""}`} aria-hidden="true">
      {EQ_BARS.map((b, i) => (
        <span
          key={i}
          style={{ "--d": `${b.duration}s`, "--delay": `${b.delay}s`, "--peak": b.peak }}
        />
      ))}
    </div>
  );
}
const SNIPPET_START = 60;
const SNIPPET_SECONDS = 20;
const MIX = "mix";
const norm = (text) => text.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");
// shared listen-mode link: #mode=listen&p=<playlist>&v=<videoId>[&all=1][&shuffle=0]
function parseShareLink() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const p = params.get("p");
  if (params.get("mode") !== "listen" || !(p === MIX || PLAYLISTS.some((pl) => pl.id === p))) return null;
  return { p, v: params.get("v"), all: params.get("all") === "1", shuffled: params.get("shuffle") !== "0" };
}

const RING =2 * Math.PI * 46;

const ICONS = {
  prev: "M6 5h2v14H6zM20 5v14L9 12z",
  next: "M16 5h2v14h-2zM4 5v14l11-7z",
  play: "M7 4v16l13-8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  share:
    "M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11A2.99 2.99 0 0 0 21 5a3 3 0 1 0-5.91.7L8.04 9.81A3 3 0 1 0 6 15c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65A2.92 2.92 0 1 0 18 16.08z",
  shuffle:
    "M10.59 9.17 5.41 4 4 5.41l5.17 5.17zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04z",
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden>
    <path d={ICONS[name]} />
  </svg>
);

function formatAnswer(type, answer, t) {
  if (QUESTIONS[type].input === "choice") return t(answer);
  if (QUESTIONS[type].input === "decade") return `${answer}s`;
  return answer;
}

export default function App() {
  const [lang, setLang] = useState(detectLang);
  const t = translator(lang);
  const [playlists, setPlaylists] = useState({});
  const [shared, setShared] = useState(parseShareLink);
  const [playlistId, setPlaylistId] = useState(() => shared?.p ?? lang);
  const [playerReady, setPlayerReady] = useState(false);

  const [phase, setPhase] = useState("menu"); // menu | listening | revealed | over
  const [queue, setQueue] = useState([]);
  const [round, setRound] = useState(null); // { song, type }
  const [history, setHistory] = useState([]);
  const [totalRounds, setTotalRounds] = useState(ROUNDS);
  const [progress, setProgress] = useState(0);
  const [snippetOver, setSnippetOver] = useState(false);
  const [notice, setNotice] = useState("");
  const [playing, setPlaying] = useState(false);
  const [radio, setRadio] = useState({ base: [], songs: [], index: 0, shuffled: true, all: false });
  const player = useRef(null);

  useEffect(() => {
    for (const p of PLAYLISTS) {
      fetch(`${import.meta.env.BASE_URL}${p.file}`)
        .then((r) => r.json())
        .then((data) => setPlaylists((all) => ({ ...all, [p.id]: data })));
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // songs of a playlist; the random mix pools every loaded playlist without duplicates
  function songsOf(id) {
    if (id !== MIX) return playlists[id]?.songs ?? [];
    const seen = new Set();
    const songs = [];
    for (const p of Object.values(playlists)) {
      for (const s of p.songs) {
        const keys = [s.videoId, norm(`${s.artist}|${s.title}`)];
        if (keys.some((k) => seen.has(k))) continue;
        keys.forEach((k) => seen.add(k));
        songs.push(s);
      }
    }
    return songs;
  }
  const mixCount = songsOf(MIX).length;
  const sharedSong = shared?.v ? songsOf(MIX).find((s) => s.videoId === shared.v) : undefined;
  const canStart = playerReady && songsOf(playlistId).length > 0;

  const score = history.reduce((sum, h) => sum + h.points, 0);
  const maxScore = history.reduce((sum, h) => sum + QUESTIONS[h.type].points, 0);
  let streak = 0;
  for (let i = history.length - 1; i >= 0 && history[i].correct; i--) streak++;

  // prepares the next round; the snippet starts only once the player clicks "Play" (playSnippet)
  function startRound(songs) {
    const [song, ...rest] = songs;
    setQueue(rest);
    setRound({ song, type: randomQuestion() });
    setProgress(0);
    setSnippetOver(false);
    setPhase("ready");
  }

  function playSnippet(song = round.song) {
    setPhase("listening");
    player.current.play(song.videoId, SNIPPET_START, SNIPPET_SECONDS);
  }

  function startGame() {
    setShared(null);
    const songs = shuffle(songsOf(playlistId).filter((s) => s.videoId && s.releaseYear));
    setTotalRounds(Math.min(ROUNDS, songs.length));
    setHistory([]);
    startRound(songs);
  }

  function answer(value) {
    const result = evaluate(round.type, round.song, value);
    setHistory([...history, { ...round, answer: value, ...result }]);
    setPhase("revealed");
    player.current.release();
  }

  function next() {
    player.current.fadeOut();
    if (history.length >= totalRounds || queue.length === 0) {
      setPhase("over");
    } else {
      startRound(queue);
    }
  }

  // listen-only mode: full songs, one after the other, only artist + title shown
  // opts (from a shared link): playlist id, all playlists, shuffle, song to start with
  function startRadio(opts = {}) {
    const id = opts.id ?? playlistId;
    const all = opts.all ?? id === MIX;
    const shuffled = opts.shuffled ?? radio.shuffled;
    const base = songsOf(all ? MIX : id).filter((s) => s.videoId);
    const first = opts.videoId ? base.find((s) => s.videoId === opts.videoId) : undefined;
    const songs = arrange(base, shuffled, first);
    setPlaylistId(id);
    setShared(null);
    setRadio((r) => ({ ...r, base, all, shuffled }));
    radioGo(songs, first ? songs.indexOf(first) : 0);
  }

  function flash(message) {
    setNotice(message);
    setTimeout(() => setNotice(""), 2500);
  }

  async function shareTrack() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `${track.title} — ${track.artist}`, url });
      else {
        await navigator.clipboard.writeText(url);
        flash(t("linkCopied"));
      }
    } catch {
      // share sheet dismissed or clipboard refused: the link is still in the address bar
    }
  }

  // order of the list: playlist order or shuffled; the current song (if any, and in the list) stays first when shuffling
  function arrange(base, shuffled, current) {
    const keep = current && base.find((s) => s.videoId === current.videoId);
    if (!shuffled) return base;
    return keep ? [keep, ...shuffle(base.filter((s) => s !== keep))] : shuffle(base);
  }

  // re-arranges the list without interrupting the current song; starts the new list if the song is not in it
  function rearrange(base, shuffled, all) {
    const current = radio.songs[radio.index];
    const songs = arrange(base, shuffled, current);
    const index = songs.findIndex((s) => s.videoId === current?.videoId);
    setRadio((r) => ({ ...r, base, shuffled, all }));
    if (index >= 0) setRadio((r) => ({ ...r, songs, index }));
    else radioGo(songs, 0);
  }

  function toggleShuffle() {
    rearrange(radio.base, !radio.shuffled, radio.all);
  }

  function setRadioScope(all) {
    rearrange(songsOf(all ? MIX : playlistId).filter((s) => s.videoId), radio.shuffled, all);
  }

  function radioGo(songs, index) {
    const i = (index + songs.length) % songs.length;
    setRadio((r) => ({ ...r, songs, index: i }));
    setPhase("radio");
    player.current.play(songs[i].videoId, 0, Infinity);
  }

  // cover shown while not playing: replay an ended snippet, otherwise resume (e.g. autoplay was blocked)
  function coverClick() {
    if (phase === "listening" && snippetOver) {
      setSnippetOver(false);
      player.current.replay();
    } else {
      player.current.resume();
    }
  }

  // the player already had a click this round, so the replacement song can start right away
  function skipUnavailable() {
    if (phase === "radio") return radioGo(radio.songs, radio.index + 1);
    if (phase !== "listening") return;
    flash(t("unavailable"));
    if (!queue.length) return setPhase("over");
    const [song] = queue;
    startRound(queue);
    playSnippet(song);
  }

  const last = history.at(-1);
  const inGame = phase === "ready" || phase === "listening" || phase === "revealed";
  const onStage = inGame || phase === "radio";
  const track = phase === "radio" ? radio.songs[radio.index] : null;

  // keep the address bar on the current song in listen mode, so it can be bookmarked or shared
  useEffect(() => {
    const clean = window.location.pathname + window.location.search;
    if (phase !== "radio" || !track) {
      if (!shared && window.location.hash) window.history.replaceState(null, "", clean);
      return;
    }
    const params = new URLSearchParams({ mode: "listen", p: playlistId, v: track.videoId });
    if (radio.all && playlistId !== MIX) params.set("all", "1");
    if (!radio.shuffled) params.set("shuffle", "0");
    window.history.replaceState(null, "", `${clean}#${params}`);
  }, [phase, track, playlistId, radio.all, radio.shuffled, shared]);

  // keep the current song visible in the scrolling track list
  const tracklist = useRef(null);
  useEffect(() => {
    tracklist.current?.querySelector(".current")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [track]);
  const roundNumber = Math.min(history.length + (phase === "revealed" ? 0 : 1), totalRounds);
  const remaining = Math.ceil(SNIPPET_SECONDS * (1 - progress));
  // video hidden on the "Ready?" screen and whenever it is not playing (YouTube shows its own overlays then)
  const showCover = phase === "ready" || !playing;

  return (
    <div className={`app ${phase === "radio" ? "radio" : ""}`}>
      <header className="topbar">
        <button className="brand" onClick={() => { player.current?.pause(); setPhase("menu"); }}>
          <span className="brand-icon">♫</span> Hitlist
        </button>
        {inGame && (
          <div className="stats">
            <span>
              {t("round")} <b>{roundNumber}</b>/{totalRounds}
            </span>
            <span>
              {t("score")} <b>{score}</b>
            </span>
            {streak > 1 && <span className="streak">🔥 {streak}</span>}
          </div>
        )}
        <div className="lang">
          {LANGS.map((l) => (
            <button key={l} className={l === lang ? "active" : ""} onClick={() => setLang(l)}>
              {l.toUpperCase()}
            </button>
          ))}
        </div>
      </header>

      {notice && <div className="toast">{notice}</div>}

      {phase === "menu" && (
        <main className="menu">
          <h1>
            Hit<span>list</span>
          </h1>
          <p className="tagline">{t("tagline")}</p>
          {sharedSong && (
            <div className="card shared">
              <small>{t("sharedSong")}</small>
              <b>{sharedSong.title}</b> <span className="muted">{sharedSong.artist}</span>
              <button
                className="btn primary"
                disabled={!canStart}
                onClick={() => startRadio({ id: shared.p, all: shared.all, shuffled: shared.shuffled, videoId: shared.v })}
              >
                🎧 {t("listenNow")}
              </button>
            </div>
          )}
          <h3>{t("choosePlaylist")}</h3>
          <div className="playlists">
            {PLAYLISTS.map((p) => (
              <button
                key={p.id}
                className={`playlist ${p.id === playlistId ? "selected" : ""}`}
                onClick={() => setPlaylistId(p.id)}
                disabled={!playlists[p.id]}
              >
                <span className="flag">{p.flag}</span>
                <b>{playlists[p.id]?.name ?? "…"}</b>
                <small>{playlists[p.id] ? t("songs", { n: playlists[p.id].songs.length }) : t("loading")}</small>
              </button>
            ))}
            <button
              className={`playlist ${playlistId === MIX ? "selected" : ""}`}
              onClick={() => setPlaylistId(MIX)}
              disabled={!mixCount}
            >
              <span className="flag">🎲</span>
              <b>{t("randomMix")}</b>
              <small>{t("songs", { n: mixCount })}</small>
            </button>
          </div>
          <button className="btn primary big" onClick={startGame} disabled={!canStart}>
            ▶ {playerReady ? t("start") : t("loading")}
          </button>
          <button className="btn ghost" onClick={() => startRadio()} disabled={!canStart}>
            🎧 {t("listenOnly")}
          </button>
          <p className="hint">{t("rounds", { n: ROUNDS })} · {SNIPPET_SECONDS}{t("s")}</p>
        </main>
      )}

      <section className={`stage ${onStage ? "" : "offstage"} ${phase === "revealed" ? "revealed" : ""}`}>
        <div className="screen">
          <SnippetPlayer
            ref={player}
            onReady={() => setPlayerReady(true)}
            onProgress={setProgress}
            onSnippetEnd={() => (phase === "radio" ? radioGo(radio.songs, radio.index + 1) : setSnippetOver(true))}
            onUnavailable={skipUnavailable}
            onPlayingChange={setPlaying}
          />
          {phase === "ready" && (
            <button className="cover ready" onClick={() => playSnippet()} autoFocus>
              <div className="ready-round">
                {t("round")} {roundNumber}/{totalRounds}
              </div>
              <div className="ready-question">{t(`q_${round.type}`)}</div>
              <div className="play-big">▶</div>
              <div className="cover-text">{t("ready")}</div>
            </button>
          )}
          {phase === "listening" && playing && (
            <div className="countdown">{remaining}</div>
          )}
          {phase !== "ready" && showCover && (
            <button className="cover" onClick={coverClick}>
              <div className={`vinyl-wrap ${phase === "listening" && playing ? "spinning" : ""}`}>
                {phase === "listening" && (
                  <svg className="ring" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="46" className="ring-bg" />
                    <circle
                      cx="50"
                      cy="50"
                      r="46"
                      className="ring-fg"
                      strokeDasharray={RING}
                      strokeDashoffset={RING * (1 - progress)}
                    />
                  </svg>
                )}
                <div className="vinyl">
                  <div className="label">{snippetOver || phase === "revealed" || phase === "radio" ? "▶" : "?"}</div>
                </div>
              </div>
              <div className="cover-text">
                {phase === "revealed" || phase === "radio"
                  ? ""
                  : snippetOver
                    ? t("snippetOver")
                    : playing
                      ? `${t("listen")} ${remaining}${t("s")}`
                      : t("loading")}
              </div>
              {phase === "listening" && (
                <div className="eq" aria-hidden>
                  {Array.from({ length: 7 }, (_, i) => (
                    <i key={i} className={playing ? "on" : ""} style={{ animationDelay: `${i * 0.13}s` }} />
                  ))}
                </div>
              )}
            </button>
          )}
        </div>

        {(phase === "ready" || phase === "listening") && round && (
          <>
            <button
              className="btn ghost"
              disabled={phase === "ready"}
              onClick={() => { setSnippetOver(false); player.current.replay(); }}
            >
              ↺ {t("replay")}
            </button>
            <Question key={history.length} type={round.type} onAnswer={answer} t={t} disabled={phase === "ready"} />
          </>
        )}

        {track && (
          <>
            <div className={`card now-playing ${playing ? "is-playing" : ""}`}>
              <Equalizer on={playing} />
              <h2 className="song-title">{track.title}</h2>
              <p className="song-artist">{track.artist}</p>
              <a
                className="yt-link"
                href={`https://www.youtube.com/watch?v=${track.videoId}`}
                target="_blank"
                rel="noreferrer"
                onClick={() => player.current.pause()}
              >
                ▶ {t("watchOnYoutube")}
              </a>
              <div className="controls">
                <button className="round-btn" onClick={() => radioGo(radio.songs, radio.index - 1)} aria-label="previous">
                  <Icon name="prev" />
                </button>
                <button
                  className="round-btn play"
                  onClick={() => (playing ? player.current.pause() : player.current.resume())}
                  aria-label={playing ? "pause" : "play"}
                >
                  <Icon name={playing ? "pause" : "play"} />
                </button>
                <button className="round-btn" onClick={() => radioGo(radio.songs, radio.index + 1)} aria-label="next">
                  <Icon name="next" />
                </button>
                <button
                  className={`round-btn toggle-btn ${radio.shuffled ? "on" : ""}`}
                  onClick={toggleShuffle}
                  aria-label={t("shuffle")}
                  aria-pressed={radio.shuffled}
                  title={t("shuffle")}
                >
                  <Icon name="shuffle" />
                </button>
                <button className="round-btn toggle-btn" onClick={shareTrack} aria-label={t("share")} title={t("share")}>
                  <Icon name="share" />
                </button>
              </div>
            </div>
            {playlistId !== MIX && (
              <div className="segmented" role="group">
                <button className={radio.all ? "" : "active"} onClick={() => setRadioScope(false)} aria-pressed={!radio.all}>
                  {PLAYLISTS.find((p) => p.id === playlistId)?.flag} {playlists[playlistId]?.name}
                </button>
                <button className={radio.all ? "active" : ""} onClick={() => setRadioScope(true)} aria-pressed={radio.all}>
                  🎲 {t("allPlaylists")}
                </button>
              </div>
            )}
            <ol className="recap tracklist" ref={tracklist}>
              {radio.songs.map((s, i) => (
                <li key={s.videoId + i} className={i === radio.index ? "current" : ""}>
                  <button onClick={() => radioGo(radio.songs, i)}>
                    <span className="track-no">{i === radio.index ? "♫" : i + 1}</span>
                    <span>
                      <b>{s.title}</b> <small>{s.artist}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </>
        )}

        {phase === "revealed" && last && (
          <div className={`card reveal ${last.correct ? "good" : "bad"}`}>
            <div className="verdict">
              {last.correct ? (last.exact ? `🎯 ${t("exact")}` : `✅ ${t("right")}`) : `❌ ${t("wrong")}`}
              <span className="points">+{last.points}</span>
            </div>
            <div className="big-year">{last.song.releaseYear}</div>
            <h2 className="song-title">{last.song.title}</h2>
            <p className="song-artist">
              {last.song.artist}
              {last.song.album && <span> · {last.song.album}</span>}
            </p>
            <p className="your-answer">
              {t(`q_${last.type}`)} — {t("yourAnswer")}: <b>{formatAnswer(last.type, last.answer, t)}</b>
            </p>
            <a
              className="yt-link"
              href={`https://www.youtube.com/watch?v=${last.song.videoId}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => player.current.pause()}
            >
              ▶ {t("watchOnYoutube")}
            </a>
            <button className="btn primary big" onClick={next} autoFocus>
              {history.length >= totalRounds ? t("results") : t("next")} →
            </button>
          </div>
        )}
      </section>

      {phase === "over" && (
        <main className="card over">
          <h3>{t("gameOver")}</h3>
          <div className="final-score">{score}</div>
          <p>{t("outOf", { n: maxScore })}</p>
          <p className="tagline">{t(`verdict${Math.min(3, Math.floor((score / Math.max(1, maxScore)) * 4))}`)}</p>
          <ol className="recap">
            {history.map((h, i) => (
              <li key={i} className={h.correct ? "good" : "bad"}>
                <span>{h.correct ? "✅" : "❌"}</span>
                <span className="recap-song">
                  <a href={`https://www.youtube.com/watch?v=${h.song.videoId}`} target="_blank" rel="noreferrer">
                    <b>{h.song.title}</b>
                  </a>{" "}
                  <small>{h.song.artist}</small>
                </span>
                <span className="recap-year">{h.song.releaseYear}</span>
                <span className="recap-pts">+{h.points}</span>
              </li>
            ))}
          </ol>
          <div className="choice-row">
            <button className="btn ghost" onClick={() => setPhase("menu")}>{t("menu")}</button>
            <button className="btn primary big" onClick={startGame}>↺ {t("playAgain")}</button>
          </div>
        </main>
      )}
    </div>
  );
}
