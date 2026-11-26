"""Local-only fault injection for built assets. Does not modify the distribution."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlsplit
import mimetypes
import re

DIST = Path(__file__).resolve().parents[1] / 'dist'
PREFIX = re.compile(r'^/(normal|denied|quota|broken|chunk-fail)/nested/game/(.*)$')

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        match = PREFIX.match(urlsplit(self.path).path)
        if not match:
            self.send_error(404)
            return
        mode, relative = match.groups()
        path = (DIST / (relative or 'index.html')).resolve()
        if not path.is_relative_to(DIST) or not path.is_file():
            self.send_error(404)
            return
        if mode == 'chunk-fail' and path.name.startswith('GamePage-'):
            self.send_error(503, 'Injected game chunk failure')
            return
        data = path.read_bytes()
        if path.name == 'index.html':
            html = data.decode('utf-8')
            if mode == 'denied':
                html = html.replace('<head>', '''<head><script>
Object.defineProperty(window,'localStorage',{get:function(){throw new DOMException('Test storage denied','SecurityError')}});
Object.defineProperty(window,'caches',{value:{open:function(){return Promise.reject(new Error('Test cache denied'))}}});
</script>''')
            if mode == 'quota':
                html = html.replace('<head>', '''<head><script>
Storage.prototype.setItem=function(){throw new DOMException('Test storage full','QuotaExceededError')};
</script>''')
            if mode == 'broken':
                html = re.sub(r'src="\./assets/index-[^" ]+\.js"', 'src="./assets/missing-entry.js"', html)
            data = html.encode('utf-8')
        self.send_response(200)
        mime = 'text/javascript' if path.suffix == '.js' else mimetypes.guess_type(path.name)[0] or 'application/octet-stream'
        self.send_header('Content-Type', mime)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        if args and str(args[1]) not in ('200',):
            super().log_message(format, *args)

print('Compatibility test server: http://127.0.0.1:8766/normal/nested/game/index.html', flush=True)
ThreadingHTTPServer(('127.0.0.1', 8766), Handler).serve_forever()
