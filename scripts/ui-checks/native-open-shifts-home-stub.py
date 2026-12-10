"""Loopback-only fictional Owner Home/Open shifts fixture; no outbound transport."""
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
ROOT = Path(__file__).resolve().parents[2]
TESTS = ROOT / 'native/ios-employee/Kit/Tests/NevoraEmployeeKitTests'
def fixture(file, key):
    text = (TESTS / file).read_text()
    return json.loads(re.search(r'static let '+key+r' = #"(.*?)"#', text).group(1))
owner = fixture('Stub.swift', 'ownerMe')
today = fixture('OwnerTests.swift', 'today')
today['pendingOpenShiftClaims'] = 1
requests = fixture('OwnerTests.swift', 'requests')
for section in ['timeOff', 'shiftChanges', 'timeFixes']:
    requests[section] = {'state':'ready','items':[]}
board = {'apiVersion':1,'state':'ready','locations':[{'id':'loc-1','name':'Condado'}], 'positions':[{'id':'pos-1','name':'Barista'}],
    'shifts':[{'id':'claim-fixture','locationId':'loc-1','locationName':'Condado','positionId':'pos-1','positionName':'Barista',
    'date':'2035-12-11','startTime':'08:00','endTime':'12:00','state':'filled','claimant':{'id':'fictional-e','name':'Sofía Marrero'},'pendingOwnerConfirmation':True}]}
class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        self.do_GET()
    def do_GET(self):
        path=urlparse(self.path).path
        status=200
        if path.endswith('/auth/sign-in'):
            today['pendingOpenShiftClaims']=1
            body={'apiVersion':1,'state':'signed_in','token':'A'*43,'expiresAt':'2035-12-19T10:00:00Z','employee':owner['employee']}
        elif path.endswith('/owner/me'): body=owner
        elif path.endswith('/owner/today'): body=today
        elif path.endswith('/owner/requests'): body=requests
        elif path.endswith('/owner/notifications'):
            body={'apiVersion':1,'state':'opened','destination':{'screen':'home'}} if self.command=='POST' else {
                'apiVersion':1,'state':'ready','timeZone':'America/Puerto_Rico','complete':True,'unread':1,
                'items':[{'id':'claim-notice','kind':'OPEN_SHIFT_CLAIM','type':'OPEN_SHIFT_CLAIM','at':'2026-12-08T17:00:00Z',
                'read':False,'action':'available','outcome':None,'names':['Sofía Marrero'],'count':None,'subject':None}]}
        elif path.endswith('/owner/open-shifts'):
            body=board
            today['pendingOpenShiftClaims']=0 # Another fictional Owner publishes while this board is open.
        else: status,body=404,{'apiVersion':1,'state':'not_found'}
        data=json.dumps(body).encode()
        self.send_response(status);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data)
if __name__=='__main__':
    import sys
    ThreadingHTTPServer(('127.0.0.1',int(sys.argv[1])),Handler).serve_forever()
