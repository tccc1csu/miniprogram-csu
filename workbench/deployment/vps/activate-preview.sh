#!/bin/bash
# Execute with sudo after uploading the verified release and private snapshot.
set -eu
umask 077
cd /home/admin
sha256sum -c workbench-release.tgz.sha256
release="/opt/workbench/releases/$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 755 "$release"
tar --no-same-owner -xzf workbench-release.tgz -C "$release"
chmod -R a+rX "$release"
cd "$release"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error
chmod -R a+rX node_modules
if [ ! -f /etc/workbench/workbench.env ]; then
 cp deployment/vps/preview.env.example /etc/workbench/workbench.env
 token=$(openssl rand -hex 32)
 sed -i "s/REPLACE_WITH_RANDOM_TOKEN/$token/" /etc/workbench/workbench.env
 chown root:workbench /etc/workbench/workbench.env
 chmod 640 /etc/workbench/workbench.env
fi
install -d -o workbench -g workbench -m 700 /var/lib/workbench/import/20261209
tar --no-same-owner -xzf /home/admin/workbench-snapshot.tgz -C /var/lib/workbench/import/20261209
chown -R workbench:workbench /var/lib/workbench/import/20261209
chmod -R go-rwx /var/lib/workbench/import/20261209
runuser -u workbench -- bash -c 'set -a; . /etc/workbench/workbench.env; set +a; exec node deployment/vps/restore.mjs /var/lib/workbench/import/20261209'
ln -sfn "$release" /opt/workbench/current
install -m 644 deployment/vps/workbench.service /etc/systemd/system/workbench.service
install -m 644 deployment/vps/workbench-backup.service /etc/systemd/system/workbench-backup.service
install -m 644 deployment/vps/workbench-backup.timer /etc/systemd/system/workbench-backup.timer
systemctl daemon-reload
systemctl enable --now workbench.service workbench-backup.timer
systemctl start workbench-backup.service
sleep 2
curl --fail --silent http://127.0.0.1:3001/api/v1/health
printf '\n'
ss -lnt
free -m
