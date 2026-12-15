export type Track = "video" | "audio";
export type Segment = { asset: string; track: Track; range: [number, number] };
export type Clip = Segment & { id: string; start: number };
export type Cut = { id: string; parent: string | null; clips: Clip[] };
export type Mark = Segment & {
  observer: string;
  status: "confirmed" | "candidate";
  event?: string;
  issue?: string;
};
export type Finding = Mark & {
  timeline: [number, number];
  partial: boolean;
  clip: string;
};
export type Project = {
  generation_id?: string;
  fps: number;
  duration: number;
  assets: Record<string, number>;
  tracks: Record<string, Track[]>;
  evidence: Mark[];
  defects: Mark[];
  cuts: Cut[];
  required: Record<string, Track>;
  before: string[][];
  complete: boolean;
  cues?: { frame: number; score: number }[];
  media?: Record<string, { filename: string; sha256: string }>;
};
export type Result = {
  cut: string;
  errors: string[];
  pending: string[];
  verdict: "reject" | "review";
  events: Finding[];
  defects: Finding[];
  seams: number[];
};
export type Snapshot = { project: Project; results: Result[]; report: string };
export type Workspace = {
  name: string;
  demo: boolean;
  snapshot: Snapshot;
  url?: string;
  thumb?: string;
  selected: string;
  logs: string[];
};
export const tc = (f: number, fps: number) =>
  [Math.floor(f / fps / 60), Math.floor(f / fps) % 60, Math.floor(f % fps)]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
export const end = (c: Clip) => c.start + c.range[1] - c.range[0];
export const sliceAt = (cut: Cut, frame: number, track: Track) =>
  cut.clips.find(
    (c) => c.track === track && c.start <= frame && frame < end(c),
  );
export function label(key: string) {
  const labels: Record<string, string> = {
    signal: "A 发出示意",
    code: "说出暗号",
    contact: "手掌接触",
    leave: "B 携芯片离开",
    take1: "Take 01",
    take2: "Take 02",
    voice: "原声对白",
    C0: "原始版",
    C1: "拼接版",
    C2: "删减版",
    import: "导入原片",
  };
  return Object.hasOwn(labels, key)
    ? labels[key]
    : key.endsWith("-repair")
      ? "修复提案"
      : key;
}
export const isReject = (r: Result) => r.verdict === "reject";
export async function request<T = Snapshot>(
  endpoint: string,
  body?: FormData | object,
): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch(
    "/api/" + endpoint,
    body
      ? {
          method: "POST",
          headers: {
            "X-FilmHarness": "local",
            ...(!form ? { "Content-Type": "application/json" } : {}),
          },
          body: form ? body : JSON.stringify(body),
        }
      : {},
  );
  const data = await res.json();
  if (!res.ok)
    throw Error(typeof data.detail === "string" ? data.detail : "输入格式错误");
  return data;
}
export function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([text], { type: "text/plain;charset=utf-8" }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
