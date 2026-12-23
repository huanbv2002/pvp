from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, unquote

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / "export-br2-eu"

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(HERE), **kwargs)

    def translate_path(self, path):
        route = unquote(urlsplit(path).path)
        if route.startswith("/assets/"):
            target = (ASSETS / route[len("/assets/"):]).resolve()
            if not target.is_relative_to(ASSETS.resolve()):
                return str(HERE / "__not_found__")
            return str(target)
        return super().translate_path(path)

if __name__ == "__main__":
    print("Preview: http://localhost:8085/", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8085), Handler).serve_forever()
