#!/usr/bin/env python3
"""Prune unreferenced plugin .mdp packages in Cloudflare R2 after publishing index.json."""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import hmac
import json
import os
import posixpath
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

DEFAULT_ENDPOINT = "https://f89ce9ab40a8617053dbcbb255991ea3.r2.cloudflarestorage.com"
MDP_RE = re.compile(r"^[A-Za-z0-9._-]+-[0-9]+\.[0-9]+\.[0-9]+\.mdp$")


def load_r2_env() -> None:
    if os.environ.get("AWS_ACCESS_KEY_ID") and os.environ.get("AWS_SECRET_ACCESS_KEY"):
        return
    env_path = os.environ.get("ALMAGO_R2_ENV") or os.path.expanduser("~/.config/alma/secrets/r2-almago.env")
    if not os.path.isfile(env_path):
        return
    with open(env_path, "r", encoding="utf-8") as fh:
        for raw in fh:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[len("export ") :].strip()
            if "=" not in line:
                continue
            k, v = line.split("=", 1)
            k, v = k.strip(), v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
                v = v[1:-1]
            if k and not os.environ.get(k):
                os.environ[k] = v


def s3_quote(text: str, safe: str = "") -> str:
    return urllib.parse.quote(text, safe="-._~" + safe)


def sign_request(
    method: str,
    endpoint: str,
    bucket: str,
    key: str,
    query: dict[str, str],
    access_key: str,
    secret_key: str,
    region: str = "auto",
) -> urllib.request.Request:
    parsed = urllib.parse.urlparse(endpoint)
    uri = "/" + s3_quote(bucket)
    if key:
        uri += "/" + s3_quote(key, safe="/")
    canon_q = "&".join(f"{s3_quote(k)}={s3_quote(v)}" for k, v in sorted(query.items()))
    url = f"{parsed.scheme}://{parsed.netloc}{uri}" + (f"?{canon_q}" if canon_q else "")

    now = dt.datetime.now(dt.timezone.utc)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    payload_hash = hashlib.sha256(b"").hexdigest()

    canon_headers = f"host:{parsed.netloc}\nx-amz-content-sha256:{payload_hash}\nx-amz-date:{amz_date}\n"
    signed_headers = "host;x-amz-content-sha256;x-amz-date"
    canon_req = "\n".join([method, uri, canon_q, canon_headers, signed_headers, payload_hash])

    scope = f"{date_stamp}/{region}/s3/aws4_request"
    sts = "\n".join(["AWS4-HMAC-SHA256", amz_date, scope, hashlib.sha256(canon_req.encode()).hexdigest()])

    def h(k: bytes, msg: str) -> bytes:
        return hmac.new(k, msg.encode("utf-8"), hashlib.sha256).digest()

    signing_key = h(h(h(h(("AWS4" + secret_key).encode("utf-8"), date_stamp), region), "s3"), "aws4_request")
    sig = hmac.new(signing_key, sts.encode("utf-8"), hashlib.sha256).hexdigest()
    auth = f"AWS4-HMAC-SHA256 Credential={access_key}/{scope}, SignedHeaders={signed_headers}, Signature={sig}"

    req = urllib.request.Request(url, method=method)
    req.add_header("X-Amz-Date", amz_date)
    req.add_header("X-Amz-Content-Sha256", payload_hash)
    req.add_header("Authorization", auth)
    return req


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--bucket", default=os.environ.get("R2_BUCKET", "almago-releases"))
    ap.add_argument("--prefix", default=os.environ.get("R2_PREFIX", "mydouyin/plugins"))
    ap.add_argument("--endpoint", default=os.environ.get("R2_S3_ENDPOINT", DEFAULT_ENDPOINT))
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    load_r2_env()
    ak = os.environ.get("AWS_ACCESS_KEY_ID", "")
    sk = os.environ.get("AWS_SECRET_ACCESS_KEY", "")
    if not ak or not sk:
        if args.dry_run:
            print("[dry-run] skipping R2 prune preview (no AWS_ACCESS_KEY_ID/AWS_SECRET_ACCESS_KEY)", file=sys.stderr)
            return 0
        print("prune-r2: missing AWS_ACCESS_KEY_ID or AWS_SECRET_ACCESS_KEY", file=sys.stderr)
        return 1

    pfx = args.prefix.strip("/")
    index_key = f"{pfx}/index.json" if pfx else "index.json"
    dist_prefix = f"{pfx}/dist/" if pfx else "dist/"

    with urllib.request.urlopen(sign_request("GET", args.endpoint, args.bucket, index_key, {}, ak, sk), timeout=30) as resp:
        idx = json.loads(resp.read().decode("utf-8"))

    plugins = idx.get("plugins") or []
    if not plugins:
        print("prune-r2: index.json lists no plugins; refusing to prune", file=sys.stderr)
        return 1

    objects: dict[str, int] = {}
    token = ""
    while True:
        q = {"list-type": "2", "prefix": dist_prefix, "delimiter": "/"}
        if token:
            q["continuation-token"] = token
        with urllib.request.urlopen(sign_request("GET", args.endpoint, args.bucket, "", q, ak, sk), timeout=30) as resp:
            root = ET.fromstring(resp.read().decode("utf-8"))
        ns = {"s3": root.tag.split("}")[0].strip("{")} if "}" in root.tag else {}
        for item in (root.findall("s3:Contents", ns) if ns else root.findall("Contents")):
            k = (item.find("s3:Key", ns) if ns else item.find("Key")).text or ""
            sz = int((item.find("s3:Size", ns) if ns else item.find("Size")).text or "0")
            objects[k] = sz
        trunc = (root.find("s3:IsTruncated", ns) if ns else root.find("IsTruncated"))
        if trunc is not None and trunc.text == "true":
            nxt = root.find("s3:NextContinuationToken", ns) if ns else root.find("NextContinuationToken")
            token = (nxt.text or "") if nxt is not None else ""
            if not token:
                break
        else:
            break

    keep: set[str] = set()
    for p in plugins:
        dl = p.get("downloadUrl") or ""
        base = posixpath.basename(urllib.parse.urlparse(dl).path)
        full = dist_prefix + base
        if full not in objects:
            print(f"prune-r2: index.json references missing {full}; refusing to prune", file=sys.stderr)
            return 1
        keep.add(full)

    deleted = 0
    freed = 0
    for key in sorted(objects):
        base = key[len(dist_prefix) :]
        if "/" in base or not MDP_RE.match(base) or key in keep:
            continue
        if args.dry_run:
            print(f"[dry-run] delete {args.bucket}/{key} ({objects[key] / 1024:.1f} KiB)")
        else:
            with urllib.request.urlopen(sign_request("DELETE", args.endpoint, args.bucket, key, {}, ak, sk), timeout=30):
                pass
            print(f"deleted {args.bucket}/{key} ({objects[key] / 1024:.1f} KiB)")
        deleted += 1
        freed += objects[key]

    print(f"prune-r2: deleted {deleted} old plugin package(s) ({freed / 1024:.1f} KiB), kept {len(keep)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
