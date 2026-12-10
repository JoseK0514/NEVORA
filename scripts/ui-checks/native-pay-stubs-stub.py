"""Loopback-only fictional fixture for PayStubsUITests; no outbound transport and no real pay document.

The PDF is generated here: one page that says it is a fictional test stub, with no amounts. POST /__reset restores
the fixture; POST /__p2 {"off": true} turns pay stubs off (404 unsupported), {"empty": true} empties the list;
GET /__p2/pay lists which stubs the app fetched.
"""
import hashlib
import json
import re
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

FIXTURES = Path(__file__).resolve().parents[2] / "native/ios-employee/Kit/Tests/NevoraEmployeeKitTests"
BASE = "/api/mobile/v1/employee/pay/statements"
FIRST = "11111111-1111-4111-8111-111111111111"
SECOND = "22222222-2222-4222-8222-222222222222"


def fixture(file, key):
    text = (FIXTURES / file).read_text()
    return json.loads(re.search(r'static let ' + key + r' = #"(.*?)"#', text).group(1))


def fictional_pdf():
    """A classic one-page PDF (no object or xref streams) that reads 'Fictional test stub'."""
    content = b"BT /F1 24 Tf 72 700 Td (Fictional test stub) Tj ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(content)).encode() + b" >>\nstream\n" + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode() + body + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for offset in offsets:
        out += f"{offset:010d} 00000 n \n".encode()
    out += f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return bytes(out)


PDF = fictional_pdf()
DIGEST = hashlib.sha256(PDF).hexdigest()
EMPLOYEE = fixture("Stub.swift", "me")


def stub(uid, payday, start, end):
    return {"id": uid, "issuer": "Fictional Payroll Co", "reference": None, "startDate": start, "endDate": end,
            "payday": payday, "issuedAt": payday + "T12:00:00.000Z", "sha256": DIGEST}


def fresh():
    return {"off": False, "empty": False, "fetched": []}


class Handler(BaseHTTPRequestHandler):
    def send_body(self, status, body, kind="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store, private")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, body):
        self.send_body(status, json.dumps(body).encode())

    def do_GET(self):
        path = urlsplit(self.path).path
        data = self.server.data
        if path == "/__p2/pay":
            return self.send_json(200, {"fetched": data["fetched"]})
        if path == "/api/mobile/v1/employee/me":
            return self.send_json(200, EMPLOYEE)
        if path.startswith(BASE):
            if data["off"]:
                return self.send_json(404, {"apiVersion": 1, "state": "unsupported"})
            if path == BASE:
                stubs = [] if data["empty"] else [stub(SECOND, "2035-12-05", "2035-11-16", "2035-11-30"),
                                                   stub(FIRST, "2035-11-20", "2035-11-01", "2035-11-15")]
                return self.send_json(200, {"apiVersion": 1, "state": "ready", "stubs": stubs, "olderCursor": None})
            uid = path[len(BASE) + 1:]
            if uid in (FIRST, SECOND):
                data["fetched"].append(uid)
                return self.send_body(200, PDF, "application/pdf")
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})

    def do_POST(self):
        path = urlsplit(self.path).path
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))) or b"{}")
        if path == "/__reset":
            self.server.data = fresh()
            return self.send_json(200, {})
        if path == "/__p2":
            for key in ("off", "empty"):
                if key in body:
                    self.server.data[key] = bool(body[key])
            return self.send_json(200, {})
        if path == "/api/mobile/v1/auth/sign-in":
            return self.send_json(200, {"apiVersion": 1, "state": "signed_in", "token": "A" * 43,
                                        "expiresAt": "2035-12-19T10:00:00Z", "employee": EMPLOYEE["employee"]})
        self.send_json(404, {"apiVersion": 1, "state": "not_found"})


if __name__ == "__main__":
    service = ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), Handler)
    service.data = fresh()
    service.serve_forever()
