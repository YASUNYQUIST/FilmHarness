"""Local review workbench. No database, no outbound API calls."""
from pathlib import Path
import json
import shutil
from tempfile import TemporaryDirectory

from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .__main__ import report
from .media import scan
from .review import check, evaluate, propose, validate

ROOT = Path(__file__).resolve().parent.parent
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def local_only(request: Request, call_next):
    if request.method == "POST" and request.headers.get("x-filmharness") != "local":
        return JSONResponse({"detail": "仅接受本地工作台请求"}, status_code=403)
    response = await call_next(request)
    response.headers["X-Frame-Options"] = "DENY"
    return response


def snapshot(project, repair=None):
    validate(project)
    if repair is not None:
        base = next((c for c in project["cuts"] if c["id"] == repair["base"]), None)
        check(base is not None, "基线不存在")
        check(type(repair["offset"]) is int, "偏移需为整数")
        check(project["duration"] <= 14400, "试剪搜索限 14400 帧以内的短镜头")
        trial = propose(project, base, repair["asset"], repair["offset"])
        check(trial, "没有满足条件的切点，请检查素材、偏移或标注完整性")
        project = {**project, "cuts": [*project["cuts"], trial]}
        validate(project)
    results = [evaluate(project, c) for c in project["cuts"]]
    return {"project": project, "results": results, "report": report(project, results)}


@app.get("/api/demo")
def demo():
    return snapshot(json.loads((ROOT / "examples/handoff.json").read_text(encoding="utf8")))


@app.post("/api/review")
def review(body: dict):
    try:
        return snapshot(body["project"], body.get("repair"))
    except (ValueError, KeyError, TypeError, AttributeError, IndexError) as error:
        raise HTTPException(422, f"校验失败：{error}") from error


@app.post("/api/scan")
def import_video(file: UploadFile):
    if file.size is None or file.size > 512 * 1024**2:
        raise HTTPException(413, "单个文件限 512 MB")
    try:
        with TemporaryDirectory() as temp:
            path = Path(temp) / "clip"
            with path.open("wb") as dst:
                shutil.copyfileobj(file.file, dst)
            project = scan(path)
            project["media"]["source"]["filename"] = Path(file.filename or "video").name
            return snapshot(project)
    except (ValueError, OSError, EOFError, TypeError) as error:
        raise HTTPException(422, f"视频读取失败：{error}") from error


DIST = ROOT / "web/dist"
if DIST.is_dir():
    app.mount("/", StaticFiles(directory=DIST, html=True))


if __name__ == "__main__":
    import uvicorn

    if not DIST.is_dir():
        raise SystemExit("请先运行 npm.cmd --prefix web run build")
    uvicorn.run(app, host="127.0.0.1", port=8765)
