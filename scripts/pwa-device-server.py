"""Serve the isolated Android fixture on loopback. Run beside monster-rpg-ver8/.
No analytics, tokens, messages or game saves are written by this server.
"""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent
PORT = 8765
# IDs only, in memory, no production service.
seen = {'feedback': set(), 'events': set(), 'claimed': set()}

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.webm':'video/webm', '.m4a':'audio/mp4', '.webmanifest':'application/manifest+json'}
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(ROOT),**kwargs)
    def do_GET(self):
        if self.path == '/device-results':
            return self.reply({k:len(v) for k,v in seen.items()})
        super().do_GET()
    def reply(self, data):
        body=json.dumps(data).encode()
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def do_POST(self):
        n=int(self.headers.get('Content-Length','0'))
        if n<0 or n>131072:
            return self.send_error(413)
        try:
            b=json.loads(self.rfile.read(n))
            if self.path=='/api/feedback':
                seen['feedback'].add(b['id'])
                return self.reply({'accepted':1})
            if self.path=='/api/events':
                seen['events'].update(e['id'] for e in b['events'])
                return self.reply({'accepted':len(b['events'])})
            if self.path=='/api/gifts/pending':
                return self.reply({'gifts':[]})
            if self.path=='/api/gifts/claimed':
                seen['claimed'].add(b['requestId'])
                return self.reply({'ok':True})
        except (ValueError, KeyError, TypeError):
            return self.send_error(400)
        self.send_error(404)

if __name__=='__main__':
    f=ROOT/'monster-rpg-ver8/js/feedback.js'
    if not f.is_file() or "const ENDPOINT='/api/feedback'" not in f.read_text():
        raise SystemExit('Use only the unpacked device fixture.')
    print(f'Android Chrome: http://localhost:{PORT}/monster-rpg-ver8/', flush=True)
    ThreadingHTTPServer(('127.0.0.1',PORT),Handler).serve_forever()
