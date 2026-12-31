#!/bin/sh
set -eu

script_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$script_dir"
exec "$script_dir/GrooveSketch" \
  --urls "http://127.0.0.1:5080" \
  --LocalApp:OpenBrowserOnStart=true
