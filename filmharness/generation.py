"""Durable one-shot generation requests and read-only provider reconciliation."""
from contextlib import contextmanager
import json
from graphlib import TopologicalSorter
import os
from pathlib import Path
import sqlite3
from threading import Lock
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from .media import scan
from .providers import MODEL, PRICES, Wan, ProviderError, render_test_pattern, valid_task


class Draft(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    provider: Literal["local", "wan"]
    prompt: str = Field(min_length=1, max_length=5000)
    duration: int = Field(ge=2, le=15)
    resolution: Literal["720P", "1080P"] = "720P"
    ratio: Literal["16:9", "9:16", "1:1"] = "16:9"
    source: str = Field(min_length=1, max_length=200)
    parent: str | None = None
    required: dict[str, Literal["video", "audio"]] = Field(default_factory=dict)
    before: list[list[str]] = Field(default_factory=list)
    feedback: list[str] = Field(default_factory=list)


class Consent(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    approved: Literal[True]
    provider: Literal["local", "wan"]
    estimate_fen: int = Field(ge=0)
    confirm_paid: bool = False


class Jobs:
    def __init__(self, root: Path, provider=None):
        self.root = root
        self._provider = provider
        self._refresh = Lock()

    @contextmanager
    def db(self):
        self.root.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(self.root / "jobs.sqlite3", timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            with conn:
                conn.execute("""CREATE TABLE IF NOT EXISTS jobs (
                    id TEXT PRIMARY KEY, spec TEXT NOT NULL, estimate_fen INTEGER NOT NULL,
                    created TEXT DEFAULT CURRENT_TIMESTAMP, approved TEXT,
                    state TEXT NOT NULL, task TEXT, message TEXT DEFAULT '')""")
                yield conn
        finally:
            conn.close()

    @staticmethod
    def _read(row):
        if row is None:
            raise ValueError("找不到生成任务")
        return {**dict(row), "spec": json.loads(row["spec"])}

    def get(self, key, conn=None):
        if conn is None:
            with self.db() as db:
                return self.get(key, db)
        return self._read(conn.execute("SELECT * FROM jobs WHERE id=?", (key,)).fetchone())

    def _set(self, key, state, message="", task=None):
        with self.db() as db:
            db.execute("UPDATE jobs SET state=?, message=?, task=coalesce(?,task) WHERE id=?",
                       (state, message, task, key))
            return self.get(key, db)

    def _wan(self):
        return self._provider or Wan(os.getenv("DASHSCOPE_WORKSPACE_ID", ""),
                                     os.getenv("DASHSCOPE_API_KEY", ""))

    @staticmethod
    def _budget(conn):
        raw = os.getenv("FILMHARNESS_WAN_LIMIT_FEN", "0")
        limit = int(raw) if raw.isascii() and raw.isdigit() and len(raw) <= 9 else 0
        used = conn.execute("SELECT coalesce(sum(estimate_fen),0) FROM jobs "
                            "WHERE approved IS NOT NULL").fetchone()[0]
        return {"limit": limit, "reserved": used}

    def listing(self):
        try:
            self._wan()
            configured = True
        except ProviderError:
            configured = False
        with self.db() as db:
            return {**self._budget(db), "configured": configured, "model": MODEL,
                    "prices": PRICES, "jobs": [self._read(row) for row in db.execute(
                        "SELECT * FROM jobs ORDER BY rowid DESC")]}

    def quote(self, draft):
        spec = draft.model_dump()
        graph = TopologicalSorter()
        for a, b in draft.before:
            if a not in draft.required or b not in draft.required:
                raise ValueError("先后关系引用了未定义事件")
            graph.add(b, a)
        graph.prepare()
        if draft.parent:
            self.get(draft.parent)
        cost = 0
        if draft.provider == "wan":
            cost = PRICES[draft.resolution] * draft.duration
            spec["model"] = MODEL
            spec["workspace"] = os.getenv("DASHSCOPE_WORKSPACE_ID", "")
        else:
            spec["model"] = "local-test-pattern"
            spec["resolution"] = "SD"
        key = uuid4().hex
        with self.db() as db:
            db.execute("INSERT INTO jobs(id,spec,estimate_fen,state) VALUES(?,?,?,?)",
                       (key, json.dumps(spec, ensure_ascii=False), cost, "draft"))
            return self.get(key, db)

    def approve(self, key, consent):
        # Persist intent before network I/O. Concurrent clicks never submit twice.
        with self.db() as db:
            db.execute("BEGIN IMMEDIATE")
            job = self.get(key, db)
            spec = job["spec"]
            if job["state"] != "draft":
                raise ValueError("任务已经处理，禁止重复提交")
            if consent.provider != spec["provider"] or consent.estimate_fen != job["estimate_fen"]:
                raise ValueError("确认信息与报价不符")
            if spec["provider"] == "wan":
                if not consent.confirm_paid:
                    raise ValueError("本次付费尚未确认")
                budget = self._budget(db)
                if budget["reserved"] + job["estimate_fen"] > budget["limit"]:
                    raise ValueError("超出本地累计授权额度")
                if (spec["model"] != MODEL or spec["workspace"] != os.getenv("DASHSCOPE_WORKSPACE_ID", "")
                        or job["estimate_fen"] != PRICES[spec["resolution"]] * spec["duration"]):
                    raise ValueError("模型、工作空间或单价已变更，请重新报价")
                provider = self._wan()
            db.execute("UPDATE jobs SET approved=CURRENT_TIMESTAMP,state='submitting' WHERE id=?", (key,))
        if spec["provider"] == "local":
            return self._materialize(key, lambda path: render_test_pattern(path, spec), local=True)
        try:
            task = provider.submit(spec)
        except Exception as error:
            return self._set(key, "unknown", safe_error(error, "未取得回执，请核对百炼控制台，禁止重发"))
        return self._set(key, "pending", task=task)

    def path(self, key):
        # Only use identifiers actually issued by the local store.
        return self.root / (self.get(key)["id"] + ".mp4")

    def _materialize(self, key, write, local=False):
        final = self.path(key)
        temp = final.with_suffix(".part")
        try:
            write(temp)
            temp.replace(final)
        except Exception as error:
            temp.unlink(missing_ok=True)
            return self._set(key, "failed" if local else "fetch_error",
                             safe_error(error, "测试片编码失败" if local else "取回失败，可重新查单"))
        try:
            scan(final)
        except Exception:
            return self._set(key, "unsupported", "文件已保存，当前帧率、音轨或编码无法导入，请下载核查")
        return self._set(key, "ready")

    def refresh(self, key):
        # One process serves this workbench. No refresh path invokes submit().
        with self._refresh:
            job = self.get(key)
            if job["state"] not in ("running", "pending", "unknown", "fetch_error"):
                raise ValueError("此状态无需查单")
            if not valid_task(job["task"]):
                raise ValueError("没有可核实的回执，请人工对账")
            if job["spec"]["workspace"] != os.getenv("DASHSCOPE_WORKSPACE_ID", ""):
                raise ValueError("请切回原业务空间")
            provider = self._wan()
            try:
                remote = provider.query(job["task"])
            except Exception as error:
                return self._set(key, "unknown", safe_error(error, "查询失败，可使用原回执再次查单"))
            if remote.state == "SUCCEEDED":
                return self._materialize(key, lambda path: provider.download(remote.url, path))
            if remote.state in ("PENDING", "RUNNING", "FAILED", "CANCELED"):
                return self._set(key, remote.state.lower())
            return self._set(key, "unknown", "供应商状态未知，可能已过查询有效期")


def safe_error(error, fallback):
    # HTTP exceptions may include a signed URL. Do not persist them.
    return str(error) if isinstance(error, ProviderError) else fallback
