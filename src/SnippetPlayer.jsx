import { useEffect, useEffectEvent, useImperativeHandle, useRef } from "react";
import YouTube from "react-youtube";

const PLAYING = 1;
const ENDED = 0;
const OPTS = {
  width: "100%",
  height: "100%",
  playerVars: { autoplay: 0, controls: 0, rel: 0, fs: 0, disablekb: 1, playsinline: 1, iv_load_policy: 3 },
};

/**
 * YouTube player limited to a snippet. Exposes play/replay/release/resume/pause through `ref`.
 * play() must be called from a click handler so browsers allow sound.
 *
 * Playback state is polled rather than taken from onStateChange: the iframe does not
 * reliably send the "playing" event after loadVideoById.
 */
export default function SnippetPlayer({ ref, onReady, onProgress, onSnippetEnd, onUnavailable, onPlayingChange }) {
  const player = useRef(null);
  const snippet = useRef(null); // { videoId, start, duration, limited }
  const wasPlaying = useRef(false);

  useImperativeHandle(ref, () => ({
    play(videoId, start, duration) {
      snippet.current = { videoId, start, duration, limited: true };
      player.current?.loadVideoById({ videoId, startSeconds: start });
    },
    replay() {
      if (!snippet.current) return;
      snippet.current.limited = true;
      player.current?.seekTo(snippet.current.start, true);
      player.current?.playVideo();
    },
    release() {
      if (snippet.current) snippet.current.limited = false;
      player.current?.playVideo();
    },
    resume() {
      player.current?.playVideo();
    },
    pause() {
      player.current?.pauseVideo();
    },
  }));

  const tick = useEffectEvent(() => {
    const p = player.current;
    if (!p?.getPlayerState) return;
    const state = p.getPlayerState();
    const playing = state === PLAYING;
    if (playing !== wasPlaying.current) {
      wasPlaying.current = playing;
      onPlayingChange(playing);
    }
    const s = snippet.current;
    if (!s?.limited) return;
    if (state === ENDED) {
      s.limited = false;
      onSnippetEnd();
      return;
    }
    if (!playing) return;
    const elapsed = Math.max(0, p.getCurrentTime() - s.start);
    onProgress(Math.min(1, elapsed / s.duration));
    if (elapsed >= s.duration) {
      s.limited = false;
      p.pauseVideo();
      onSnippetEnd();
    }
  });

  useEffect(() => {
    const id = setInterval(tick, 200);
    return () => clearInterval(id);
  }, []);

  return (
    <YouTube
      className="yt"
      iframeClassName="yt-frame"
      opts={OPTS}
      onReady={(e) => {
        player.current = e.target;
        onReady();
      }}
      onError={() => onUnavailable()}
    />
  );
}
