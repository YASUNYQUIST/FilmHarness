import { memo, useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  StepBack,
  StepForward,
  Maximize,
  Minimize,
  Volume2,
  VolumeX,
  MonitorPlay,
  RotateCcw,
  Clapperboard,
} from "lucide-react";
import { tc, label, sliceAt, type Workspace } from "./model";
export function Still({ index }: { index: number }) {
  return <div className={"still still" + index} />;
}
export const Wave = memo(function Wave({ small = false }: { small?: boolean }) {
  const count = small ? 26 : 440;
  return (
    <svg
      viewBox={"0 0 " + count * 3 + " 42"}
      preserveAspectRatio="none"
      className="wave"
      aria-hidden
    >
      {Array.from({ length: count }, (_, i) => {
        const h =
          2 +
          36 *
            Math.abs(
              Math.sin(i * 51.21) *
                Math.cos(i * 0.033) *
                Math.sin(i * 0.14 + 0.3),
            ) **
              0.74;
        return (
          <rect
            key={i}
            x={i * 3}
            y={21 - h / 2}
            rx=".7"
            height={h}
            width="1.8"
            fill="currentColor"
          />
        );
      })}
    </svg>
  );
});
type Props = {
  w: Workspace;
  frame: number;
  seek: (n: number) => void;
  playing: boolean;
  play: (b: boolean) => void;
  tick: (n: number) => void;
  fail: (s: string) => void;
};
export function Player({ w, frame, seek, playing, play, tick, fail }: Props) {
  const p = w.snapshot.project,
    fps = p.fps,
    n = p.duration;
  const box = useRef<HTMLDivElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const [full, setFull] = useState(false),
    [muted, setMuted] = useState(false);
  const cut = p.cuts.find((c) => c.id === w.selected)!;
  const clip = sliceAt(cut, frame, "video")!;
  const toggle = () => {
    if (frame === n - 1 && !playing) seek(0);
    play(!playing);
  };
  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === box.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    const v = video.current;
    if (!playing) {
      v?.pause();
      return;
    }
    let id = 0;
    const start = performance.now(),
      initial = frame;
    if (v)
      v.play().catch((e) => {
        if (e.name !== "AbortError") {
          play(false);
          fail("浏览器无法播放该视频，请换用 H.264 MP4");
        }
      });
    function draw() {
      const next = Math.floor(
        v
          ? v.currentTime * fps
          : initial + ((performance.now() - start) * fps) / 1000,
      );
      if (next >= n || v?.ended) {
        tick(n - 1);
        play(false);
        return;
      }
      tick(next);
      id = requestAnimationFrame(draw);
    }
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [playing, w.url, w.selected]);
  useEffect(() => {
    const v = video.current;
    if (v && !playing) v.currentTime = (frame + 0.1) / fps;
  }, [frame, playing, w.url]);
  const available = !!(w.demo || w.url);
  return (
    <section className="player" ref={box}>
      <div className="bar">
        <h3>
          <MonitorPlay />
          画面监看
        </h3>
        <div className="muted mono">
          {fps} FPS <span className="dotsep">·</span> {n} F
        </div>
      </div>
      <div className="viewer" onClick={() => available && toggle()}>
        {w.url ? (
          <video
            ref={video}
            src={w.url}
            muted={muted}
            playsInline
            onError={() => fail("当前编码无法预览，请用浏览器支持的 MP4")}
          />
        ) : w.demo ? (
          <div className="picture">
            <Still
              index={
                clip.asset === "take1"
                  ? frame < 48
                    ? 0
                    : 1
                  : frame < 84
                    ? 1
                    : frame < 120
                      ? 2
                      : 3
              }
            />
          </div>
        ) : (
          <div className="empty">
            <Clapperboard />
            仅有工程数据，请导入原视频预览
          </div>
        )}
        <div className="viewlabel">
          {w.demo ? "分镜示意" : w.url ? "本地视频" : "工程预览"}
        </div>
      </div>
      <div className="controls">
        <div className="clock mono">
          <b>{tc(frame, fps)}</b> / {tc(n, fps)}
        </div>
        <div className="transport">
          <button title="回到开头" onClick={() => seek(0)}>
            <RotateCcw size={15} />
          </button>
          <button title="上一帧 (←)" onClick={() => seek(frame - 1)}>
            <StepBack fill="currentColor" />
          </button>
          <button
            className="play"
            disabled={!available}
            title={playing ? "暂停 (Space)" : "播放 (Space)"}
            onClick={toggle}
          >
            {playing ? (
              <Pause fill="currentColor" />
            ) : (
              <Play fill="currentColor" />
            )}
          </button>
          <button title="下一帧 (→)" onClick={() => seek(frame + 1)}>
            <StepForward fill="currentColor" />
          </button>
        </div>
        <div className="right">
          <button
            disabled={!w.url || !p.tracks.source?.includes("audio")}
            onClick={() => setMuted(!muted)}
            title={w.demo ? "分镜示意无实际音频" : muted ? "取消静音" : "静音"}
          >
            {muted || !w.url ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            title="切换全屏"
            onClick={() => {
              (full
                ? document.exitFullscreen()
                : box.current!.requestFullscreen()
              ).catch(() => fail("当前浏览器不支持全屏"));
            }}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
    </section>
  );
}
