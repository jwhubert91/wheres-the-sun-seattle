#!/usr/bin/env bash
# Run once from this checkout. Private key material stays out of the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
app=jwhubert91/wheres-the-sun-seattle
site=jwhubert91/james-hubert-dot-xyz
export GH_HOST=github.com
gh auth status --hostname github.com >/dev/null 2>&1 ||
  gh auth login --hostname github.com --web --git-protocol https --skip-ssh-key
for repo in "$site" "$app"; do
  [[ "$(gh api "repos/$repo" --jq .permissions.admin)" == true ]] || {
    echo "GitHub admin access required for $repo" >&2
    exit 1
  }
done
git pull --ff-only origin main
secrets=$(gh secret list -R "$app" --json name --jq '.[].name')
if ! grep -qx SUN_SITE_DEPLOY_KEY <<< "$secrets"; then
  umask 077
  dir=$(mktemp -d)
  trap 'rm -f "$dir/key" "$dir/key.pub"; rmdir "$dir"' EXIT
  ssh-keygen -q -t ed25519 -N '' -f "$dir/key" -C "$app"
  id=$(gh api "repos/$site/keys" -f title="Seattle sun finder deployment" \
    -f key="$(cat "$dir/key.pub")" -F read_only=false --jq .id)
  if ! gh secret set SUN_SITE_DEPLOY_KEY -R "$app" < "$dir/key"; then
    gh api -X DELETE "repos/$site/keys/$id"
    exit 1
  fi
fi
gh workflow run publish.yml -R "$app" --ref main
echo "Check the deployment at https://github.com/$app/actions/workflows/publish.yml"
