"""Checks the pure helpers of onedrive_drive.py without Modal or the network:  python modal/onedrive_drive_test.py"""
import importlib.util
import pathlib
import sys
import types

# A stand-in `modal` so the module imports without the Modal client.
fake = types.ModuleType("modal")


class _Chain:
    def __getattr__(self, _):
        return self

    def __call__(self, *a, **k):
        return self if not (len(a) == 1 and callable(a[0]) and not k) else a[0]


fake.App = lambda *a, **k: _Chain()
fake.Image = _Chain()
fake.Dict = _Chain()
fake.Secret = _Chain()
fake.concurrent = lambda **k: (lambda f: f)
fake.asgi_app = lambda **k: (lambda f: f)
sys.modules["modal"] = fake

spec = importlib.util.spec_from_file_location("drive", pathlib.Path(__file__).with_name("onedrive_drive.py"))
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

assert len(d.fernet_key("any long text")) == 44
assert d.fernet_key("a") != d.fernet_key("b")
assert d.safe_back("#diary/ai") == "#diary/ai"
assert d.safe_back("https://evil.example") == "#diary/ai"
assert d.safe_back("#x\"><script>") == "#diary/ai"
assert d.return_url("https://faiz-muna-journal-c43ab.web.app", "#diary", "connected") == "https://faiz-muna-journal-c43ab.web.app/?drive=connected#diary"
assert d.PATH_OK.match("Dearly/2026/2026-12/2026-12-18 abC12.jpg")
assert not d.PATH_OK.match("Ledger/2026/x.jpg")
assert not d.PATH_OK.match("Dearly/x.png")
assert d.under_folder({"file": {}, "parentReference": {"path": "/drive/root:/Apps/Our%20Journal/Dearly/2026/2026-12"}})
assert not d.under_folder({"file": {}, "parentReference": {"path": "/drive/root:/Apps/Our%20Journal/Ledger/2026"}})
assert not d.under_folder({"parentReference": {"path": "/drive/root:/Apps/Our%20Journal/Dearly"}})  # a folder, not a file
assert d.ITEM_OK.match("01ABCDEF!123") and not d.ITEM_OK.match("../x")
assert d.NAME_OK.match("2026-12-18 zayn growth DjIFak4x.jpg")
assert d.NAME_OK.match("2026-12-18 Zayn é growth DjIFak4x.jpg")
assert not d.NAME_OK.match("../x.jpg") or ".." in "../x.jpg"
assert not d.NAME_OK.match("Dearly/x.jpg")
assert not d.NAME_OK.match("x.png")
assert d.redirect_refused("invalid_request: The provided value for the input parameter &#39;redirect_uri&#39; is not valid. The expected")
assert not d.redirect_refused("<title>Sign in to your Microsoft account</title>") and not d.redirect_refused("")
assert d.CALLBACK.startswith("https://") and d.CALLBACK.endswith("/callback")
print("onedrive_drive helpers: all checks passed")
