"""Loopback fixture for Phase2OwnerUITests/testClockerTabletInventoryAndReplacement."""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "native/ios-employee/Kit/Tests/NevoraEmployeeKitTests"
DEVICES = "/api/mobile/v1/owner/clocker-devices"
DEVICE_ID = "clocker-ui-tablet"


def fixture(file, key):
    text = (FIXTURES / file).read_text()
    return json.loads(re.search(r'static let ' + key + r' = #"(.*?)"#', text).group(1))


OWNER = fixture("Stub.swift", "ownerMe")
TODAY = fixture("OwnerTests.swift", "today")
REQUESTS = fixture("OwnerTests.swift", "requests")
TABLET = {"id": DEVICE_ID, "name": "Front counter", "locationId": "loc-1", "locationName": "Santurce",
          "version": 3, "state": "EXPIRED", "lastSeenAt": None}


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
        replies = {
            "/api/mobile/v1/owner/me": OWNER,
            "/api/mobile/v1/owner/today": TODAY,
            "/api/mobile/v1/owner/requests": REQUESTS,
            DEVICES: {"apiVersion": 1, "state": "ready", "devices": [self.server.tablet]},
            "/__p2/clocker": {"sent": self.server.issued},
        }
        if path in replies:
            self.send_json(200, replies[path])
        else:
            self.send_json(404, {"apiVersion": 1, "state": "not_found"})

    def do_POST(self):
        path = urlsplit(self.path).path
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        if path == "/__reset":
            self.server.tablet = dict(TABLET)
            self.server.issued = []
        if path in ("/__reset", "/__p2"):
            self.send_json(200, {})
        elif path == "/api/mobile/v1/auth/sign-in":
            self.send_json(200, {"apiVersion": 1, "state": "signed_in", "token": "A" * 43,
                                 "expiresAt": "2035-12-19T10:00:00Z", "employee": OWNER["employee"]})
        elif path == f"{DEVICES}/{DEVICE_ID}/rotate":
            if set(body) != {"operationId", "expectedVersion"} or body["expectedVersion"] != self.server.tablet["version"]:
                self.send_json(409, {"apiVersion": 1, "state": "changed", "reason": "conflict"})
                return
            self.server.issued.append({"deviceId": DEVICE_ID, "expectedVersion": body["expectedVersion"]})
            self.server.tablet = {**self.server.tablet, "version": body["expectedVersion"] + 1, "state": "PENDING"}
            self.send_json(200, {"apiVersion": 1, "state": "done", "device": self.server.tablet,
                                 "setup": {"code": "FAKE-CLOCKER-CODE", "clockerKey": "2", "expiresAt": "2035-12-19T10:00:00Z"}})
        else:
            self.send_json(404, {"apiVersion": 1, "state": "not_found"})


if __name__ == "__main__":
    service = ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler)
    service.tablet = dict(TABLET)
    service.issued = []
    service.serve_forever()
