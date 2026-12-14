#!/bin/bash
# Run as root on a clean Alibaba Cloud Linux 4 host. Does not expose public ports.
set -eu
dnf install -y nodejs nodejs-npm postgresql-server postgresql-contrib tar gzip openssl
id workbench >/dev/null 2>&1 || useradd --system --home-dir /var/lib/workbench --create-home --shell /sbin/nologin workbench
if [ ! -f /var/lib/pgsql/data/PG_VERSION ]; then
 postgresql-setup --initdb
 cat >> /var/lib/pgsql/data/postgresql.conf <<'CONF'
listen_addresses = '127.0.0.1'
max_connections = 25
shared_buffers = '128MB'
work_mem = '4MB'
maintenance_work_mem = '64MB'
password_encryption = 'scram-sha-256'
CONF
fi
systemctl enable --now postgresql
if ! runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_roles WHERE rolname='workbench'" | grep -q 1; then
 runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c 'CREATE ROLE workbench LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE'
fi
if ! runuser -u postgres -- psql -Atqc "SELECT 1 FROM pg_database WHERE datname='workbench_preview'" | grep -q 1; then
 runuser -u postgres -- createdb -O workbench workbench_preview
fi
install -d -m 755 /opt/workbench/releases
install -d -o workbench -g workbench -m 700 /var/lib/workbench/backups /var/lib/workbench/import
install -d -o root -g workbench -m 750 /etc/workbench
node --version
psql --version
systemctl is-active postgresql
