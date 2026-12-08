//@ts-check
import {
  writeFileSync,
  readFileSync,
  mkdirSync,
  copyFileSync,
  chmodSync,
} from 'fs'
import { createRequire } from 'module'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

import { isAppxSupportedLanguage } from './appx_languages.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

// this can be changed by ../../../bin/github-actions/devbuild.js
const previewBuild = false

const exclude_list = readFileSync(
  join(__dirname, 'packageignore_list'),
  'utf-8'
)
  .split('\n')
  .map(line => line.trim())
  .filter(line => line != '' && !line.startsWith('#'))
  .map(line => '!' + line)
const files = [
  // start with including all files
  '**/*',
  ...exclude_list,
  { from: '../../_locales', to: '_locales', filter: '*.json' },
]
const env = process.env

/** @type {import('./types').DeepWriteable<import('electron-builder').Configuration>} */
const build = {}
build['appId'] = 'chat.delta.desktop.electron'

// electron-builder names the linux executable and the installed desktop file
// after this, and electron derives the window class (X11 WM_CLASS / Wayland
// app_id) from `desktopName` below. All three need to match for desktop
// environments to associate the running window with the launcher entry.
// see https://github.com/deltachat/deltachat-desktop/issues/6505
let appName = 'deltachat-desktop'

// `productName` ("DeltaChat") must stay without a space: electron-builder and
// electron derive file names, install paths (e.g. `/opt/DeltaChat`) and the
// `userData` dir (which holds the webxdc partitions) from it, and changing
// those would break existing installations. So we only override the
// user-facing names with this one.
// see https://github.com/deltachat/deltachat-desktop/issues/6846
let displayName = 'Delta Chat'

build['extraMetadata'] = {
  //@ts-ignore
  name: appName,
}

if (previewBuild) {
  build.appId = 'chat.delta.desktop.electron.dev'
  appName = 'deltachat-desktop-dev'
  //@ts-ignore
  build.extraMetadata.name = appName
  //@ts-ignore
  build.extraMetadata.productName = 'DeltaChat-DevBuild'
  displayName = 'Delta Chat DevBuild'
  const p = JSON.parse(
    readFileSync(join(__dirname, '../package.json'), { encoding: 'utf-8' })
  )
  //@ts-ignore
  build.extraMetadata.version = p.version + '-DevBuild'
}

//@ts-ignore
build.extraMetadata.desktopName = `${appName}.desktop`

build['protocols'] = [
  {
    name: 'QR code data',
    role: 'Viewer',
    schemes: ['openpgp4fpr', 'dcaccount', 'dclogin'],
  },
  {
    name: 'Send Mails via MailTo Scheme',
    // https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html#//apple_ref/doc/uid/TP40009249-102207-TPXREF115
    role: 'Viewer',
    schemes: ['mailto'],
  },
]

build['fileAssociations'] = [
  {
    ext: 'xdc',
    name: 'Webxdc app',
    // icon - default, which means build/ext\.(ico|icns)
    mimeType: 'application/x-webxdc',
  },
]

build['files'] = files
build['asarUnpack'] = [] // ['./node_modules/@deltachat/stdio-rpc-server']
// 'html-dist/xdcs/' should be in 'asarUnpack', but that had "file already exists" errors in the ci
// see https://github.com/deltachat/deltachat-desktop/pull/3876, so we now do it "manually" in the afterPackHook

build['afterPack'] = './build/afterPackHook.mjs'
build['afterSign'] = './build/afterSignHook.cjs'
build['npmRebuild'] = false

if (typeof env.NO_ASAR !== 'undefined' && env.NO_ASAR != 'false') {
  build['asar'] = false
}

// platform specific

const PREBUILD_FILTERS = {
  NOT_LINUX: '!node_modules/@deltachat/stdio-rpc-server-linux-*${/*}',
  NOT_MAC: '!node_modules/@deltachat/stdio-rpc-server-darwin-*${/*}',
  NOT_WINDOWS: '!node_modules/@deltachat/stdio-rpc-server-win32-*${/*}',
}

build['mac'] = {
  appId: previewBuild
    ? 'chat.delta.desktop.electron.devbuild'
    : 'chat.delta.desktop.electron',
  category: 'public.app-category.social-networking',
  entitlements: 'build/entitlements.mac.plist',
  entitlementsInherit: 'build/entitlements.mac.plist',
  extendInfo: {
    // Don't override `CFBundleName`: electron resolves the helper apps with it,
    // and electron-builder names them after `productName`.
    CFBundleDisplayName: displayName,
    NSCameraUsageDescription: 'For scanning qr codes.',
    NSMicrophoneUsageDescription: 'For recording voice messages',
    ITSAppUsesNonExemptEncryption: false,
  },
  gatekeeperAssess: true,
  hardenedRuntime: true,
  icon: 'build/icon-mac.icns',
  provisioningProfile: process.env.SECRETS_DIR
    ? `${process.env.SECRETS_DIR}/electron.provisionprofile`
    : '../../../electron.provisionprofile',
  files: [...files, PREBUILD_FILTERS.NOT_LINUX, PREBUILD_FILTERS.NOT_WINDOWS],
  darkModeSupport: true,
  // For universal builds: allow these binaries to be x64 in both ASAR files
  x64ArchFiles: '**/*darwin*/**',
}

build['mas'] = {
  hardenedRuntime: false,
  entitlements: 'build/entitlements.mas.plist',
  entitlementsInherit: 'build/entitlements.mas.inherit.plist',
  // binaries // Paths of any extra binaries that need to be signed.
  // For universal builds: allow these binaries to be x64 in both ASAR files
  x64ArchFiles: '**/*darwin*/**',
  extraResources: [
    {
      from: 'build/container-migration.plist',
      to: 'container-migration.plist',
    },
  ],
}

// CFBundleVersion of the built .pkg. App Store Connect does not allow uploading
// a build with the same CFBundleVersion as a previous build. So in case we need
// to update a build that was not was released but uploaded before the Build number
// needs to be different for the build even it is for the same version
const appstoreBuildNumber =
  env.APPSTORE_BUILD_NUMBER ||
  new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12) // YYYYMMDDHHmm, UTC
//@ts-ignore
build.mas.bundleVersion = appstoreBuildNumber

build['dmg'] = {
  sign: false,
  contents: [
    {
      x: 220,
      y: 200,
    },
    {
      x: 448,
      y: 200,
      type: 'link',
      path: '/Applications',
    },
  ],
}
build['linux'] = {
  target: ['AppImage', 'deb'],
  // freedesktop menu spec
  // https://specifications.freedesktop.org/menu/latest/category-registry.html
  category: 'Network;Chat;InstantMessaging;',
  desktop: {
    entry: {
      Name: displayName,
      Comment: 'Decentralized Private Messenger (https://delta.chat)',
      Keywords: 'delta chat;chat;deltachat;messaging;messenger;privacy',
      // must match the app_id electron derives from `desktopName`.
      // electron-builder defaults this to `productName` ("DeltaChat"), which
      // matches neither the app_id nor the name of the installed desktop file,
      // so set it explicitly
      StartupWMClass: appName,
    },
  },
  files: [...files, PREBUILD_FILTERS.NOT_MAC, PREBUILD_FILTERS.NOT_WINDOWS],
  icon: 'build/icon.icns', // electron builder gets the icon out of the mac icon archive
  // first line of the deb Description field, shown by apt and package managers;
  // without it that line is empty
  synopsis: 'Decentralized Private Messenger',
  description: 'Decentralized Private Messenger (https://delta.chat)',
}

build['appImage'] = {
  artifactName: '${productName}-${version}-${arch}.${ext}',
}

// see https://www.electron.build/docs/appimage/#modern-toolset-103--static-runtime
// can be removed once we use electron builder 27 (not released yet)!
build['toolsets'] = {
  appimage: '1.0.3',
}

if (process.env.APPX_BUILD === 'true') {
  // The legacy default toolset (winCodeSign-2.6.0) ships a makeappx from
  // before Windows 10 2004 that rejects `uap10:Parameters`
  // (see `appx-extensions.xml` below). Only used for appx so the other
  // Windows targets keep their rcedit/signtool.
  build.toolsets.winCodeSign = '1.1.0'
}

build['deb'] = {
  packageName: previewBuild ? 'deltachat-desktop-preview' : 'deltachat-desktop',
  // Debian section
  packageCategory: 'net',
  depends: [
    'libasound2',
    'libgtk-3-0',
    'libnotify4',
    'libnss3',
    'libxss1',
    'libxtst6',
    'xdg-utils',
    'libatspi2.0-0',
    'libuuid1',
    'libsecret-1-0',
  ],
}

// The .deb ships the signing key of our apt repository and its maintainer
// scripts add the repository, so installing a downloaded .deb also brings
// updates via apt (see build/deb/). A custom afterInstall/afterRemove replaces
// electron-builder's default script (binary symlink, chrome-sandbox
// permissions, AppArmor profile), so ours are the default templates of the
// installed electron-builder with our part appended.
// Preview builds are not in the apt repository and keep the defaults.
if (!previewBuild) {
  const appBuilderLibDir = dirname(
    createRequire(
      createRequire(import.meta.url).resolve('electron-builder/package.json')
    ).resolve('app-builder-lib/package.json')
  )
  const generatedDir = join(__dirname, 'deb/generated')
  mkdirSync(generatedDir, { recursive: true })
  for (const [option, template, addition] of [
    ['afterInstall', 'after-install.tpl', 'after-install-apt.sh'],
    ['afterRemove', 'after-remove.tpl', 'after-remove-apt.sh'],
  ]) {
    const script =
      readFileSync(
        join(appBuilderLibDir, 'templates/linux', template),
        'utf-8'
      ) + readFileSync(join(__dirname, 'deb', addition), 'utf-8')
    writeFileSync(join(generatedDir, template), script)
    //@ts-ignore
    build.deb[option] = `build/deb/generated/${template}`
  }
  // extra fpm source=target mapping, so the key is a file of the package.
  // fpm keeps the mode of the source file, which depends on the umask of the
  // checkout, so a copy with a fixed mode is packaged.
  const aptKey = join(generatedDir, 'deltachat-desktop.asc')
  copyFileSync(join(__dirname, 'deb/deltachat-apt-key.asc'), aptKey)
  chmodSync(aptKey, 0o644)
  //@ts-ignore
  build.deb.fpm = [`${aptKey}=/usr/share/keyrings/deltachat-desktop.asc`]
}

build['win'] = {
  icon: 'html-dist/images/deltachat.ico',
  artifactName: '${productName}-${version}-Setup.${arch}.${ext}', // specifying it inside of build['nsis'] does not work for unknown reasons.
  files: [...files, PREBUILD_FILTERS.NOT_MAC, PREBUILD_FILTERS.NOT_LINUX],
}

build['portable'] = {
  artifactName: '${productName}-${version}-Portable.${arch}.${ext}',
}

// supported languages are on https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/supported-languages?pivots=store-installer-msix
const languages = [
  'ar',
  'bg',
  'ca',
  'cs',
  // 'ckb', not supported by ms-store
  'da',
  'de',
  'en',
  'el',
  // 'eo',  not supported by ms-store
  'es',
  'et',
  'eu',
  'fa',
  'fi',
  'fr',
  'gl',
  'hr',
  'hu',
  'id',
  'it',
  'ja-jp',
  'ko',
  'lt',
  'nb',
  'nl-nl',
  'pl',
  'pt',
  'pt-BR',
  'ro',
  'ru',
  // 'sc', not supported by ms-store
  'sk',
  'sq',
  // sr', not supported by ms-store - although ms page mentions it as supported
  'sv',
  'ta',
  'te',
  'tr',
  'uk',
  'vi',
  'zh-cn',
  'zh-tw',
].map(code => code.toLowerCase())

const unsupported_languages = languages.filter(
  code => !isAppxSupportedLanguage(code)
)
if (unsupported_languages.length > 0) {
  throw new Error(
    'Unsupported appx languages:' + JSON.stringify(unsupported_languages)
  )
}

build['appx'] = {
  applicationId: build['appId'],
  publisher: 'CN=C13753E5-D590-467C-9FCA-6799E1A5EC1E',
  publisherDisplayName: 'merlinux',
  identityName: 'merlinux.DeltaChat',
  displayName,
  languages,
  artifactName: '${productName}-${version}-Package.${arch}.${ext}',
  // electron-builder's `addAutoLaunchExtension` can't pass arguments, so the
  // startup task is declared in `appx-extensions.xml` (generated below) to
  // start the app with `--minimized`.
  addAutoLaunchExtension: false,
  customExtensionsPath: 'appx-extensions.xml',
  // `uap10:Parameters` requires Windows 10 2004
  minVersion: '10.0.19041.0',
  maxVersionTested: '10.0.19041.0',
}

// Keep TaskId "SlackStartup" (electron-builder's default): changing it would
// register a new task and reset the users' startup choice.
const appxProductName =
  //@ts-ignore
  build.extraMetadata.productName ||
  JSON.parse(
    readFileSync(join(__dirname, '../package.json'), { encoding: 'utf-8' })
  ).productName
writeFileSync(
  join(__dirname, '../appx-extensions.xml'),
  `<desktop:Extension Category="windows.startupTask" Executable="app\\${appxProductName}.exe" EntryPoint="Windows.FullTrustApplication"
    xmlns:uap10="http://schemas.microsoft.com/appx/manifest/uap/windows10/10"
    uap10:Parameters="-- --minimized">
  <desktop:StartupTask TaskId="SlackStartup" Enabled="true" DisplayName="${displayName}" />
</desktop:Extension>
`
)

// see https://www.electron.build/configuration/nsis
build['nsis'] = {
  oneClick: false,
  allowToChangeInstallationDirectory: false,
  shortcutName: displayName,
}

// module.exports = build
// using this as a js module doesn#t work on windows
// because electron builder asks windows to open it as file instead of reading it.

writeFileSync(
  join(__dirname, '../electron-builder.json5'),
  '// GENERATED, this file is generated by gen-electron-builder-config.js \n// run "pack:generate_config" to re-generate it\n' +
    JSON.stringify(build)
)
