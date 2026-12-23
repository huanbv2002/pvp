from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs, unquote
import json, struct
HERE=Path(__file__).resolve().parent
DATA=HERE.parent/"export-br2-eu"
MANIFEST=json.loads((DATA/"manifest.json").read_text(encoding="utf-8"))
CHARS={c["code"] for c in MANIFEST["characters"]}
STAGES={s["code"] for s in MANIFEST["stages"]}
class HybridServer(ThreadingHTTPServer):
    request_queue_size = 128

class Handler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 30
    def end_headers(self):
        self.send_header("Cache-Control","no-cache")
        super().end_headers()
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(HERE/"web"),**kw)
    def do_GET(self):
        u=urlsplit(self.path)
        if u.path=="/manifest.json":
            self.send_bytes((DATA/"manifest.json").read_bytes(),"application/json");return
        if u.path.startswith("/data/"):
            target=(DATA/unquote(u.path[6:])).resolve()
            if not target.is_relative_to(DATA.resolve()) or not target.is_file(): self.send_error(404);return
            self.send_bytes(target.read_bytes(),"application/octet-stream");return
        if u.path=="/bundle":
            q=parse_qs(u.query); kind=q.get("kind",[""])[0]
            if kind=="core":
                paths=[DATA/"manifest.json",*(DATA/"engine").rglob("*")]
            elif kind=="scene":
                chars=q.get("chars",[""])[0].split(","); stage=q.get("stage",[""])[0]
                if len(chars)!=2 or any(c not in CHARS for c in chars) or stage not in STAGES:
                    self.send_error(400);return
                paths=[DATA/"characters"/(c+"_1P_"+form+".glb") for c in set(chars) for form in ("human","beast")]
                paths += [f for f in (DATA/"stages").glob(stage+"*.glb") if f.name==stage+".glb" or f.name.startswith(stage+"_")]
            else: self.send_error(400);return
            chunks=[struct.pack("<I",sum(f.is_file() for f in paths))]
            for f in paths:
                if not f.is_file():continue
                name=f.relative_to(DATA).as_posix().encode(); b=f.read_bytes()
                chunks.extend([struct.pack("<II",len(name),len(b)),name,b])
            self.send_bytes(b"".join(chunks),"application/octet-stream");return
        super().do_GET()
    def send_bytes(self,b,typ):
        self.send_response(200);self.send_header("Content-Type",typ)
        self.send_header("Content-Length",str(len(b)));self.end_headers();self.wfile.write(b)
if __name__=="__main__":
    print("http://localhost:8087/",flush=True)
    HybridServer(("127.0.0.1",8087),Handler).serve_forever()
