"""Loopback-only fictional fixture for OwnerPoliciesUITests; no outbound transport.

Ana (ANA) is the Owner. POST /__reset restores the fixture; POST /__p2 {"breaksOff": true} turns the Breaks module
off; GET /__p2/policies lists the writes the app sent, so a test can check the exact bodies.
"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "native/ios-employee/Kit/Tests/NevoraEmployeeKitTests"
BREAKS = "/api/mobile/v1/owner/break-types"
POLICIES = "/api/mobile/v1/owner/time-off/policies"


def fixture(file, key):
    text = (FIXTURES / file).read_text()
    return json.loads(re.search(r'static let ' + key + r' = #"(.*?)"#', text).group(1))


OWNER = fixture("Stub.swift", "ownerMe")
TODAY = fixture("OwnerTests.swift", "today")
REQUESTS = fixture("OwnerTests.swift", "requests")


def fresh():
    return {
        "breaksOff": False,
        "writes": [],
        "breaks": [{"id": "bt-lunch", "name": "Lunch", "category": "MEAL", "targetMinutes": 30, "active": True, "version": 2},
                   {"id": "bt-rest", "name": "Rest", "category": "REST", "targetMinutes": None, "active": False, "version": 1}],
        "policies": [{"code": "VACATION", "revision": 4, "label": "Vacation", "enabled": True, "fullDayMinutes": 480,
                      "earnedMinutesPer100Hours": 500, "carryoverCapMinutes": 2400}],
    }


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, body):
        encoded = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        path = urlsplit(self.path).path
        data = self.server.data
        replies = {
            "/api/mobile/v1/owner/me": OWNER,
            "/api/mobile/v1/owner/today": TODAY,
            "/api/mobile/v1/owner/requests": REQUESTS,
            "/__p2/policies": {"writes": data["writes"]},
            POLICIES: {"apiVersion": 1, "state": "ready", "policies": data["policies"]},
        }
        if path == BREAKS:
            if data["breaksOff"]:
                return self.send_json(404, {"apiVersion": 1, "state": "unsupported"})
            return self.send_json(200, {"apiVersion": 1, "state": "ready", "breakTypes": data["breaks"]})
        if path in replies:
            return self.send_json(200, replies[path])
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})

    def do_POST(self):
        path = urlsplit(self.path).path
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        data = self.server.data
        if path == "/__reset":
            self.server.data = fresh()
            return self.send_json(200, {})
        if path == "/__p2":
            data["breaksOff"] = bool(body.get("breaksOff", data["breaksOff"]))
            return self.send_json(200, {})
        if path == "/api/mobile/v1/auth/sign-in":
            return self.send_json(200, {"apiVersion": 1, "state": "signed_in", "token": "A" * 43,
                                        "expiresAt": "2035-12-19T10:00:00Z", "employee": OWNER["employee"]})
        if path == BREAKS:
            data["writes"].append({"path": "break-types", **body})
            if body.get("id") is None:
                if any(b["name"].lower() == str(body.get("name", "")).lower() for b in data["breaks"]):
                    return self.send_json(422, {"apiVersion": 1, "state": "refused", "reason": "duplicate_name"})
                saved = {"id": "bt-new", "version": 1, **{k: body[k] for k in ("name", "category", "targetMinutes", "active")}}
                data["breaks"].append(saved)
            else:
                current = next((b for b in data["breaks"] if b["id"] == body["id"]), None)
                if not current or current["version"] != body.get("expectedVersion"):
                    return self.send_json(409, {"apiVersion": 1, "state": "changed", "reason": "conflict"})
                current.update({k: body[k] for k in ("name", "category", "targetMinutes", "active")})
                current["version"] += 1
                saved = current
            return self.send_json(200, {"apiVersion": 1, "state": "done", "breakType": saved})
        if path == POLICIES:
            data["writes"].append({"path": "policies", **body})
            current = next((p for p in data["policies"] if p["code"] == body.get("code")), None)
            if not current or current["revision"] != body.get("expectedRevision"):
                return self.send_json(409, {"apiVersion": 1, "state": "changed", "reason": "conflict"})
            current.update({"label": body["label"], "enabled": body["enabled"], "fullDayMinutes": body["fullDayMinutes"]})
            current["revision"] += 1
            return self.send_json(200, {"apiVersion": 1, "state": "done", "revision": current["revision"]})
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})


if __name__ == "__main__":
    service = ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler)
    service.data = fresh()
    service.serve_forever()
