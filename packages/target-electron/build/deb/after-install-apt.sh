
# Delta Chat apt repository (https://download.delta.chat/desktop/)
#
# Appended to electron-builder's default after-install script by
# gen-electron-builder-config.js. electron-builder treats every dollar sign
# followed by a name in braces as a macro and fails on unknown ones, so shell
# variables are written without braces.
#
# The signing key is a package file (/usr/share/keyrings/deltachat-desktop.asc),
# so a new key reaches users with a regular package update. The repository
# entry is created only once, so it stays removed if the user deletes it, and
# not at all if the repository is already configured in another file (e.g. a
# manual setup with its own key in /etc/apt/keyrings/).
dc_apt_setup() {
  [ "$1" = configure ] || return 0
  case "$(dpkg --print-architecture)" in
    amd64 | arm64) ;;
    *) return 0 ;;
  esac

  DC_APT_SOURCES=/etc/apt/sources.list.d/deltachat-desktop.sources
  DC_APT_STATE_DIR=/var/lib/deltachat-desktop
  DC_APT_STATE_FILE=$DC_APT_STATE_DIR/apt-repo

  [ -e "$DC_APT_STATE_FILE" ] && return 0
  mkdir -p "$DC_APT_STATE_DIR"
  if [ -e "$DC_APT_SOURCES" ] ||
    grep -qs 'download\.delta\.chat/desktop' /etc/apt/sources.list \
      /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources; then
    echo existing > "$DC_APT_STATE_FILE"
    return 0
  fi
  cat > "$DC_APT_SOURCES" <<'EOF'
Types: deb
URIs: https://download.delta.chat/desktop/
Suites: stable
Components: main
Signed-By: /usr/share/keyrings/deltachat-desktop.asc
EOF
  echo created > "$DC_APT_STATE_FILE"
}

dc_apt_setup "$@" || echo "Could not set up the Delta Chat apt repository" >&2
