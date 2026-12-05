#!/bin/sh
set -e

if [ "$1" = "zainsaham-server" ] && [ ! -f data/.setup-done ]; then
	zainsaham-seed
	touch data/.setup-done
fi

exec "$@"
