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
];
const ROUNDS = 10;
const SNIPPET_START = 60;
const SNIPPET_SECONDS = 20;
const RING = 2 * Math.PI * 46;

const ICONS = {
  prev: "M6 5h2v14H6zM20 5v14L9 12z",
  next: "M16 5h2v14h-2zM4 5v14l11-7z",
  play: "M7 4v16l13-8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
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
  const [playlistId, setPlaylistId] = useState(lang);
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
  const [radio, setRadio] = useState({ songs: [], index: 0 });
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
    const songs = shuffle(playlists[playlistId].songs.filter((s) => s.videoId && s.releaseYear));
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
    if (history.length >= totalRounds || queue.length === 0) {
      player.current.pause();
      setPhase("over");
    } else {
      startRound(queue);
    }
  }

  // listen-only mode: full songs, one after the other, only artist + title shown
  function startRadio() {
    const songs = shuffle(playlists[playlistId].songs.filter((s) => s.videoId));
    radioGo(songs, 0);
  }

  function radioGo(songs, index) {
    const i = (index + songs.length) % songs.length;
    setRadio({ songs, index: i });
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
    setNotice(t("unavailable"));
    setTimeout(() => setNotice(""), 2500);
    if (!queue.length) return setPhase("over");
    const [song] = queue;
    startRound(queue);
    playSnippet(song);
  }

  const last = history.at(-1);
  const inGame = phase === "ready" || phase === "listening" || phase === "revealed";
  const onStage = inGame || phase === "radio";
  const track = phase === "radio" ? radio.songs[radio.index] : null;
  const roundNumber = Math.min(history.length + (phase === "revealed" ? 0 : 1), totalRounds);
  const remaining = Math.ceil(SNIPPET_SECONDS * (1 - progress));
  // video hidden on the "Ready?" screen and whenever it is not playing (YouTube shows its own overlays then)
  const showCover = phase === "ready" || !playing;

  return (
    <div className="app">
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
          </div>
          <button className="btn primary big" onClick={startGame} disabled={!playerReady || !playlists[playlistId]}>
            ▶ {playerReady ? t("start") : t("loading")}
          </button>
          <button className="btn ghost" onClick={startRadio} disabled={!playerReady || !playlists[playlistId]}>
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
            <div className="card now-playing">
              <h2 className="song-title">{track.title}</h2>
              <p className="song-artist">{track.artist}</p>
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
              </div>
            </div>
            <ol className="recap tracklist">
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
