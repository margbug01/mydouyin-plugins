#!/bin/bash
set -euo pipefail

repo=$(cd "$(dirname "$0")/.." && pwd)
bucket=${R2_BUCKET:-almago-releases}
prefix=${R2_PREFIX:-mydouyin/plugins}
public_url=${R2_PUBLIC_URL:-https://dl.imclawd.tech/mydouyin/plugins}
dry_run=0

while [[ $# -gt 0 ]]; do
	case "$1" in
		--dry-run) dry_run=1 ;;
		-h|--help)
			cat <<'EOF'
Usage: scripts/publish-r2.sh [--dry-run]

Packages all plugins against R2_PUBLIC_URL and uploads immutable .mdp/icons
followed by no-cache index.json to Cloudflare R2 via wrangler.
EOF
			exit 0
			;;
		*)
			printf 'publish-r2: unknown argument: %s\n' "$1" >&2
			exit 1
			;;
	esac
	shift
done

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT

python3 "$repo/scripts/build-market.py" \
	--base-url "$public_url" \
	--dist-dir "$stage/dist" \
	--index "$stage/index.json"

put_obj() {
	local src=$1
	local key="$prefix/$2"
	local ct=$3
	local cc=$4
	if [[ $dry_run -eq 1 ]]; then
		printf '[dry-run] r2 put %s/%s <- %s (%s, %s)\n' "$bucket" "$key" "$src" "$ct" "$cc"
		return 0
	fi
	wrangler r2 object put "$bucket/$key" \
		--file "$src" \
		--content-type "$ct" \
		--cache-control "$cc" \
		--remote
}

for mdp in "$stage"/dist/*.mdp; do
	[[ -f "$mdp" ]] || continue
	put_obj "$mdp" "dist/$(basename "$mdp")" "application/zip" "public, max-age=31536000, immutable"
done

for icon in "$repo"/plugins/*/icon.png; do
	[[ -f "$icon" ]] || continue
	pid=$(basename "$(dirname "$icon")")
	put_obj "$icon" "plugins/$pid/icon.png" "image/png" "public, max-age=86400"
done

put_obj "$stage/index.json" "index.json" "application/json; charset=utf-8" "no-cache"
if [[ ${R2_PRUNE:-1} != 0 && -f "$repo/scripts/prune-r2.py" ]]; then
	prune_flags=(--bucket "$bucket" --prefix "$prefix")
	if [[ $dry_run -eq 1 ]]; then
		prune_flags+=(--dry-run)
	fi
	python3 "$repo/scripts/prune-r2.py" "${prune_flags[@]}"
fi
printf 'Published plugin market index to %s/index.json\n' "$public_url"
