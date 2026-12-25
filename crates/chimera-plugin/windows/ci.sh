#!/usr/bin/env bash
# What CI runs on Windows, in Git Bash: the core's tests, a build, the validators, then the plugin
# in REAPER. A failure anywhere fails the run.
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
cd "$here/../.."
tools=$(mktemp -d)
# The runner has no unzip, and Git Bash's tar is GNU's, which can't read a zip.
extract() { 7z x -y -bso0 "-o$(cygpath -w "$2")" "$(cygpath -w "$1")"; } # zip, folder

echo "::group::tests"
cargo test -p chimera-plugin --release
echo "::endgroup::"

echo "::group::build"
"$here/windows/build.sh" --package
echo "::endgroup::"

echo "::group::unloaded and loaded again"
CHIMERA_CLAP=$(cygpath -w "$PWD/target/bundled/CHIMERA.clap") \
  cargo test -p chimera-plugin --release --test windows_reload -- --ignored --nocapture
echo "::endgroup::"

# The zip's installer, run as a tester would (CI is already an administrator, so no prompt), twice:
# onto nothing, then over itself. The host test below plays what it installed.
common=$(cygpath -u "${COMMONPROGRAMFILES:-C:\\Program Files\\Common Files}")
installer() { # "Install CHIMERA.cmd" or "Uninstall CHIMERA.cmd"
  powershell.exe -NoProfile -Command "& '$(cygpath -w "$tools/zip/CHIMERA/$1")' -NoPause; exit \$LASTEXITCODE" | tr -d '\r'
}
echo "::group::the zip's installer"
extract out/CHIMERA-windows.zip "$tools/zip"
installer "Install CHIMERA.cmd"
installer "Install CHIMERA.cmd"
blocked() { # a file held open, as a DAW holds a loaded plugin: the installer has to fail
  if powershell.exe -NoProfile -Command "\$f = [IO.File]::Open('$(cygpath -w "$1")', 'Open', 'Read', 'Read'); & '$(cygpath -w "$tools/zip/CHIMERA/Install CHIMERA.cmd")' -NoPause; \$code = \$LASTEXITCODE; \$f.Close(); exit \$code"; then
    echo "the installer said it worked with $1 held open" >&2
    exit 1
  fi
}
vst3_files() { (cd "$common/VST3" && find CHIMERA.vst3 -type f -exec sha256sum {} + | sort); }
vst3_files >"$tools/vst3"
# With the VST3 loaded, an update leaves it whole. The CLAP goes first: the new one in place of a marked
# one shows the update got as far as the VST3.
echo old >"$common/CLAP/CHIMERA.clap"
blocked "$common/VST3/CHIMERA.vst3/Contents/x86_64-win/CHIMERA.vst3"
vst3_files | diff "$tools/vst3" -
cmp "$tools/zip/CHIMERA/CHIMERA.clap" "$common/CLAP/CHIMERA.clap"
if ls -A "$common/CLAP" "$common/VST3" | grep '^\.CHIMERA'; then echo "a failed update left those behind" >&2; exit 1; fi
# An install cut off between its two renames left the CLAP under its old name only. The next one, failing
# before it replaces anything, puts it back.
echo old >"$common/CLAP/.CHIMERA.clap.old"
rm "$common/CLAP/CHIMERA.clap"
echo left >"$common/VST3/.CHIMERA.vst3.installing"
blocked "$common/VST3/.CHIMERA.vst3.installing"
grep -qx old "$common/CLAP/CHIMERA.clap"
# A download that lost the VST3's DLL (half unzipped, or taken by an antivirus) replaces nothing.
mv "$tools/zip/CHIMERA/CHIMERA.vst3/Contents/x86_64-win/CHIMERA.vst3" "$tools/dll"
if installer "Install CHIMERA.cmd"; then echo "the installer said it worked without the VST3's DLL" >&2; exit 1; fi
mv "$tools/dll" "$tools/zip/CHIMERA/CHIMERA.vst3/Contents/x86_64-win/CHIMERA.vst3"
vst3_files | diff "$tools/vst3" -
grep -qx old "$common/CLAP/CHIMERA.clap"
installer "Install CHIMERA.cmd"
cmp "$tools/zip/CHIMERA/CHIMERA.clap" "$common/CLAP/CHIMERA.clap"
cmp "$tools/zip/CHIMERA/CHIMERA.vst3/Contents/x86_64-win/CHIMERA.vst3" "$common/VST3/CHIMERA.vst3/Contents/x86_64-win/CHIMERA.vst3"
echo "::endgroup::"

echo "::group::clap-validator"
gh release download -R free-audio/clap-validator -p '*windows.zip' -D "$tools/clap-validator"
extract "$tools"/clap-validator/*.zip "$tools/clap-validator"
(cd "$tools/clap-validator" && for t in ./*.tar.gz; do [ -e "$t" ] && tar xzf "$t"; done; true)
validator=$(find "$tools/clap-validator" -iname 'clap-validator.exe' | head -1)
# the same exclusions as macos/validate.sh, for the same reasons
"$validator" validate --only-failed \
  -x 'state-reproducibility-.*' -x state-invalid-random -x process-varying-sample-rates \
  "$(cygpath -w "$PWD/target/bundled/CHIMERA.clap")"
echo "::endgroup::"

echo "::group::pluginval (VST3)"
gh release download -R Tracktion/pluginval -p 'pluginval_Windows.zip' -D "$tools/pluginval"
extract "$tools/pluginval/pluginval_Windows.zip" "$tools/pluginval"
"$(find "$tools/pluginval" -iname 'pluginval.exe' | head -1)" --strictness-level 5 --skip-gui-tests \
  --validate "$(cygpath -w "$PWD/target/bundled/CHIMERA.vst3")"
echo "::endgroup::"

echo "::group::REAPER"
"$here/host-test/run.sh"
echo "::endgroup::"

echo "::group::the zip's uninstaller"
installer "Uninstall CHIMERA.cmd"
if [ -e "$common/CLAP/CHIMERA.clap" ] || [ -e "$common/VST3/CHIMERA.vst3" ]; then
  echo "the uninstaller left CHIMERA in $common" >&2
  exit 1
fi
echo "::endgroup::"
