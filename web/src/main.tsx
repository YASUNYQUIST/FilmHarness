import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Aperture,
  FolderOpen,
  ChevronDown,
  Download,
  History,
  WandSparkles,
  Library,
  Plus,
  Layers,
  CheckCircle2,
  AlertCircle,
  Clock3,
  ChevronRight,
  ScanLine,
  X,
  FileJson,
  Film,
  AudioLines,
  ShieldCheck,
  GitBranch,
  Trash2,
  ClipboardCheck,
  Tags,
  RefreshCw,
  FileText,
  Keyboard,
  ArrowRight,
  Upload,
} from "lucide-react";
import {
  request,
  label,
  isReject,
  download,
  tc,
  sliceAt,
  type Snapshot,
  type Workspace,
  type Mark,
  type Project,
  type Track,
} from "./model";
import { Player, Still, Wave } from "./Player";
import { Timeline } from "./Timeline";
import "./style.css";
import { Generation } from "./Generation";

function workspace(
  name: string,
  snapshot: Snapshot,
  demo = false,
  url?: string,
): Workspace {
  return {
    name,
    snapshot,
    demo,
    url,
    selected: demo ? "C1" : snapshot.project.cuts[0].id,
    logs: [name + " · 已载入并校验 " + snapshot.results.length + " 个版本"],
  };
}
function App() {
  const [list, setList] = useState<Workspace[]>([]),
    [active, setActive] = useState(0);
  const [frame, tick] = useState(60),
    [playing, play] = useState(false);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const [modal, open] = useState(""),
    [tab, setTab] = useState("检查结果");
  const [asset, setAsset] = useState(""),
    [base, setBase] = useState(""),
    [track, setTrack] = useState<Track>("video");
  const [kind, setKind] = useState("event");
  const videoInput = useRef<HTMLInputElement>(null),
    relinkInput = useRef<HTMLInputElement>(null),
    jsonInput = useRef<HTMLInputElement>(null);
  const w = list[active],
    p = w?.snapshot.project;
  const r = w?.snapshot.results.find((x) => x.cut === w.selected)!;
  const cut = p?.cuts.find((c) => c.id === r.cut)!;
  function seek(n: number) {
    play(false);
    tick(Math.max(0, Math.min(n, p.duration - 1)));
  }
  function show(s: string) {
    play(false);
    fail("");
    open(s);
  }
  function change(patch: Partial<Workspace>) {
    setList((prev) =>
      prev.map((item, i) => (i === active ? { ...item, ...patch } : item)),
    );
  }
  function choose(id: string) {
    play(false);
    change({ selected: id });
    setTab("检查结果");
    open("");
  }
  useEffect(() => {
    request("demo")
      .then((data) => setList([workspace("芯片交接", data, true)]))
      .catch((e) => fail(String(e)));
  }, []);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (busy || !w) return;
      if (modal) {
        if (e.key === "Escape") show("");
        return;
      }
      if (
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement)?.tagName,
        )
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        seek(frame + (e.key === "ArrowLeft" ? -1 : 1));
      }
      if (e.code === "Space" && (w.demo || w.url)) {
        e.preventDefault();
        if (frame === p.duration - 1) tick(0);
        play(!playing);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  useEffect(() => {
    if (!error || !w) return;
    const h = setTimeout(() => fail(""), 6000);
    return () => clearTimeout(h);
  }, [error]);
  if (!w)
    return <div className="loader">{error || "正在载入 FilmHarness…"}</div>;
  const fps = p.fps;
  const videoAssets = Object.keys(p.assets).filter((k) =>
    p.tracks[k].includes("video"),
  );
  const bases = p.cuts.filter(
    (c) =>
      c.clips.filter((i) => i.track === "video").length === 1 &&
      !p.cuts.some((x) => x.id === c.id + "-repair"),
  );
  const target = bases.find((c) => c.id === base);
  const original = target?.clips.find((i) => i.track === "video")?.asset;
  const current = sliceAt(cut, frame, "video")!;
  const reviewers = Object.entries(p.required).map(([id, tr]) => {
    const hits = r.events.filter((m) => m.event === id && m.track === tr);
    const ok =
      hits.length === 1 && !hits[0].partial && hits[0].status === "confirmed";
    return {
      id,
      ok,
      missing: !hits.length && p.complete,
      at: hits[0]?.timeline[0],
      track: tr,
    };
  });
  const done = reviewers.filter((e) => e.ok).length;
  const title = (id: string) => (id === "source" ? w.name : label(id));
  const rangeLabel = (a: number, b: number) => tc(a, fps) + " – " + tc(b, fps);

  async function run(fn: () => Promise<void>) {
    play(false);
    setBusy(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  function update(project: Project, log: string, repair?: object) {
    return run(async () => {
      const snapshot = await request("review", { project, repair });
      const selected = repair ? snapshot.project.cuts.at(-1)!.id : w.selected;
      change({
        snapshot,
        selected,
        logs: [new Date().toLocaleTimeString() + " · " + log, ...w.logs],
      });
      if (repair) {
        tick(snapshot.results.at(-1)!.seams[0]);
        setTab("检查结果");
      }
      open("");
    });
  }
  const relinkable =
    !w.url &&
    !!p.media?.source?.sha256 &&
    p.cuts.every(
      (c) =>
        c.clips.every(
          (clip) =>
            clip.asset === "source" &&
            clip.start === 0 &&
            clip.range[0] === 0 &&
            clip.range[1] === p.duration,
        ) && c.clips.length === p.tracks.source?.length,
    );
  function importFile(file: File, json: boolean, relink = false) {
    run(async () => {
      let item: Workspace;
      if (json) {
        const snapshot = await request("review", {
          project: JSON.parse((await file.text()).replace(/^\uFEFF/, "")),
        });
        const restored = snapshot.project;
        const demo =
          restored.cuts.some((c) => c.id === "C1") &&
          restored.duration === 144 &&
          restored.fps === 24 &&
          restored.assets.take1 === 192 &&
          restored.assets.take2 === 192 &&
          restored.evidence.some((m) => m.observer === "simulation");
        item = workspace(file.name, snapshot, demo);
      } else {
        if (file.size > 512 * 1024 ** 2) throw Error("文件大小超过 512 MB");
        const form = new FormData();
        form.append("file", file);
        const snapshot = await request("scan", form);
        if (
          relink &&
          (snapshot.project.media?.source.sha256 !== p.media?.source.sha256 ||
            snapshot.project.duration !== p.duration ||
            snapshot.project.fps !== p.fps)
        )
          throw Error("视频指纹、帧率或长度不一致，请选择原始文件");
        const url = URL.createObjectURL(file);
        item = workspace(file.name, snapshot, false, url);
        const v = document.createElement("video");
        v.src = url;
        v.muted = true;
        v.onloadeddata = () => {
          const canvas = document.createElement("canvas");
          canvas.width = 192;
          canvas.height = 108;
          canvas.getContext("2d")?.drawImage(v, 0, 0, 192, 108);
          const thumb = canvas.toDataURL("image/jpeg");
          setList((prev) =>
            prev.map((x) => (x.url === url ? { ...x, thumb } : x)),
          );
        };
        if (relink) {
          change({
            url,
            name: file.name,
            logs: ["已重新关联原视频", ...w.logs],
          });
          tick(0);
          open("");
          return;
        }
      }
      setList((old) => [...old, item]);
      setActive(list.length);
      tick(0);
      setTab("检查结果");
      open("");
    });
  }
  function mark() {
    setTrack("video");
    setKind("event");
    show("添加标注");
  }
  function add(fd: FormData) {
    const key = String(fd.get("key")).trim(),
      a = Number(fd.get("a")),
      b = Number(fd.get("b"));
    if (!key || a >= b) return fail("请填写名称，结束帧必须大于起始帧");
    const c = sliceAt(cut, a, track);
    if (!c || c !== sliceAt(cut, b - 1, track))
      return fail("区间须落在同一片段内，不能跨切点或静音区");
    const offset = c.range[0] - c.start;
    const m: Mark = {
      asset: c.asset,
      range: [a + offset, b + offset],
      track,
      observer: "manual",
      status: "confirmed",
    };
    if (kind === "event") m.event = key;
    else m.issue = key;
    const next = structuredClone(p);
    if (m.event && fd.has("required")) {
      if (Object.hasOwn(p.required, key) && p.required[key] !== track)
        return fail("该事件已指定其他轨道");
      next.required = { ...p.required, [key]: track };
    }
    next[m.event ? "evidence" : "defects"].push(m);
    setTab("事件标注");
    update(next, "添加标注 · " + key);
  }
  const rows = [...r.events, ...r.defects].sort(
    (a, b) => a.timeline[0] - b.timeline[0],
  );
  const sourceMarks = [...p.evidence, ...p.defects].filter(
    (e) => e.asset === asset,
  );
  const reject = isReject(r);
  return (
    <>
      <header>
        <div className="brand">
          <Aperture size={26} strokeWidth={2.3} />
          FilmHarness
        </div>
        <div className="project">
          <button onClick={() => show("切换项目")} title="切换项目">
            <FolderOpen />
            <b>{w.name}</b>
            <ChevronDown size={14} />
          </button>
        </div>
        <div className="actions">
          <button className="outline" onClick={() => show("视频生成")}><Film />视频生成</button>
          <button title="运行记录" onClick={() => show("运行记录")}>
            <History />
          </button>
          <button
            className="outline"
            onClick={() => {
              setBase(bases[0]?.id || "");
              show("修复提案");
            }}
          >
            <WandSparkles />
            修复提案
          </button>
          <button className="primary" onClick={() => show("导出")}>
            <Download />
            导出
            <ChevronDown size={14} />
          </button>
        </div>
      </header>
      <main>
        <aside className="library">
          <div className="bar">
            <h3>
              <Library />
              素材库 <small>{Object.keys(p.assets).length}</small>
            </h3>
            <button title="导入素材或工程" onClick={() => show("导入文件")}>
              <Plus />
            </button>
          </div>
          <div className="assets">
            {Object.entries(p.assets).map(([id, len]) => {
              const audio = !p.tracks[id].includes("video");
              return (
                <button
                  key={id}
                  className={"asset " + (current.asset === id ? "on" : "")}
                  onClick={() => {
                    setAsset(id);
                    show("素材详情");
                  }}
                >
                  <div className="thumb">
                    {audio ? (
                      <Wave small />
                    ) : w.demo ? (
                      <Still index={id === "take1" ? 0 : 2} />
                    ) : w.thumb ? (
                      <img src={w.thumb} />
                    ) : (
                      <Film />
                    )}
                  </div>
                  <div>
                    <b>{title(id)}</b>
                    <small>
                      {audio ? "音频" : "视频"} · {tc(len, fps)}
                    </small>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="versions">
            <div className="bar">
              <h3>
                <Layers />
                剪辑版本 <small>{p.cuts.length}</small>
              </h3>
            </div>
            {w.snapshot.results.map((x) => (
              <button
                className={"version " + (x.cut === r.cut ? "on" : "")}
                key={x.cut}
                onClick={() => choose(x.cut)}
              >
                <span className="id mono">{x.cut}</span>
                <b>{label(x.cut)}</b>
                {isReject(x) ? (
                  <AlertCircle className="red" />
                ) : (
                  <Clock3 className="yellow" />
                )}
              </button>
            ))}
          </div>
        </aside>
        <Player
          key={active}
          w={w}
          frame={frame}
          seek={seek}
          play={play}
          playing={playing}
          tick={tick}
          fail={fail}
        />
        <aside className="inspector">
          <nav>
            {["检查结果", "事件标注"].map((s) => (
              <button
                className={tab === s ? "chosen" : ""}
                key={s}
                onClick={() => setTab(s)}
              >
                {s}
              </button>
            ))}
            <button
              disabled={busy}
              title="重新校验"
              onClick={() => update(p, "重新校验 " + r.cut)}
            >
              <RefreshCw size={15} />
            </button>
          </nav>
          <div className="sidebody">
            {tab === "检查结果" ? (
              <>
                <div className={"verdict " + (reject ? "danger" : "")}>
                  <div>
                    {reject ? <AlertCircle /> : <Clock3 />}
                    <b>{reject ? "未通过" : "待人工复核"}</b>
                    <small>{r.cut}</small>
                  </div>
                  {r.errors.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                  {r.pending.map((s, i) => (
                    <p key={i}>{s}</p>
                  ))}
                  {!reject && !r.pending.length && (
                    <p>未发现硬性冲突，请确认画面和声音衔接。</p>
                  )}
                </div>
                <div className="heading">
                  <h3>必留事件</h3>
                  <span>
                    {done} / {reviewers.length}
                  </span>
                </div>
                {!reviewers.length && (
                  <button className="emptybtn" onClick={mark}>
                    标记首个必留事件 <Plus />
                  </button>
                )}
                {reviewers.map(({ id, ok, missing, at, track }) => (
                  <button
                    className="check"
                    key={id}
                    disabled={at === undefined}
                    onClick={() => at !== undefined && seek(at)}
                  >
                    {ok ? (
                      <CheckCircle2 className="green" />
                    ) : missing ? (
                      <AlertCircle className="red" />
                    ) : (
                      <Clock3 className="yellow" />
                    )}
                    {label(id)}
                    {track === "audio" && <AudioLines size={13} />}
                    <small className="mono">
                      {at === undefined
                        ? missing
                          ? "缺失"
                          : "未知"
                        : tc(at, fps)}
                    </small>
                  </button>
                ))}
                {r.seams.length > 0 && (
                  <>
                    <div className="heading divider">
                      <h3>切点复核</h3>
                      <span>{r.seams.length}</span>
                    </div>
                    {r.seams.map((k) => (
                      <button className="seam" key={k} onClick={() => seek(k)}>
                        <ScanLine />
                        <div>
                          第 {k} 帧 <small>{tc(k, fps)}</small>
                          <p>核对手势、视线和道具位置</p>
                        </div>
                        <ChevronRight size={15} />
                      </button>
                    ))}
                  </>
                )}
                {p.cues?.length ? (
                  <>
                    <h3>画面变化候选 · {p.cues.length}</h3>
                    {p.cues.slice(0, 500).map((c) => (
                      <button
                        key={c.frame}
                        className="check"
                        onClick={() => seek(c.frame)}
                      >
                        <ScanLine />第 {c.frame} 帧{" "}
                        <small>{tc(c.frame, fps)}</small>
                      </button>
                    ))}
                  </>
                ) : null}
              </>
            ) : (
              <>
                <div className="heading">
                  <h3>当前时间线</h3>
                  <span>{rows.length} 条</span>
                </div>
                {rows.map((m, i) => (
                  <div className="annotation" key={i}>
                    <button onClick={() => seek(m.timeline[0])}>
                      <Tags className={m.issue ? "red" : "purple"} />
                      <div>
                        {m.issue || label(m.event!)} ·{" "}
                        {m.track === "audio" ? "原声" : "画面"}
                        <small>
                          {rangeLabel(...m.timeline)}
                          {m.partial ? " · 截断" : ""}
                        </small>
                      </div>
                    </button>
                    {m.observer === "manual" && (
                      <button
                        title="撤销此标注（所有版本）"
                        onClick={() => {
                          const key = m.issue ? "defects" : "evidence";
                          const idx = p[key].findIndex(
                            (x) =>
                              x.observer === "manual" &&
                              x.event === m.event &&
                              x.issue === m.issue &&
                              x.track === m.track &&
                              x.asset === m.asset &&
                              String(x.range) === String(m.range),
                          );
                          if (idx >= 0)
                            update(
                              {
                                ...p,
                                [key]: p[key].filter((_, i) => i !== idx),
                              },
                              "撤销标注",
                            );
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                ))}
                <button className="outline wide" onClick={mark}>
                  <Plus />
                  添加标注
                </button>
                <p>
                  标注关联原始素材，修改会重新校验所有引用版本。撤销标注会保留必留要求。
                </p>
              </>
            )}
          </div>
        </aside>
      </main>
      <Timeline key={active} w={w} r={r} frame={frame} seek={seek} add={mark} />
      <footer>
        <span>
          <GitBranch size={14} />
          {r.cut} · {label(r.cut)}
        </span>
        <span>{w.demo ? "模拟标注 · 分镜预览" : "本地会话"}</span>
        <button onClick={() => show("快捷键")}>
          <Keyboard size={16} />
          快捷键
        </button>
      </footer>
      <input
        type="file"
        hidden
        ref={relinkInput}
        accept="video/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) importFile(file, false, true);
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={videoInput}
        type="file"
        accept="video/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importFile(f, false);
          e.target.value = "";
        }}
      />
      <input
        hidden
        ref={jsonInput}
        type="file"
        accept=".json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) importFile(f, true);
          e.target.value = "";
        }}
      />
      {modal && (
        <div
          className="shade"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) show("");
          }}
        >
          <div
            className={modal === "视频生成" ? "dialog generation" : "dialog"}
            role="dialog"
            aria-modal="true"
            aria-label={modal}
          >
            <div className="bar">
              <h2>{modal}</h2>
              <button title="关闭" onClick={() => show("")}>
                <X />
              </button>
            </div>
            {modal === "视频生成" && (
              <Generation w={w} result={r} onOpen={(name,snapshot,url)=>{
                const existing=list.findIndex(item=>item.url===url);
                if(existing<0) setList(old=>[...old,workspace(name,snapshot,false,url)]);
                setActive(existing<0 ? list.length : existing);
                tick(0);setTab("检查结果");open("");
              }}/>
            )}
            {modal === "快捷键" && (
              <p>
                空格　播放 / 暂停
                <br />← / →　上一帧 / 下一帧
                <br />
                Esc　关闭弹窗
                <br />
                时间码为 分 : 秒 : 帧，首帧为 0。
              </p>
            )}
            {modal === "运行记录" &&
              w.logs.map((s, i) => (
                <p className="log" key={i}>
                  {s}
                </p>
              ))}
            {modal === "切换项目" &&
              list.map((item, i) => (
                <button
                  key={i}
                  className="choice"
                  onClick={() => {
                    setActive(i);
                    tick(0);
                    open("");
                  }}
                >
                  <FolderOpen />
                  {item.name}
                  {i === active && <CheckCircle2 className="green" />}
                </button>
              ))}
            {["切换项目", "导入文件"].includes(modal) && (
              <>
                <button
                  className="choice"
                  onClick={() => videoInput.current?.click()}
                >
                  <Upload />
                  导入本地视频
                  <ArrowRight />
                </button>
                <button
                  className="choice"
                  onClick={() => jsonInput.current?.click()}
                >
                  <FileJson />
                  打开工程 JSON
                  <ArrowRight />
                </button>
                {relinkable && (
                  <button
                    className="choice"
                    onClick={() => relinkInput.current?.click()}
                  >
                    <Film />
                    重新关联原视频
                    <ArrowRight />
                  </button>
                )}
                <p>
                  每次导入打开独立项目。视频仅在本机扫描，限 512
                  MB、整数恒帧率。工程 JSON 不包含媒体文件。刷新前请导出工程。
                </p>
              </>
            )}
            {modal === "导出" && (
              <>
                <button
                  className="choice"
                  onClick={() => {
                    download("evaluation_report.md", w.snapshot.report);
                    open("");
                  }}
                >
                  <FileText />
                  审片报告 · Markdown
                  <Download />
                </button>
                <button
                  className="choice"
                  onClick={() => {
                    download("project.json", JSON.stringify(p, null, 2));
                    open("");
                  }}
                >
                  <FileJson />
                  工程快照 · JSON
                  <Download />
                </button>
                <button
                  className="choice"
                  onClick={() => {
                    download(
                      "results.json",
                      JSON.stringify(w.snapshot.results, null, 2),
                    );
                    open("");
                  }}
                >
                  <ClipboardCheck />
                  校验结果 · JSON
                  <Download />
                </button>
                <p>
                  包含所有剪辑版本。请保存工程快照以保留标注，当前会话关闭后不会自动保存。
                </p>
              </>
            )}
            {modal === "素材详情" && (
              <>
                <h3>
                  {title(asset)} · {p.assets[asset]} 帧
                </h3>
                <p>原片标注 · 源帧区间</p>
                {sourceMarks.map((m, i) => (
                  <p key={i} className="log">
                    {m.issue || label(m.event!)}　[{m.range.join(", ")})
                  </p>
                ))}
                <p>引用片段 · 点击定位</p>
                {p.cuts.flatMap((c) =>
                  c.clips
                    .filter((i) => i.asset === asset)
                    .map((i) => (
                      <button
                        className="choice"
                        key={c.id + "-" + i.id}
                        onClick={() => {
                          choose(c.id);
                          seek(i.start);
                        }}
                      >
                        {c.id} · {i.track}　[{i.range.join(", ")})
                        <ChevronRight />
                      </button>
                    )),
                )}
              </>
            )}
            {modal === "添加标注" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  add(new FormData(e.currentTarget));
                }}
              >
                <label>
                  类型
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    <option value="event">事件</option>
                    <option value="defect">缺陷</option>
                  </select>
                </label>
                <label>
                  轨道
                  <select
                    value={track}
                    onChange={(e) => setTrack(e.target.value as Track)}
                  >
                    <option value="video">画面</option>
                    <option value="audio">原声</option>
                  </select>
                </label>
                <label>
                  名称
                  <input
                    name="key"
                    required
                    maxLength={80}
                    placeholder="例如：芯片复制"
                    list="events"
                  />
                </label>
                <datalist id="events">
                  {Object.keys(p.required).map((k) => (
                    <option key={k} value={k}>
                      {label(k)}
                    </option>
                  ))}
                </datalist>
                <label>
                  起始帧
                  <input
                    type="number"
                    min={0}
                    max={p.duration - 1}
                    name="a"
                    defaultValue={frame}
                    required
                  />
                </label>
                <label>
                  结束帧（不含）
                  <input
                    type="number"
                    min={1}
                    max={p.duration}
                    name="b"
                    defaultValue={frame + 1}
                    required
                  />
                </label>
                {kind === "event" && (
                  <label>
                    设为必留事件
                    <input type="checkbox" name="required" />
                  </label>
                )}
                <p>
                  使用当前时间线的帧号，标注将作为人工确认证据写入对应原片。不能跨越切点。
                </p>
                <button className="primary wide">
                  <ShieldCheck />
                  确认并校验
                </button>
              </form>
            )}
            {modal === "修复提案" &&
              (bases.length && videoAssets.length > 1 ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    update(p, "生成修复提案 · " + base, {
                      base,
                      asset: data.get("alt"),
                      offset: Number(data.get("offset")),
                    });
                  }}
                >
                  <label>
                    基线版本
                    <select
                      value={base}
                      onChange={(e) => setBase(e.target.value)}
                    >
                      {bases.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.id} · {label(c.id)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    替换素材
                    <select name="alt" required>
                      {videoAssets
                        .filter((a) => a !== original)
                        .map((a) => (
                          <option value={a} key={a}>
                            {title(a)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    对齐偏移（帧）
                    <input
                      type="number"
                      required
                      name="offset"
                      defaultValue={w.demo ? 24 : 0}
                    />
                  </label>
                  <p>
                    时间线帧减去备选素材源帧即为偏移。保留原声，搜索满足必留条件且不含已知缺陷的最长原片前缀，生成独立版本供复核。
                  </p>
                  <button className="primary wide">
                    <WandSparkles />
                    搜索修复切点
                  </button>
                </form>
              ) : (
                <p>
                  需要两条画面素材和一版尚未生成提案的单片段基线。已有提案可在剪辑版本中查看。
                </p>
              ))}
          </div>
        </div>
      )}
      {busy && <div className="shade busy">正在处理本地工程…</div>}
      {error && (
        <button className="toast" role="alert" onClick={() => fail("")}>
          {error}
          <X />
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
