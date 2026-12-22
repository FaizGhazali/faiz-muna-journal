"""The family's OneDrive, kept connected on a private server (Modal, CPU only, within the free monthly credit).

Built 18 Dec 2026 on request ("Build the Modal server"): Microsoft ends a sign-in made inside a web page after 24 hours,
so the phones kept asking to reconnect, and only a phone signed in to the same Microsoft account could see the photos.
Here the household connects ONE OneDrive once; this server keeps its refresh token (encrypted) and renews it itself,
so it stays connected for as long as it's used at least once every 90 days (Microsoft's rolling limit). Both people
then see every Dearly photo while signed in to the journal, with no Microsoft sign-in on their phones.

  * Every request needs the family's Firebase sign-in (same check as receipt_reader.py), except /callback, which is
    Microsoft sending the browser back and is tied to a one-time state made by a signed-in request.
  * Scope Files.ReadWrite.AppFolder: only OneDrive › Apps › Our Journal, nothing else in that OneDrive.
  * Reads and writes are limited to the Dearly folder in it. Uploads are recorded with who made them, and only that
    person can rename (the photo label) or delete them (a file from before this server, with no record, can be deleted by either of you).
  * Photos pass through and are never stored here. Logs say only what kind of request it was.
  * The token key (and a Microsoft client secret, if one is used) live only in the Modal secret "onedrive".
    Never in the app or repo.
  * Whoever owns the connected OneDrive can see the files there (the app says so).

Setup (docs/onedrive-setup.md, "The family server"):
    modal secret create onedrive TOKEN_KEY=<long random text>          # optional MS_CLIENT_SECRET=<from Microsoft Entra>
    # Entra › the app › Authentication › Add a platform › Mobile and desktop applications › redirect URI
    #   https://<the deployed address>/callback     (a public client: no secret, so nothing expires)
    modal deploy modal/onedrive_drive.py                               # its address goes in DRIVE_URL (public/shell/drive.js)
"""
import base64
import hashlib
import html
import json
import os
import re
import secrets
import time
import urllib.parse

import modal

FIREBASE_PROJECT = "faiz-muna-journal-c43ab"
FAMILY = {  # uid → person id (firestore.rules); the old shared login only reads the journal, so it's not here
    "anhTfDbP4NS3efUYf1VnBTuXVTy2": "p1",
    "EeSDAXmlrtYRKL2uN3ANhXp9W6s1": "p2",
}
ORIGINS = [
    "https://faiz-muna-journal-c43ab.web.app",
    "https://faiz-muna-journal-c43ab.firebaseapp.com",
    "http://localhost:5000",
]
CLIENT_ID = "74f1dd19-aec4-4814-a0a6-3122cd8dd330"  # the same Entra app as public/shell/onedrive.js
AUTH = "https://login.microsoftonline.com/common/oauth2/v2.0"
GRAPH = "https://graph.microsoft.com/v1.0/me/drive"
# Where Microsoft sends the browser back. Written out, not worked out from the request, because it must be exactly the
# address registered in Entra (docs/onedrive-setup.md). If the server's address ever changes, change both.
CALLBACK = "https://faizghazali21--journal-onedrive-web.us-east.modal.run/callback"
SCOPE = "Files.ReadWrite.AppFolder offline_access"
FOLDER = "Dearly"                 # everything this server reads or writes sits under Apps/Our Journal/Dearly
PATH_OK = re.compile(r"^Dearly/[\w\- ./]{1,200}\.jpe?g$")
NAME_OK = re.compile(r"^[\w\- .]{1,120}\.jpe?g$")  # a new file name (no folders)
ITEM_OK = re.compile(r"^[\w!\-.]{4,120}$")
MAX_BYTES = 12_000_000            # one photo (the app sends ~1600 px JPEGs of a few hundred KB)
SIMPLE_MAX = 4_000_000            # Graph's limit for a one-shot upload
STATE_TTL = 600                   # seconds to finish Microsoft's sign-in

app = modal.App("journal-onedrive")
image = modal.Image.debian_slim(python_version="3.12").pip_install("fastapi[standard]", "requests", "google-auth", "cryptography")
store = modal.Dict.from_name("journal-onedrive", create_if_missing=True)


# ---------- pure helpers (tested in modal/onedrive_drive_test.py) ----------
def fernet_key(text: str) -> bytes:
    """Any long secret text → a Fernet key (32 bytes, url-safe base64)."""
    return base64.urlsafe_b64encode(hashlib.sha256(text.encode()).digest())


def safe_back(back: str) -> str:
    """Only an in-app hash to go back to (never another site)."""
    return back if isinstance(back, str) and re.fullmatch(r"#[\w\-/]{0,80}", back) else "#diary/ai"


def return_url(origin: str, back: str, result: str) -> str:
    return f"{origin}/?drive={result}{safe_back(back)}"


def redirect_refused(page: str) -> bool:
    """Microsoft's "redirect_uri is not valid" page: CALLBACK isn't registered in Entra."""
    text = html.unescape(page or "")
    return bool(re.search(r"input parameter 'redirect_uri' is not valid", text)) or "AADSTS50011" in text


def under_folder(item: dict) -> bool:
    """An item inside Apps/<app>/Dearly (its parent path ends in or passes through /Dearly)."""
    parent = (item.get("parentReference") or {}).get("path", "")
    return f"/{FOLDER}" in urllib.parse.unquote(parent) and "file" in item


# ---------- the web app ----------
@app.function(image=image, secrets=[modal.Secret.from_name("onedrive")], max_containers=1, scaledown_window=120, timeout=120)
@modal.concurrent(max_inputs=8)
@modal.asgi_app()
def web():
    import requests
    from cryptography.fernet import Fernet, InvalidToken
    from fastapi import FastAPI, HTTPException, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import RedirectResponse, Response
    from google.auth.transport import requests as grequests
    from google.oauth2 import id_token
    from starlette.concurrency import run_in_threadpool

    api = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    api.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST", "PATCH", "DELETE"], allow_headers=["Authorization", "Content-Type"])
    google_req = grequests.Request()
    box = Fernet(fernet_key(os.environ["TOKEN_KEY"]))
    secret = os.environ.get("MS_CLIENT_SECRET", "")  # optional: without it the app is a public client (no secret to expire)
    cache = {"access": None, "until": 0}

    def who(request: Request) -> str:
        auth = request.headers.get("authorization", "")
        if not auth.startswith("Bearer "):
            raise HTTPException(401, "sign-in needed")
        try:
            info = id_token.verify_firebase_token(auth[7:], google_req, audience=FIREBASE_PROJECT)
        except Exception:
            raise HTTPException(401, "sign-in not valid")
        pid = FAMILY.get((info or {}).get("sub"))
        if not pid:
            raise HTTPException(403, "not this family")
        return pid

    def callback_refused(query: str) -> bool:
        """Asks Microsoft's personal-account sign-in whether it takes CALLBACK, before anyone is sent there (22 Dec 2026:
        it wasn't registered and the person was left on Microsoft's error page). Unsure = let them through."""
        try:
            r = requests.get(f"{AUTH.replace('/common/', '/consumers/')}/authorize?{query}", timeout=10,
                             headers={"User-Agent": "Mozilla/5.0", "Accept-Language": "en"})
            return redirect_refused(r.text)
        except requests.RequestException:
            return False

    # ---- the stored connection ----
    def connection():
        return store.get("conn")

    def token_from(params: dict) -> str:
        r = requests.post(f"{AUTH}/token", data={"client_id": CLIENT_ID, **({"client_secret": secret} if secret else {}), "scope": SCOPE, **params}, timeout=30)
        j = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
        if not r.ok or not j.get("access_token"):
            if params.get("grant_type") == "refresh_token" and j.get("error") in ("invalid_grant", "interaction_required"):
                store.pop("conn", None)  # Microsoft ended it (password change, revoked, 90 days unused): connect again
            print(f"token failed: {r.status_code} {j.get('error', '')}")
            raise HTTPException(409, "OneDrive needs connecting again")
        conn = connection() or {}
        refresh = j.get("refresh_token") or params.get("refresh_token")
        store["conn"] = {**conn, "enc": box.encrypt(refresh.encode()).decode(), "renewed": int(time.time())}
        cache["access"], cache["until"] = j["access_token"], time.time() + int(j.get("expires_in", 3600)) - 120
        return j["access_token"]

    def access() -> str:
        if cache["access"] and cache["until"] > time.time():
            return cache["access"]
        conn = connection()
        if not conn:
            raise HTTPException(409, "OneDrive isn't connected")
        try:
            refresh = box.decrypt(conn["enc"].encode()).decode()
        except (InvalidToken, KeyError):
            store.pop("conn", None)
            raise HTTPException(409, "OneDrive needs connecting again")
        return token_from({"grant_type": "refresh_token", "refresh_token": refresh})

    def graph(method: str, url: str, **kw):
        r = requests.request(method, url, headers={"Authorization": f"Bearer {access()}", **kw.pop("headers", {})}, timeout=60, **kw)
        if r.status_code == 401:  # the cached token ran out early: once more with a fresh one
            cache["access"] = None
            r = requests.request(method, url, headers={"Authorization": f"Bearer {access()}", **kw.pop("headers", {})}, timeout=60, **kw)
        return r

    def item_info(item: str) -> dict:
        if not ITEM_OK.match(item or ""):
            raise HTTPException(400, "bad item")
        seen = store.get(f"seen:{item}")
        if seen:
            return seen
        r = graph("GET", f"{GRAPH}/items/{urllib.parse.quote(item)}?select=id,name,size,file,parentReference")
        if r.status_code == 404:
            raise HTTPException(404, "not in this OneDrive")
        if not r.ok:
            raise HTTPException(502, "OneDrive said no")
        info = r.json()
        if not under_folder(info):
            raise HTTPException(403, "not a Dearly photo")
        store[f"seen:{item}"] = {"id": info["id"], "parentReference": info.get("parentReference"), "file": True}
        return info

    # ---- routes ----
    @api.get("/status")
    def status(request: Request):
        who(request)
        conn = connection()
        return {"configured": True, "connected": bool(conn), "since": (conn or {}).get("since"), "by": (conn or {}).get("by")}

    @api.post("/connect")
    async def connect(request: Request):
        pid = who(request)
        body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
        origin = request.headers.get("origin", "")
        if origin not in ORIGINS:
            raise HTTPException(403, "unknown app address")
        state, verifier = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        q = urllib.parse.urlencode({"client_id": CLIENT_ID, "response_type": "code", "redirect_uri": CALLBACK, "scope": SCOPE,
                                    "state": state, "code_challenge": challenge, "code_challenge_method": "S256", "prompt": "select_account"})
        if await run_in_threadpool(callback_refused, q):
            print("connect refused: CALLBACK isn't registered in Entra")
            raise HTTPException(503, "OneDrive isn't set up with Microsoft yet: the photo server's address needs adding in Microsoft Entra. New photos wait safely on this phone.")
        store[f"state:{state}"] = {"pid": pid, "verifier": verifier, "origin": origin, "back": safe_back(body.get("back", "")), "exp": time.time() + STATE_TTL}
        print(f"connect started by {pid}")
        return {"url": f"{AUTH}/authorize?{q}"}

    @api.get("/callback")
    def callback(request: Request):
        q = request.query_params
        st = store.pop(f"state:{q.get('state', '')}", None)
        if not st or st["exp"] < time.time():
            return Response("This sign-in link has expired. Go back to the journal and tap Connect again.", status_code=400, media_type="text/plain")
        if q.get("error") or not q.get("code"):
            return RedirectResponse(return_url(st["origin"], st["back"], "cancelled"), 303)
        try:
            token_from({"grant_type": "authorization_code", "code": q["code"], "code_verifier": st["verifier"], "redirect_uri": CALLBACK})
        except HTTPException:
            return RedirectResponse(return_url(st["origin"], st["back"], "failed"), 303)
        store["conn"] = {**connection(), "since": int(time.time()), "by": st["pid"]}
        print(f"connected by {st['pid']}")
        return RedirectResponse(return_url(st["origin"], st["back"], "connected"), 303)

    @api.post("/disconnect")
    def disconnect(request: Request):
        pid = who(request)
        store.pop("conn", None)
        cache["access"] = None
        print(f"disconnected by {pid}")
        return {"ok": True}

    @api.post("/upload")
    async def upload(request: Request):
        pid = who(request)
        path = request.query_params.get("path", "")
        if not PATH_OK.match(path) or ".." in path:
            raise HTTPException(400, "bad path")
        data = await request.body()
        if not data or len(data) > MAX_BYTES:
            raise HTTPException(413, "photo too big")
        if not data.startswith(b"\xff\xd8"):
            raise HTTPException(400, "not a JPEG")

        def send():
            enc = "/".join(urllib.parse.quote(p) for p in path.split("/"))
            if len(data) <= SIMPLE_MAX:
                r = graph("PUT", f"{GRAPH}/special/approot:/{enc}:/content?@microsoft.graph.conflictBehavior=rename", data=data, headers={"Content-Type": "image/jpeg"})
            else:
                s = graph("POST", f"{GRAPH}/special/approot:/{enc}:/createUploadSession", json={"item": {"@microsoft.graph.conflictBehavior": "rename"}})
                if not s.ok:
                    return s
                url, chunk, r = s.json()["uploadUrl"], 10 * 320 * 1024, None
                for at in range(0, len(data), chunk):
                    end = min(at + chunk, len(data))
                    r = requests.put(url, data=data[at:end], headers={"Content-Range": f"bytes {at}-{end - 1}/{len(data)}"}, timeout=60)
                    if not r.ok:
                        break
            return r

        r = await run_in_threadpool(send)
        if r.status_code == 507:
            raise HTTPException(507, "OneDrive is full")
        if not r.ok:
            print(f"upload failed: {r.status_code}")
            raise HTTPException(502, "OneDrive said no")
        item = r.json()
        store[f"owner:{item['id']}"] = pid
        store[f"seen:{item['id']}"] = {"id": item["id"], "parentReference": item.get("parentReference"), "file": True}
        folder = path.rsplit("/", 1)[0]
        print(f"upload by {pid}")
        return {"id": item["id"], "name": item["name"], "path": f"{folder}/{item['name']}", "size": item.get("size", len(data))}

    def stream(url: str) -> Response:
        r = graph("GET", url, allow_redirects=True)
        if r.status_code == 404:
            raise HTTPException(404, "not there")
        if not r.ok:
            raise HTTPException(502, "OneDrive said no")
        return Response(r.content, media_type=r.headers.get("content-type", "image/jpeg"), headers={"Cache-Control": "private, max-age=86400"})

    @api.get("/thumb/{item}")
    async def thumb(item: str, request: Request):
        who(request)
        size = request.query_params.get("size", "large")
        if size not in ("small", "medium", "large"):
            raise HTTPException(400, "bad size")
        await run_in_threadpool(item_info, item)
        return await run_in_threadpool(stream, f"{GRAPH}/items/{urllib.parse.quote(item)}/thumbnails/0/{size}/content")

    @api.get("/content/{item}")
    async def content(item: str, request: Request):
        who(request)
        await run_in_threadpool(item_info, item)
        return await run_in_threadpool(stream, f"{GRAPH}/items/{urllib.parse.quote(item)}/content")

    @api.patch("/item/{item}")
    async def rename(item: str, request: Request):
        """A new name for a Dearly photo (the photo label, 18 Dec 2026). It stays in its folder."""
        pid = who(request)
        body = await request.json() if request.headers.get("content-type", "").startswith("application/json") else {}
        name = body.get("name", "")
        if not isinstance(name, str) or not NAME_OK.match(name) or ".." in name:
            raise HTTPException(400, "bad name")
        owner = store.get(f"owner:{item}")
        if owner and owner != pid:
            raise HTTPException(403, "only the person who added it")
        await run_in_threadpool(item_info, item)
        r = await run_in_threadpool(graph, "PATCH", f"{GRAPH}/items/{urllib.parse.quote(item)}?@microsoft.graph.conflictBehavior=rename", json={"name": name})
        if r.status_code == 404:
            raise HTTPException(404, "not there")
        if not r.ok:
            print(f"rename failed: {r.status_code}")
            raise HTTPException(502, "OneDrive said no")
        j = r.json()
        print(f"rename by {pid}")
        return {"id": j["id"], "name": j["name"]}

    @api.delete("/item/{item}")
    async def delete(item: str, request: Request):
        pid = who(request)
        owner = store.get(f"owner:{item}")
        if owner and owner != pid:
            raise HTTPException(403, "only the person who added it")
        try:
            await run_in_threadpool(item_info, item)
        except HTTPException as e:
            if e.status_code == 404:
                return {"ok": True}  # already gone
            raise
        r = await run_in_threadpool(graph, "DELETE", f"{GRAPH}/items/{urllib.parse.quote(item)}")
        if not r.ok and r.status_code != 404:
            raise HTTPException(502, "OneDrive said no")
        store.pop(f"owner:{item}", None)
        store.pop(f"seen:{item}", None)
        print(f"delete by {pid}")
        return {"ok": True}

    return api
