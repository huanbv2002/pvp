from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / 'export-br2-eu'

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def translate_path(self, path):
        url = unquote(urlsplit(path).path)
        if url.startswith('/assets/'):
            target = (ASSETS / url[8:]).resolve()
            if not target.is_relative_to(ASSETS.resolve()):
                return str(HERE / '__missing__')
            return str(target)
        return super().translate_path(path)

if __name__ == '__main__':
    print('Game: http://localhost:8086/', flush=True)
    ThreadingHTTPServer(('127.0.0.1', 8086), Handler).serve_forever()
