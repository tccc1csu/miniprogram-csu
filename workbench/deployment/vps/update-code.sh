#!/bin/bash
# Compatible code-only release; never imports or resets a database.
set -eu
umask 077
cd /home/admin
sha256sum -c workbench-release.tgz.sha256
test -f /etc/workbench/workbench.env
previous=$(readlink -f /opt/workbench/current)
release="/opt/workbench/releases/$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 755 "$release"
tar --no-same-owner -xzf workbench-release.tgz -C "$release"
chmod -R a+rX "$release"
cd "$release"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
chmod -R a+rX node_modules
ln -sfn "$release" /opt/workbench/current
systemctl restart workbench
for attempt in $(seq 1 15); do
 if curl --fail --silent http://127.0.0.1:3001/api/v1/health; then printf '\n'; exit 0; fi
 sleep 1
done
# This rollback is only suitable for releases without incompatible schema changes.
ln -sfn "$previous" /opt/workbench/current
systemctl restart workbench
echo 'New release failed readiness; previous code restored.' >&2
exit 1
