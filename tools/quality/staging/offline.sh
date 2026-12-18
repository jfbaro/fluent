#!/bin/sh
# Create an isolated loopback network, then drop back to the CI user before running the tool.
set -eu
sudo unshare --net -- sh -ec '
  ip link set lo up
  user=$1
  shift
  exec runuser -u "$user" -- "$@"
' sh "$(id -un)" "$@"
