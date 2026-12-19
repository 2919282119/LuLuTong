"""本地 AI 服务（端口 8765，仅监听 127.0.0.1）：
- POST /api/asr      语音识别（SenseVoiceSmall + FunASR）
- POST /api/decision 阿里云 decision model 任务分类 + 枚举槽位抽取
"""
import json
import os
import re
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import decision_service

MODEL_DIR = "C:/Users/afly/.cache/modelscope/models/iic--SenseVoiceSmall/snapshots/master"
TAG_RE = re.compile(r"<\|[^|]*\|>")

model = None


def load_model():
    global model
    from funasr import AutoModel
    import torch

    device = "cuda:0" if torch.cuda.is_available() else "cpu"
    model = AutoModel(model=MODEL_DIR, device=device, disable_update=True, disable_log=True)
    print(f"模型已加载到 {device}", flush=True)


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/asr/health":
            self._json(200, {"ok": model is not None})
        else:
            self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path == "/api/asr":
            self._handle_asr()
        elif self.path == "/api/decision":
            self._handle_decision()
        else:
            self._json(404, {"error": "not found"})

    def _handle_asr(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            data = self.rfile.read(length)
            if not data:
                self._json(400, {"error": "empty audio"})
                return
            tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
            tmp.write(data)
            tmp.close()
            try:
                res = model.generate(input=tmp.name, language="auto", use_itn=True)
                text = TAG_RE.sub("", res[0]["text"]).strip()
            finally:
                os.unlink(tmp.name)
            self._json(200, {"text": text})
        except Exception as e:  # noqa: BLE001
            self._json(500, {"error": str(e)})

    def _handle_decision(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            body = json.loads(self.rfile.read(length) or b"{}")
            self._json(200, decision_service.decide(body))
        except Exception as e:  # noqa: BLE001
            self._json(200, {"ok": False, "error": str(e)})

    def log_message(self, fmt, *args):
        print("[asr]", fmt % args, flush=True)


if __name__ == "__main__":
    print("正在加载 SenseVoiceSmall（约 15 秒）...", flush=True)
    load_model()
    print("ASR 服务就绪：http://127.0.0.1:8765", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
