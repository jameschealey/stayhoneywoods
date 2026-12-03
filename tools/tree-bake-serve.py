# A helper for tools/tree-bake.html: serves the folder it is in, to this computer only, and saves
# whatever the page sends to /out/NAME into the out/ folder. Run it as: python3 tree-bake-serve.py 8791
import http.server, os, re, sys
ROOT = os.path.dirname(os.path.abspath(__file__))
os.makedirs(os.path.join(ROOT, 'out'), exist_ok=True)
class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def do_POST(self):
        name = self.path.rsplit('/', 1)[-1]
        if not self.path.startswith('/out/') or not re.fullmatch(r'[A-Za-z0-9_.-]+', name):
            self.send_error(400); return
        data = self.rfile.read(int(self.headers['Content-Length']))
        with open(os.path.join(ROOT, 'out', name), 'wb') as f: f.write(data)
        self.send_response(200); self.send_header('Content-Length', '2'); self.end_headers(); self.wfile.write(b'ok')
    def log_message(self, *a): pass
class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256       # a page asks for dozens of files at once
Server(('127.0.0.1', int(sys.argv[1])), Handler).serve_forever()
