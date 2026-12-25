const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function findRceditX64() {
  const localCache = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'electron-builder', 'Cache', 'winCodeSign');
  if (fs.existsSync(localCache)) {
    for (const entry of fs.readdirSync(localCache)) {
      const candidate = path.join(localCache, entry, 'rcedit-x64.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  const moduleCand = path.resolve(__dirname, '..', '..', 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe');
  if (fs.existsSync(moduleCand)) return moduleCand;
  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.exe`);
  const iconPath = path.resolve(__dirname, 'assets', 'icon.ico');
  const rcedit = findRceditX64();

  if (!rcedit || !fs.existsSync(exePath) || !fs.existsSync(iconPath)) {
    console.warn('[afterPack] Skipping icon patch (missing rcedit, exe, or icon.ico)');
    return;
  }

  console.log(`[afterPack] Patching ${path.basename(exePath)} icon & metadata via ${path.basename(rcedit)}...`);
  execFileSync(
    rcedit,
    [
      exePath,
      '--set-icon',
      iconPath,
      '--set-version-string',
      'ProductName',
      'Probe',
      '--set-version-string',
      'FileDescription',
      'Probe — Application QA & Code Reviewer',
      '--set-version-string',
      'CompanyName',
      'Probe QA',
      '--set-version-string',
      'OriginalFilename',
      'Probe.exe',
    ],
    { stdio: 'inherit' }
  );
};
