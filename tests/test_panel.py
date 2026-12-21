import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src/telegram_clone"))

from avatars import avatar_url
from demo import create_demo


class DemoTests(unittest.TestCase):
    def setUp(self):
        self.client = create_demo().test_client()

    def test_demo_is_isolated(self):
        self.assertFalse(self.client.get("/api/status").json["logged_in"])
        self.assertEqual(self.client.post("/api/settings", json={}).status_code, 404)
        self.client.post("/api/login")
        self.assertFalse(create_demo().test_client().get("/api/status").json["logged_in"])

    def test_recording_starts_in_the_workspace(self):
        client = create_demo(recording=True).test_client()
        status = client.get("/api/status").json
        self.assertTrue(status["logged_in"])
        self.assertIsNone(status["user"]["username"])
        self.assertNotIn('class="demo"', client.get("/").text)
        self.assertIn('class="demo"', self.client.get("/").text)
        self.assertFalse(self.client.get("/api/status").json["logged_in"])

    def test_avatars_are_local_stable_and_specific_to_each_identity(self):
        client = create_demo(recording=True).test_client()
        user = client.get("/api/status").json["user"]
        channels = client.get("/api/channels").json["channels"]
        urls = [item["avatar"] for item in [user, *channels]]
        self.assertEqual(len(set(urls)), len(urls))
        self.assertNotEqual(avatar_url("channel", 1), avatar_url("account", 1))
        for url in urls:
            self.assertRegex(url, r"^/avatars/(channel|account)/[a-f0-9]{16}\.svg$")
            image = client.get(url)
            self.assertEqual(image.mimetype, "image/svg+xml")
            self.assertTrue(image.cache_control.private)
            self.assertIn("DiceBear", image.text)
            self.assertNotIn("<text", image.text)
            self.assertEqual(image.data, client.get(url).data)
        self.assertEqual(client.get("/avatars/channel/invalid.svg").status_code, 404)
        self.assertEqual(client.get("/avatars/initials/1234567812345678.svg").status_code, 404)

    def test_demo_transfer_and_live_sync(self):
        self.client.post("/api/login")
        channels = self.client.get("/api/channels").json["channels"]
        source, dest = [str(c["id"]) for c in channels[:2]]
        job = {"source": source, "dest": dest}
        self.assertEqual(self.client.post("/api/clone/start", json=job).status_code, 200)
        self.assertEqual(self.client.post("/api/clone/start", json=job).status_code, 409)
        with self.client.get("/api/clone/progress") as res:
            event = json.loads(next(res.response).decode().removeprefix("data: "))
            self.assertEqual(event["status"], "running")
        with patch("demo.time.monotonic", return_value=10**12):
            stats = self.client.get("/api/status").json["job"]["last_stats"]
            self.assertEqual(stats["status"], "watching")
            self.assertEqual(stats["total"], stats["cloned"] + stats["skipped"])
        self.client.post("/api/clone/stop")
        job = self.client.get("/api/status").json["job"]
        self.assertFalse(job["running"])
        self.assertEqual(job["stats"]["status"], "stopped")


class PanelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Never boot the real client or load a developer's settings in tests.
        with patch.object(Path, "open", side_effect=FileNotFoundError):
            import config
        import web
        cls.web = web
        cls.client = web.app.test_client()

    def test_private_panel_assets(self):
        html = self.client.get("/").text
        self.assertIn('name="robots" content="noindex', html)
        self.assertIn("Disallow: /", self.client.get("/robots.txt").text)
        with self.client.get("/assets/site.webmanifest") as response:
            manifest = json.loads(response.data)
        for item in manifest["icons"]:
            with self.client.get(item["src"]) as response:
                self.assertEqual(response.mimetype, "image/png")

    def test_requires_connection(self):
        self.assertEqual(self.client.post("/api/clone/start", json={}).status_code, 409)

    def test_no_self_clone(self):
        with patch.object(self.web, "_client", object()):
            res = self.client.post("/api/clone/start", json={"source": 9, "dest": "9"})
            self.assertEqual(res.status_code, 400)

    def test_settings_mask_secrets(self):
        with patch.dict(self.web.config._settings, api_hash="sample", supabase_key="test"):
            data = self.client.get("/api/settings").json
            for key in ("api_hash", "supabase_key"):
                self.assertTrue(data[key + "_set"])
                self.assertEqual(data[key], "")

    def test_settings_locked_while_running(self):
        with patch.dict(self.web._current_job, running=True):
            self.assertEqual(self.client.post("/api/settings", json={}).status_code, 409)
