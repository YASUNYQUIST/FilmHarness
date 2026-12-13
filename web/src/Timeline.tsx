import { useRef, useState } from "react";
import {
  Video,
  AudioLines,
  Bookmark,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
  ListVideo,
  Plus,
  Scan,
} from "lucide-react";
import { tc, label, end, type Workspace, type Result } from "./model";
import { Still, Wave } from "./Player";
export function Timeline({
  w,
  r,
  frame,
  seek,
  add,
}: {
  w: Workspace;
  r: Result;
  frame: number;
  seek: (n: number) => void;
  add: () => void;
}) {
  const [zoom, setZoom] = useState(1);
  const p = w.snapshot.project,
    n = p.duration,
    fps = p.fps;
  const cut = p.cuts.find((c) => c.id === r.cut)!;
  const ref = useRef<HTMLDivElement>(null);
  const segment = (a: number, b: number) => ({
    left: (a / n) * 100 + "%",
    width: ((b - a) / n) * 100 + "%",
  });
  const scale = Math.max(1, Math.ceil(n / fps / (8 * zoom)));
  const lanes: number[] = [];
  const marks = [...r.events, ...r.defects]
    .sort((a, b) => a.timeline[0] - b.timeline[0])
    .map((m) => {
      let lane = lanes.findIndex((e) => e <= m.timeline[0]);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = m.timeline[1];
      return { m, lane };
    });
  function position(x: number) {
    const box = ref.current!.getBoundingClientRect();
    seek(Math.floor(((x - box.left) / box.width) * n));
  }
  return (
    <section className="timeline">
      <div className="bar">
        <h3>
          <ListVideo />
          时间线 <span className="counter mono">{r.cut}</span>
        </h3>
        <div className="tools">
          <button className="outline" onClick={add}>
            <Plus size={15} />
            添加标注
          </button>
          <i />
          <button
            title="缩小"
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom / 2)}
          >
            <ZoomOut />
          </button>
          <span className="mono">{zoom * 100}%</span>
          <button
            title="放大"
            disabled={zoom >= 8}
            onClick={() => setZoom(zoom * 2)}
          >
            <ZoomIn />
          </button>
          <button title="适应宽度" onClick={() => setZoom(1)}>
            <Scan />
          </button>
        </div>
      </div>
      <div className="tracks">
        <div className="trackheads">
          <div className="ruler mono">{frame} F</div>
          <div className="film">
            <Video />
            画面
          </div>
          <div className="audio">
            <AudioLines />
            原声
          </div>
          <div className="notes">
            <Bookmark />
            标注
          </div>
        </div>
        <div className="trackscroll">
          <div
            className="trackbody"
            style={{ width: zoom * 100 + "%" }}
            ref={ref}
            onPointerDown={(e) => {
              if (e.button === 0) {
                e.currentTarget.setPointerCapture(e.pointerId);
                position(e.clientX);
              }
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                position(e.clientX);
            }}
          >
            <div className="ruler">
              {Array.from({ length: Math.ceil(n / fps / scale) }, (_, i) => (
                <span
                  key={i}
                  style={{ left: (i * scale * fps * 100) / n + "%" }}
                >
                  {tc(i * scale * fps, fps).slice(0, 5)}
                </span>
              ))}
            </div>
            {(["video", "audio"] as const).map((track) => (
              <div className={track === "video" ? "film" : "audio"} key={track}>
                {cut.clips
                  .filter((c) => c.track === track)
                  .map((c) => (
                    <div
                      className={"clip " + (c.asset === "take2" ? "alt" : "")}
                      style={segment(c.start, end(c))}
                      key={c.id}
                    >
                      {track === "video" ? (
                        <div className="strip">
                          {w.demo ? (
                            Array.from({ length: 8 }, (_, i) => (
                              <Still
                                key={i}
                                index={
                                  (c.asset === "take1" ? 0 : 2) +
                                  (i >= 4 ? 1 : 0)
                                }
                              />
                            ))
                          ) : w.thumb ? (
                            <img src={w.thumb} />
                          ) : null}
                        </div>
                      ) : w.demo ? (
                        <Wave />
                      ) : null}
                      <strong>
                        {c.asset === "source" ? w.name : label(c.asset)}
                      </strong>
                    </div>
                  ))}
              </div>
            ))}
            <div
              className="notes"
              style={{ minHeight: Math.max(2, lanes.length) * 26 + 6 }}
            >
              {marks.map(({ m, lane }, i) => (
                <div
                  key={i}
                  title={m.issue || label(m.event!)}
                  className={
                    "mark " +
                    (m.issue
                      ? "bad"
                      : m.track === "audio"
                        ? "amber"
                        : m.event === "contact"
                          ? "aqua"
                          : "")
                  }
                  style={{ ...segment(...m.timeline), top: lane * 26 + 3 }}
                >
                  {m.issue ? <AlertTriangle size={12} /> : <span />}
                  {m.issue || label(m.event!)}
                </div>
              ))}
              {p.cues?.slice(0, 500).map((c) => (
                <span
                  key={c.frame}
                  className="cue"
                  style={{ left: (c.frame * 100) / n + "%" }}
                  title={"画面变化 " + c.frame + " F"}
                />
              ))}
            </div>
            <div className="needle" style={{ left: (frame / n) * 100 + "%" }} />
          </div>
        </div>
      </div>
    </section>
  );
}
