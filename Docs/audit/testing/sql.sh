#!/bin/bash
# local-only: query the isolated audit DB. usage: ./sql.sh "select ..."
cd "$(dirname "$0")/../../../server" && set -a && . ./.env.audit && set +a
MYSQL_PWD="$DB_PASSWORD" "/c/Program Files/MySQL/MySQL Server 8.0/bin/mysql" -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" -e "$1"
