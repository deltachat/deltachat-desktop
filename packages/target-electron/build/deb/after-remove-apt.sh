
# Delta Chat apt repository, see after-install-apt.sh.
# The key is removed together with the package, so a repository entry created
# by the package is removed already on "remove", otherwise apt update would
# fail on the missing key. Removing the state lets a later install add it again.
# A manual setup is left alone.
dc_apt_cleanup() {
  # file written by after-install-apt.sh, contains created or existing
  DC_APT_STATE_FILE=/var/lib/deltachat-desktop/apt-repo
  case "$1" in
    remove | purge) ;;
    *) return 0 ;;
  esac
  if [ "$(cat "$DC_APT_STATE_FILE" 2>/dev/null)" = created ]; then
    rm -f /etc/apt/sources.list.d/deltachat-desktop.sources "$DC_APT_STATE_FILE"
  fi
  if [ "$1" = purge ]; then
    rm -f "$DC_APT_STATE_FILE"
    rmdir /var/lib/deltachat-desktop 2>/dev/null || true
  fi
}

dc_apt_cleanup "$@" || true
