#!/bin/bash

# postinst of the .deb: the default after-install.tpl of electron-builder
# (app-builder-lib 26.15.7, templates/linux/after-install.tpl) plus the apt
# repository part at the end. Compare with the default on electron-builder
# updates. electron-builder replaces its macros (dollar sign, name in curly
# braces) in this file, so write shell variables without braces.

if type update-alternatives >/dev/null 2>&1; then
    # Remove previous link if it doesn't use update-alternatives
    if [ -L '/usr/bin/${executable}' -a -e '/usr/bin/${executable}' -a "`readlink '/usr/bin/${executable}'`" != '/etc/alternatives/${executable}' ]; then
        rm -f '/usr/bin/${executable}'
    fi
    update-alternatives --install '/usr/bin/${executable}' '${executable}' '/opt/${sanitizedProductName}/${executable}' 100 || ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
else
    ln -sf '/opt/${sanitizedProductName}/${executable}' '/usr/bin/${executable}'
fi

# Check if user namespaces are supported by the kernel and working with a quick test:
if ! { [[ -L /proc/self/ns/user ]] && unshare --user true; }; then
    # Use SUID chrome-sandbox only on systems without user namespaces:
    chmod 4755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
else
    chmod 0755 '/opt/${sanitizedProductName}/chrome-sandbox' || true
fi

if hash update-mime-database 2>/dev/null; then
    update-mime-database /usr/share/mime || true
fi

if hash update-desktop-database 2>/dev/null; then
    update-desktop-database /usr/share/applications || true
fi

# Install apparmor profile. (Ubuntu 24+)
# First check if the version of AppArmor running on the device supports our profile.
# This is in order to keep backwards compatibility with Ubuntu 22.04 which does not support abi/4.0.
# In that case, we just skip installing the profile since the app runs fine without it on 22.04.
#
# Those apparmor_parser flags are akin to performing a dry run of loading a profile.
# https://wiki.debian.org/AppArmor/HowToUse#Dumping_profiles
#
# Unfortunately, at the moment AppArmor doesn't have a good story for backwards compatibility.
# https://askubuntu.com/questions/1517272/writing-a-backwards-compatible-apparmor-profile
if apparmor_status --enabled > /dev/null 2>&1; then
  APPARMOR_PROFILE_SOURCE='/opt/${sanitizedProductName}/resources/apparmor-profile'
  APPARMOR_PROFILE_TARGET='/etc/apparmor.d/${executable}'
  if apparmor_parser --skip-kernel-load --debug "$APPARMOR_PROFILE_SOURCE" > /dev/null 2>&1; then
    cp -f "$APPARMOR_PROFILE_SOURCE" "$APPARMOR_PROFILE_TARGET"

    # Updating the current AppArmor profile is not possible and probably not meaningful in a chroot'ed environment.
    # Use cases are for example environments where images for clients are maintained.
    # There, AppArmor might correctly be installed, but live updating makes no sense.
    if ! { [ -x '/usr/bin/ischroot' ] && /usr/bin/ischroot; } && hash apparmor_parser 2>/dev/null; then
      # Extra flags taken from dh_apparmor:
      # > By using '-W -T' we ensure that any abstraction updates are also pulled in.
      # https://wiki.debian.org/AppArmor/Contribute/FirstTimeProfileImport
      apparmor_parser --replace --write-cache --skip-read-cache "$APPARMOR_PROFILE_TARGET"
    fi
  else
    echo "Skipping the installation of the AppArmor profile as this version of AppArmor does not seem to support the bundled profile"
  fi
fi

# Earlier manual install instructions added our apt repository as
# deltachat-desktop.list, deltachat.list or deltachat.sources, with the key in a
# separate file. Such an entry makes apt refuse all package sources together
# with ours (different Signed-By). Disable it, as long as ours is in place (the
# user may have deleted it). Other files are left alone, they may contain other
# repositories.
APT_SOURCES='/etc/apt/sources.list.d/deltachat-desktop.sources'
if [ "$1" = configure ] && [ -f "$APT_SOURCES" ]; then
  for f in /etc/apt/sources.list.d/deltachat-desktop.list /etc/apt/sources.list.d/deltachat.list; do
    if [ -f "$f" ] && grep -Eq '^[[:space:]]*deb.*download\.delta\.chat/desktop' "$f"; then
      # keeps a backup as .dpkg-bak, which apt ignores
      sed -i.dpkg-bak -E "s|^([[:space:]]*deb.*download\.delta\.chat/desktop)|# disabled, replaced by $APT_SOURCES: \1|" "$f" || true
    fi
  done
  f='/etc/apt/sources.list.d/deltachat.sources'
  # deb822: field names are case-insensitive, values can continue on
  # lines starting with whitespace
  if [ -f "$f" ] && awk '
    /^#/ { next }
    /^[ \t]/ { if (field == "uris" && tolower($0) ~ /download\.delta\.chat\/desktop/) found = 1; next }
    /^[^ \t:]+:/ {
      i = index($0, ":")
      field = tolower(substr($0, 1, i - 1))
      if (field == "uris" && tolower(substr($0, i + 1)) ~ /download\.delta\.chat\/desktop/) found = 1
      next
    }
    { field = "" }
    END { exit !found }
  ' "$f"; then
    # apt ignores files ending with .disabled
    mv "$f" "$f.disabled" || true
  fi
fi
