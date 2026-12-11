"""Loopback-only fictional fixture for TeamUpdatesUITests; no outbound transport, no real people or messages.

Ana (ANA) is the Owner; anyone else signs in as the fictional Employee from Stub.swift. POST /__reset restores the
fixture; POST /__p2 {"off": true} turns updates off (the server's module_off 404); GET /__p2/updates lists the
commands the app sent, so a test can check the exact bodies.
"""
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "native/ios-employee/Kit/Tests/NevoraEmployeeKitTests"
AUTH = "b" * 64
HASH = "a" * 64
FINGERPRINT = "c" * 64


def fixture(file, key):
    text = (FIXTURES / file).read_text()
    return json.loads(re.search(r'static let ' + key + r' = #"(.*?)"#', text).group(1))


OWNER = fixture("Stub.swift", "ownerMe")
EMPLOYEE = fixture("Stub.swift", "me")
TODAY = fixture("OwnerTests.swift", "today")
REQUESTS = fixture("OwnerTests.swift", "requests")
LOCATIONS = [{"id": "loc-1", "label": "Calle Loíza", "todayTeam": False}, {"id": "loc-2", "label": "Plaza", "todayTeam": False}]


def item(uid, title, body, ack, published, own=None, management=None):
    reply = {"state": "ready", "id": uid, "revisionId": "rev-" + uid, "contentHash": HASH, "title": title, "body": body,
             "type": "OPERATIONAL_UPDATE", "publishedAt": published, "editedAt": None, "acknowledgement": ack,
             "ownReadAt": None, "ownAcknowledgedAt": own, "authority": AUTH, "observedAt": "2035-12-10T13:06:00.000Z",
             "validForMs": 40000, "timeZone": "America/Puerto_Rico", "expiresAt": None, "authorContext": "Management",
             "canWithdraw": False}
    if management is not None:
        reply["management"] = management
    return reply


def fresh():
    return {
        "off": False,
        "commands": [],
        "employee": [
            item("u-ask", "New closing checklist", "Please read it before Friday. Lock the back door last.", "REQUIRED",
                 "2035-12-10 13:05:00.123456+00"),
            item("u-old", "Holiday hours", "We close at 6 PM on Dec 24.", "NONE", "2035-12-01 12:00:00+00"),
        ],
        "owner": [
            item("u-sent", "New closing checklist", "Please read it before Friday. Lock the back door last.", "REQUIRED",
                 "2035-12-10 13:05:00+00", management={
                     "draft": {"type": "OPERATIONAL_UPDATE", "scope": {"kind": "LOCATION", "locationId": "loc-1"},
                               "title": "New closing checklist", "body": "x", "acknowledgement": "REQUIRED", "expiresAt": None},
                     "recipients": [
                         {"employeeId": "6", "name": "Luis Ortiz", "acknowledgedAt": "2035-12-10T14:00:00.000+00:00"},
                         {"employeeId": "7", "name": "Sofía Marrero", "acknowledgedAt": None}]}),
        ],
    }


def list_reply(items):
    return {"state": "complete", "observedAt": "2035-12-10T13:06:00.000Z", "items": items, "reason": None,
            "validForMs": 40000, "authority": AUTH, "timeZone": "America/Puerto_Rico"}


OFF = {"state": "unavailable", "reason": "module_off"}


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
        if path == "/__p2/updates":
            return self.send_json(200, {"commands": data["commands"]})
        replies = {
            "/api/mobile/v1/owner/me": OWNER,
            "/api/mobile/v1/employee/me": EMPLOYEE,
            "/api/mobile/v1/owner/today": TODAY,
            "/api/mobile/v1/owner/requests": REQUESTS,
        }
        if path in replies:
            return self.send_json(200, replies[path])
        for role in ("owner", "employee"):
            base = f"/api/mobile/v1/{role}/updates/"
            if path.startswith(base):
                if data["off"]:
                    return self.send_json(404, OFF)
                tail = path[len(base):]
                if tail == "list":
                    return self.send_json(200, list_reply(data[role]))
                if tail == "context" and role == "owner":
                    return self.send_json(200, {"state": "ready", "authority": AUTH, "observedAt": "2035-12-10T13:00:00.000Z",
                                                "validForMs": 15000, "management": True, "businessDate": "2035-12-10",
                                                "timeZone": "America/Puerto_Rico", "locations": LOCATIONS, "shifts": []})
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})

    def do_POST(self):
        path = urlsplit(self.path).path
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        data = self.server.data
        if path == "/__reset":
            self.server.data = fresh()
            return self.send_json(200, {})
        if path == "/__p2":
            data["off"] = bool(body.get("off", data["off"]))
            return self.send_json(200, {})
        if path == "/api/mobile/v1/auth/sign-in":
            who = OWNER if str(body.get("employeeId", "")).upper() == "ANA" else EMPLOYEE
            return self.send_json(200, {"apiVersion": 1, "state": "signed_in", "token": "A" * 43,
                                        "expiresAt": "2035-12-19T10:00:00Z", "employee": who["employee"]})
        for role in ("owner", "employee"):
            base = f"/api/mobile/v1/{role}/updates/"
            if not path.startswith(base):
                continue
            if data["off"]:
                return self.send_json(404, OFF)
            tail = path[len(base):]
            if tail == "preview" and role == "owner":
                count = 12 if body.get("scope", {}).get("kind") == "COMPANY" else 4
                return self.send_json(200, {"state": "ready", "count": count, "fingerprint": FINGERPRINT, "authority": AUTH})
            if tail == "command":
                data["commands"].append({"role": role, **body})
                if body.get("kind") == "ACKNOWLEDGE":
                    for entry in data["employee"]:
                        if entry["id"] == body.get("communicationId"):
                            entry["ownAcknowledgedAt"] = "2035-12-10T15:00:00.000+00:00"
                elif body.get("kind") == "MARK_READ":
                    # The web's read receipt for an update that doesn't require Got it (refused for a required one).
                    ref = body.get("ref", {})
                    for entry in data["employee"]:
                        if entry["id"] == ref.get("id"):
                            if entry["acknowledgement"] == "REQUIRED":
                                return self.send_json(403, {"status": "blocked", "reason": "required_action"})
                            entry["ownReadAt"] = "2035-12-10T15:00:00.000+00:00"
                elif body.get("kind") == "PUBLISH":
                    draft = body.get("draft", {})
                    data["owner"].insert(0, item("u-new", draft.get("title", ""), draft.get("body", ""),
                                                 draft.get("acknowledgement", "NONE"), "2035-12-10 16:00:00+00",
                                                 management={"draft": draft, "recipients": []}))
                return self.send_json(200, {"status": "committed", "operationId": body.get("operationId")})
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})


if __name__ == "__main__":
    service = ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler)
    service.data = fresh()
    service.serve_forever()
