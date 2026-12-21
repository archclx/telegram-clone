"""Run a fictional, in-memory transfer on localhost without opening user files."""

import argparse
import json
import time
from datetime import datetime, timezone

from flask import Response, request

from avatars import avatar_url
from panel import create_panel

CHANNELS = [
    {"id": 101, "title": "Field Notes", "members": 2846, "username": "fieldnotes"},
    {"id": 102, "title": "Studio Archive", "members": 18, "username": None},
    {"id": 103, "title": "Design Library", "members": 612, "username": "designlibrary"},
    {"id": 104, "title": "Travel Journal", "members": 128, "username": None},
]
BREAKDOWN = {
    "photo": {"count": 360, "size_human": "248 MB"},
    "video": {"count": 42, "size_human": "960 MB"},
    "document": {"count": 22, "size_human": "84 MB"},
    "text": {"count": 824, "size_human": "0 B"},
}
TOTAL = sum(item["count"] for item in BREAKDOWN.values())


def create_demo(*, recording=False):
    app = create_panel(demo=True)
    app.jinja_env.globals["recording"] = recording
    settings = {"tracker_backend": "json", "notify_on_complete": True,
                "notify_on_error": True, "source_channel": "", "dest_channel": ""}
    started = None
    stopped = None
    connected = recording

    def snapshot():
        if started is None:
            return None
        elapsed = (stopped or time.monotonic()) - started
        processed = min(TOTAL, int(elapsed * TOTAL / 12))
        skipped = processed // 30
        state = "stopped" if stopped else "watching" if processed == TOTAL else "running"
        file = None
        if state == "running":
            amount = int(elapsed % 3 * 32)
            file = {"phase": "downloading" if elapsed % 6 < 3 else "uploading",
                    "filename": "coastal-walk.mp4" if elapsed < 6 else "alpine-trail.mp4",
                    "current": amount, "total": 96, "current_human": f"{amount} MB",
                    "total_human": "96 MB", "speed_human": "32 MB/s"}
        return {"status": state, "processed": processed, "total": TOTAL,
                "cloned": processed - skipped, "skipped": skipped, "failed": 0,
                "skipped_over_limit": 0, "current_msg": processed, "file_progress": file}

    @app.get("/api/status")
    def status():
        stats = snapshot()
        return {
            "logged_in": connected,
            "user": {"name": "Alex", "username": None, "avatar": avatar_url("account", 1)} if connected else None,
            "settings": settings, "login_state": None,
            "tracker": {"total_cloned": 8412 + (stats or {}).get("cloned", 0),
                        "last_run": datetime.now(timezone.utc).isoformat() if stats else None},
            "job": {"running": started is not None and stopped is None,
                    "last_stats": stats, "stats": stats if stopped else None},
        }

    @app.post("/api/login")
    def login():
        nonlocal connected
        connected = True
        return {"logged_in": True, "login_state": None}

    @app.get("/api/channels")
    def channels():
        return {"channels": [dict(c, avatar=avatar_url("channel", c["id"])) for c in CHANNELS], "source": settings["source_channel"],
                "dest": settings["dest_channel"]}

    @app.get("/api/channel/size")
    def size():
        return {"total_messages": TOTAL, "total_media_size_human": "1.26 GB",
                "breakdown": BREAKDOWN}

    @app.post("/api/clone/start")
    def start():
        nonlocal started, stopped
        if not connected or (started is not None and stopped is None):
            return {"error": "Connect first and stop any active clone."}, 409
        source, dest = request.json.get("source"), request.json.get("dest")
        ids = [str(c["id"]) for c in CHANNELS]
        if source == dest or source not in ids or dest not in ids:
            return {"error": "Choose two different channels."}, 400
        settings.update(source_channel=source, dest_channel=dest)
        started, stopped = time.monotonic(), None
        return {"message": "Clone started"}

    @app.post("/api/clone/stop")
    def stop():
        nonlocal stopped
        stopped = time.monotonic()
        return {"message": "Clone stopped"}

    @app.get("/api/clone/progress")
    def progress():
        def stream():
            while stats := snapshot():
                yield f"data: {json.dumps(stats)}\n\n"
                if stats["status"] == "stopped":
                    break
                time.sleep(0.35)
        return Response(stream(), mimetype="text/event-stream")

    return app


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--record", action="store_true", help="Open directly in the channel workspace")
    args = parser.parse_args()
    create_demo(recording=args.record).run(host="127.0.0.1", port=5050, load_dotenv=False)
