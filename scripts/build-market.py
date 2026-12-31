#!/usr/bin/env python3
"""Deterministically package plugins/* into dist/*.mdp and generate index.json."""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

DEFAULT_BASE_URL = "https://raw.githubusercontent.com/margbug01/mydouyin-plugins/main"
R2_BASE_URL = "https://dl.imclawd.tech/mydouyin/plugins"
FIXED_ZIP_DT = (1980, 1, 1, 0, 0, 0)
EXCLUDED_FILES = {"market.json"}


def fail(msg: str) -> "NoReturn":
	print(f"build-market: {msg}", file=sys.stderr)
	sys.exit(1)


def read_json(path: Path) -> dict:
	try:
		return json.loads(path.read_text(encoding="utf-8"))
	except Exception as exc:
		fail(f"invalid JSON in {path}: {exc}")


SCHEMA_TYPES = {"object": dict, "array": list, "string": str, "boolean": bool, "integer": int, "number": (int, float)}
SCHEMA_NOTES = {"$schema", "$id", "$defs", "$comment", "title", "description"}


def schema_errors(value: object, schema: dict, root: dict, at: str = "") -> list[str]:
	"""Check value against the JSON Schema keywords manifest.schema.json uses."""
	where = at or "manifest"
	errors: list[str] = []
	for key, want in schema.items():
		if key in SCHEMA_NOTES:
			continue
		if key == "$ref":
			errors += schema_errors(value, root["$defs"][want.removeprefix("#/$defs/")], root, at)
		elif key == "type":
			# bool is an int in Python, but not in JSON.
			if not isinstance(value, SCHEMA_TYPES[want]) or (isinstance(value, bool) and want != "boolean"):
				return [f"{where}: want {want}, got {json.dumps(value, ensure_ascii=False)}"]
		elif key == "enum":
			if value not in want:
				errors.append(f"{where}: {json.dumps(value, ensure_ascii=False)} is not one of {', '.join(map(str, want))}")
		elif key == "required":
			if isinstance(value, dict):
				errors += [f"{where}: missing required field {name!r}" for name in want if name not in value]
		elif key == "properties":
			if isinstance(value, dict):
				for name in value.keys() & want.keys():
					errors += schema_errors(value[name], want[name], root, f"{at}.{name}" if at else name)
		elif key == "additionalProperties" and isinstance(want, bool):
			if isinstance(value, dict) and not want:
				errors += [f"{where}: unknown field {name!r}" for name in value if name not in schema.get("properties", {})]
		elif key == "items":
			if isinstance(value, list):
				for i, item in enumerate(value):
					errors += schema_errors(item, want, root, f"{at}[{i}]")
		elif key == "pattern":
			if isinstance(value, str) and not re.search(want, value):
				errors.append(f"{where}: {value!r} does not match {want}")
		elif key == "minLength":
			if isinstance(value, str) and len(value) < want:
				errors.append(f"{where}: want at least {want} character(s)")
		elif key in ("minimum", "maximum"):
			if isinstance(value, (int, float)) and (value < want if key == "minimum" else value > want):
				errors.append(f"{where}: {value} is outside the {key} {want}")
		else:
			fail(f"sdk/manifest.schema.json uses {key!r}, which schema_errors() does not check yet")
	return errors


def verify_with_binary(binary: Path, plugin_dirs: list[Path]) -> None:
	"""Run `mydouyin plugin verify` on each plugin, stopping at the first failure."""
	binary = binary.expanduser().resolve()
	if not binary.is_file():
		fail(f"--verify-bin: no such file: {binary}")
	# MyDouyin sets up its profile before it reads the command, so give it an
	# empty one instead of the user's.
	with tempfile.TemporaryDirectory(prefix="mydouyin-verify-") as home:
		env = dict(os.environ, MYGO_DEV="1")
		for key in ("HOME", "USERPROFILE", "AppData", "LocalAppData", "XDG_CONFIG_HOME", "XDG_CACHE_HOME"):
			env[key] = home
		for pdir in plugin_dirs:
			try:
				proc = subprocess.run(
					[str(binary), "plugin", "verify", str(pdir)],
					env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
					encoding="utf-8", errors="replace", timeout=120,
				)
			except (OSError, subprocess.TimeoutExpired) as exc:
				fail(f"{pdir.name}: plugin verify did not finish: {exc}")
			lines = proc.stdout.splitlines()
			if proc.returncode != 0 or f"PASS {pdir.name}" not in lines:
				fail(f"{pdir.name}: plugin verify failed (exit {proc.returncode})\n{proc.stdout}")
			print(f"VERIFIED {pdir.name}", flush=True)
			for line in lines:
				if "[WARN]" in line:
					print(line, flush=True)


def verify_icon_assets(pdir: Path, manifest: dict) -> None:
	svg_rel = str(manifest.get("icon", "")).strip()
	if svg_rel:
		svg_path = pdir / svg_rel
		if not svg_path.is_file():
			fail(f"{pdir}: missing icon file {svg_rel}")
		svg_text = svg_path.read_text(encoding="utf-8")
		if "<text" in svg_text.lower():
			fail(f"{svg_path}: icon SVG must use vector paths, not <text>")

	png_rel = str(manifest.get("iconPng", "")).strip()
	if not png_rel:
		return
	png_path = pdir / png_rel
	if not png_path.is_file():
		fail(f"{pdir}: missing iconPng file {png_rel}")
	raw = png_path.read_bytes()
	if len(raw) < 33 or raw[:8] != b"\x89PNG\r\n\x1a\n":
		fail(f"{png_path}: not a valid PNG")
	pos = 8
	width = height = bit_depth = color_type = 0
	idat_parts: list[bytes] = []
	while pos + 12 <= len(raw):
		length, ctype = struct.unpack(">I4s", raw[pos:pos + 8])
		cdata = raw[pos + 8:pos + 8 + length]
		pos += 12 + length
		if ctype == b"IHDR" and len(cdata) >= 13:
			width, height, bit_depth, color_type = struct.unpack(">IIBB", cdata[:10])
		elif ctype == b"IDAT":
			idat_parts.append(cdata)
		elif ctype == b"IEND":
			break
	if width != 128 or height != 128:
		fail(f"{png_path}: iconPng size is {width}x{height}, want 128x128")
	if bit_depth != 8 or color_type != 6:
		fail(f"{png_path}: iconPng must be 8-bit RGBA (got bit_depth={bit_depth}, color_type={color_type}); never export with qlmanage/sips")
	scanlines = zlib.decompress(b"".join(idat_parts))
	stride = 1 + width * 4
	if len(scanlines) < stride * height:
		fail(f"{png_path}: truncated PNG pixel data")

	def decode_row(row_idx: int, prev: bytes) -> bytes:
		off = row_idx * stride
		ftype = scanlines[off]
		src = scanlines[off + 1:off + stride]
		out = bytearray(width * 4)
		for i, b in enumerate(src):
			a = out[i - 4] if i >= 4 else 0
			u = prev[i] if prev else 0
			c = prev[i - 4] if (prev and i >= 4) else 0
			if ftype == 0:
				out[i] = b
			elif ftype == 1:
				out[i] = (b + a) & 0xFF
			elif ftype == 2:
				out[i] = (b + u) & 0xFF
			elif ftype == 3:
				out[i] = (b + ((a + u) >> 1)) & 0xFF
			elif ftype == 4:
				p = a + u - c
				pa, pb, pc = abs(p - a), abs(p - u), abs(p - c)
				pr = a if (pa <= pb and pa <= pc) else (u if pb <= pc else c)
				out[i] = (b + pr) & 0xFF
			else:
				fail(f"{png_path}: unsupported PNG filter {ftype}")
		return bytes(out)

	prev = b""
	rows: dict[int, bytes] = {}
	for y in range(height):
		prev = decode_row(y, prev)
		if y in (0, 4, height - 5, height - 1):
			rows[y] = prev
	for x, y in ((0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1), (4, 4), (width - 5, 4), (4, height - 5), (width - 5, height - 5)):
		alpha = rows[y][x * 4 + 3]
		if alpha != 0:
			fail(f"{png_path}: outer corner ({x},{y}) alpha={alpha}, want 0 (transparent rounded corner; never export with qlmanage/sips)")


def collect_plugin_files(pdir: Path) -> list[Path]:
	files: list[Path] = []
	for root, dirnames, filenames in os.walk(pdir):
		dirnames[:] = sorted(d for d in dirnames if not d.startswith("."))
		for name in sorted(filenames):
			if name.startswith(".") or name in EXCLUDED_FILES or name.endswith(".tmp"):
				continue
			files.append(Path(root) / name)
	files.sort(key=lambda p: p.relative_to(pdir).as_posix())
	return files


def build_mdp_bytes(plugin_id: str, pdir: Path) -> bytes:
	buf = io.BytesIO()
	with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
		for fpath in collect_plugin_files(pdir):
			rel = fpath.relative_to(pdir).as_posix()
			arcname = f"{plugin_id}/{rel}"
			info = zipfile.ZipInfo(filename=arcname, date_time=FIXED_ZIP_DT)
			info.compress_type = zipfile.ZIP_DEFLATED
			info.create_system = 3
			info.external_attr = 0o644 << 16
			zf.writestr(info, fpath.read_bytes())
	return buf.getvalue()


def write_atomic(path: Path, data: bytes) -> None:
	path.parent.mkdir(parents=True, exist_ok=True)
	tmp = path.with_name(f".{path.name}.tmp")
	tmp.write_bytes(data)
	tmp.replace(path)


def build_all(repo_root: Path, base_url: str, out_dir: Path, index_path: Path, check_only: bool, verify_bin: Path | None) -> None:
	plugins_root = repo_root / "plugins"
	if not plugins_root.is_dir():
		fail(f"missing plugins directory: {plugins_root}")

	base = base_url.rstrip("/")
	plugin_dirs = sorted(
		p for p in plugins_root.iterdir() if p.is_dir() and not p.name.startswith(".")
	)
	if not plugin_dirs:
		fail("no plugins found under plugins/")

	schema = read_json(repo_root / "sdk" / "manifest.schema.json")
	since = {
		str(f["name"]).strip(): str(f.get("since", "")).strip()
		for f in read_json(repo_root / "sdk" / "compat-matrix.json").get("features", [])
		if str(f.get("name", "")).strip()
	}
	expected_archives: dict[str, bytes] = {}
	market_items: list[dict] = []

	for pdir in plugin_dirs:
		manifest_path = pdir / "manifest.json"
		if not manifest_path.is_file():
			fail(f"missing manifest.json in {pdir}")
		manifest = read_json(manifest_path)
		errors = schema_errors(manifest, schema, schema)
		if errors:
			fail(f"{manifest_path} does not follow sdk/manifest.schema.json:\n  " + "\n  ".join(errors))

		pid = str(manifest.get("id", "")).strip()
		if not pid or pid != pdir.name:
			fail(f"{manifest_path}: id {pid!r} must match directory name {pdir.name!r}")
		version = str(manifest.get("version", "")).strip()
		if not version:
			fail(f"{manifest_path}: version is required")
		name = str(manifest.get("name", "")).strip()
		label = str(manifest.get("label", "")).strip()
		if not name or not label:
			fail(f"{manifest_path}: name and label are required")

		entry = str(manifest.get("entry", "plugin.ts")).strip() or "plugin.ts"
		if not (pdir / entry).is_file():
			fail(f"{pdir}: missing entry script {entry}")
		verify_icon_assets(pdir, manifest)

		meta: dict = {}
		meta_path = pdir / "market.json"
		if meta_path.is_file():
			meta = read_json(meta_path)

		mdp_name = f"{pid}-{version}.mdp"
		mdp_bytes = build_mdp_bytes(pid, pdir)
		sha256_hex = hashlib.sha256(mdp_bytes).hexdigest()
		expected_archives[mdp_name] = mdp_bytes

		item: dict = {
			"id": pid,
			"name": name,
			"label": label,
		}
		if meta.get("labelEn"):
			item["labelEn"] = str(meta["labelEn"]).strip()
		item["version"] = version
		if meta.get("author"):
			item["author"] = str(meta["author"]).strip()
		desc = str(meta.get("description", "")).strip()
		if not desc:
			fail(f"{pdir}: market.json description is required")
		item["description"] = desc
		if meta.get("descriptionEn"):
			item["descriptionEn"] = str(meta["descriptionEn"]).strip()
		item["group"] = str(manifest.get("group", "vod_drama")).strip() or "vod_drama"
		item["accentColor"] = str(manifest.get("accentColor", "#6366F1")).strip() or "#6366F1"
		caps = manifest.get("capabilities")
		if isinstance(caps, list) and caps:
			item["capabilities"] = [str(c).strip() for c in caps if str(c).strip()]
		reqs = manifest.get("requires")
		if isinstance(reqs, list):
			clean_reqs = [str(r).strip() for r in reqs if str(r).strip()]
			if clean_reqs:
				item["requires"] = clean_reqs
				versions = [since[r] for r in clean_reqs if since.get(r)]
				if versions:
					item["minAppVersion"] = max(versions, key=lambda v: [int(n) for n in v.lstrip("vV").split(".") if n.isdigit()])
		if isinstance(meta.get("tags"), list) and meta["tags"]:
			item["tags"] = [str(t).strip() for t in meta["tags"] if str(t).strip()]
		if isinstance(meta.get("tagsEn"), list) and meta["tagsEn"]:
			item["tagsEn"] = [str(t).strip() for t in meta["tagsEn"] if str(t).strip()]
		icon_png = str(manifest.get("iconPng", "")).strip()
		if icon_png:
			item["iconUrl"] = f"{base}/plugins/{pid}/{icon_png}"
		item["downloadUrl"] = f"{base}/dist/{mdp_name}"
		item["sha256"] = sha256_hex
		if bool(meta.get("official", False)):
			item["official"] = True

		market_items.append(item)

	if verify_bin:
		verify_with_binary(verify_bin, plugin_dirs)

	index_obj = {"plugins": market_items}
	index_bytes = (json.dumps(index_obj, ensure_ascii=False, indent=2) + "\n").encode("utf-8")

	if check_only:
		errors: list[str] = []
		if not index_path.is_file():
			errors.append(f"missing {index_path}")
		elif index_path.read_bytes() != index_bytes:
			errors.append(f"{index_path} is out of date; run: python3 scripts/build-market.py")

		actual_mdps = {
			p.name for p in out_dir.glob("*.mdp")
		} if out_dir.is_dir() else set()
		for name, data in expected_archives.items():
			target = out_dir / name
			if not target.is_file():
				errors.append(f"missing {target}; run: python3 scripts/build-market.py")
			elif target.read_bytes() != data:
				errors.append(f"{target} does not match source; run: python3 scripts/build-market.py")
		stale = sorted(actual_mdps - set(expected_archives.keys()))
		for name in stale:
			errors.append(f"stale archive {out_dir / name}; run: python3 scripts/build-market.py")

		if errors:
			for err in errors:
				print(f"build-market --check: {err}", file=sys.stderr)
			sys.exit(1)
		print(f"OK: verified {len(market_items)} plugin(s) and {index_path.name}")
		return

	out_dir.mkdir(parents=True, exist_ok=True)
	for existing in out_dir.glob("*.mdp"):
		if existing.name not in expected_archives:
			existing.unlink()
	for name, data in expected_archives.items():
		write_atomic(out_dir / name, data)
	write_atomic(index_path, index_bytes)

	for item in market_items:
		print(f"PACKAGED {item['id']} v{item['version']} -> dist/{item['id']}-{item['version']}.mdp (sha256={item['sha256'][:12]}...)")
	print(f"WROTE {index_path} ({len(market_items)} plugin(s))")


def main() -> None:
	repo_root = Path(__file__).resolve().parent.parent
	parser = argparse.ArgumentParser(description=__doc__)
	parser.add_argument(
		"--base-url",
		default=DEFAULT_BASE_URL,
		help=f"Base URL for downloadUrl and iconUrl (default: {DEFAULT_BASE_URL})",
	)
	parser.add_argument(
		"--r2",
		action="store_true",
		help=f"Shortcut for --base-url {R2_BASE_URL}",
	)
	parser.add_argument(
		"--dist-dir",
		default=str(repo_root / "dist"),
		help="Output directory for .mdp archives (default: ./dist)",
	)
	parser.add_argument(
		"--index",
		default=str(repo_root / "index.json"),
		help="Output path for MarketIndex JSON (default: ./index.json)",
	)
	parser.add_argument(
		"--check",
		action="store_true",
		help="Verify dist/*.mdp and index.json are up-to-date without writing files",
	)
	parser.add_argument(
		"--verify-bin",
		type=Path,
		metavar="MYDOUYIN",
		help="Also run `MYDOUYIN plugin verify` on every plugin with this mydouyin binary",
	)
	args = parser.parse_args()
	base_url = R2_BASE_URL if args.r2 else args.base_url
	build_all(
		repo_root=repo_root,
		base_url=base_url,
		out_dir=Path(args.dist_dir),
		index_path=Path(args.index),
		check_only=args.check,
		verify_bin=args.verify_bin,
	)


if __name__ == "__main__":
	main()
