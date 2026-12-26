#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
rev=$(git rev-parse HEAD)
[[ -z $(git status --porcelain) && $(git ls-remote origin refs/heads/main | cut -f1) == "$rev" ]] || {
  echo 'Deploy from a clean checkout of origin/main' >&2; exit 1;
}
npm test
npm run build
git archive "$rev" | ssh -F ~/.config/oracle-ssh/config oracle-prod "sudo -n bash -ec '
  cd /opt/local-fun
  exec 9>release.lock
  flock -n 9
  src=\$(mktemp -d /opt/local-fun/build.XXXXXXXX)
  tar -xf - -C \"\$src\"
  bash \"\$src/deploy/activate.sh\" $rev
  rm -rf \"\$src\"
'"
