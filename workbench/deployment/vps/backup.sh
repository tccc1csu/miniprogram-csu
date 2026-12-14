#!/bin/bash
set -eu
umask 077
directory=/var/lib/workbench/backups
filename="$directory/workbench-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --host=/var/run/postgresql --username=workbench --format=custom --file="$filename.partial" workbench_preview
pg_restore --list "$filename.partial" >/dev/null
mv "$filename.partial" "$filename"
sha256sum "$filename" > "$filename.sha256"
find "$directory" -maxdepth 1 -type f -name 'workbench-*.dump*' -mtime +14 -delete
