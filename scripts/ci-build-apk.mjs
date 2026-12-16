import { execFileSync, execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

if (process.env.GITHUB_ACTIONS !== 'true') {
  process.exit(0);
}

const rootDir = process.cwd();
const cbeDir = path.join(rootDir, 'android-cbebirr');
if (!fs.existsSync(cbeDir)) {
  console.log('No android-cbebirr/ directory found, skipping APK build.');
  process.exit(0);
}

const sdkDir =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  '/usr/local/lib/android/sdk';

if (!fs.existsSync(sdkDir)) {
  throw new Error(`Android SDK not found at ${sdkDir}`);
}

console.log(`Using Android SDK: ${sdkDir}`);

// Ensure Gradle 8.5 is available
const gradleHome = '/tmp/gradle-8.5';
const gradleBin = path.join(gradleHome, 'bin', 'gradle');
if (!fs.existsSync(gradleBin)) {
  console.log('Downloading Gradle 8.5...');
  execSync(
    'curl -fsSL https://services.gradle.org/distributions/gradle-8.5-bin.zip -o /tmp/gradle-8.5-bin.zip && unzip -q -o /tmp/gradle-8.5-bin.zip -d /tmp && rm -f /tmp/gradle-8.5-bin.zip',
    { stdio: 'inherit' }
  );
}

// Prefer Java 17 if installed on GitHub runner
const env = { ...process.env, ANDROID_HOME: sdkDir, ANDROID_SDK_ROOT: sdkDir };
const jvmRoot = '/usr/lib/jvm';
const preferredJdks = [
  '/usr/lib/jvm/temurin-17-jdk-amd64',
  '/usr/lib/jvm/java-17-openjdk-amd64',
  '/usr/lib/jvm/zulu-17-azure-amd64',
];
let selectedJdk = preferredJdks.find((p) => fs.existsSync(path.join(p, 'bin', 'javac')));
if (!selectedJdk && fs.existsSync(jvmRoot)) {
  const entries = fs.readdirSync(jvmRoot).filter((d) => d.includes('17'));
  for (const d of entries) {
    const candidate = path.join(jvmRoot, d);
    if (fs.existsSync(path.join(candidate, 'bin', 'javac'))) {
      selectedJdk = candidate;
      break;
    }
  }
}
if (selectedJdk) {
  env.JAVA_HOME = selectedJdk;
  env.PATH = `${env.JAVA_HOME}/bin:${env.PATH}`;
  console.log(`Using JAVA_HOME: ${env.JAVA_HOME}`);
}

// Ensure Android SDK licenses & compileSdk 34 exist
const licensesDir = path.join(sdkDir, 'licenses');
fs.mkdirSync(licensesDir, { recursive: true });
const sdkLicenseFile = path.join(licensesDir, 'android-sdk-license');
if (!fs.existsSync(sdkLicenseFile)) {
  fs.writeFileSync(
    sdkLicenseFile,
    '\n8933bad161af4178b1185d1a37fbf41ea5269c55\nd56f5187479451eabf01fb78af6dfcb131a6481e\n24333f8a63b6825ea9c5514f83c2829b004d1fee\n'
  );
}
const sdkPreviewLicenseFile = path.join(licensesDir, 'android-sdk-preview-license');
if (!fs.existsSync(sdkPreviewLicenseFile)) {
  fs.writeFileSync(sdkPreviewLicenseFile, '\n84831b9409646a918e30573bab4c9c91346d8abd\n');
}
if (!fs.existsSync(path.join(sdkDir, 'platforms', 'android-34'))) {
  const sdkManagerCandidates = [
    path.join(sdkDir, 'cmdline-tools', 'latest', 'bin', 'sdkmanager'),
    path.join(sdkDir, 'tools', 'bin', 'sdkmanager'),
  ];
  const sdkManagerBin = sdkManagerCandidates.find((p) => fs.existsSync(p));
  if (sdkManagerBin) {
    console.log('Installing missing Android SDK platform android-34...');
    try {
      execSync(`yes | "${sdkManagerBin}" --sdk_root="${sdkDir}" "platforms;android-34"`, {
        env,
        stdio: 'inherit',
        shell: '/bin/bash',
      });
    } catch (e) {
      console.warn('sdkmanager platforms;android-34 warning:', e?.message || e);
    }
  }
}

const sleepSync = (ms) => {
  try {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {}
  }
};

const runGradleAssembleRelease = (projectCwd, label) => {
  const attempts = [
    `${gradleBin} assembleRelease --no-daemon --stacktrace --console=plain`,
    `${gradleBin} assembleRelease --no-daemon --refresh-dependencies --stacktrace --console=plain`,
    `${gradleBin} assembleRelease --no-daemon --rerun-tasks --refresh-dependencies --stacktrace --console=plain`,
  ];
  let lastErr = null;
  for (let i = 0; i < attempts.length; i++) {
    try {
      execSync(attempts[i], { cwd: projectCwd, env, stdio: 'inherit' });
      return;
    } catch (err) {
      lastErr = err;
      if (i < attempts.length - 1) {
        const waitMs = (i + 1) * 4000;
        console.warn(`[CI] ${label} Gradle build attempt ${i + 1}/${attempts.length} failed. Waiting ${waitMs}ms...`);
        sleepSync(waitMs);
      }
    }
  }
  throw lastErr;
};

const buildToolsBase = path.join(sdkDir, 'build-tools');
const buildToolsVersions = fs
  .readdirSync(buildToolsBase)
  .filter((v) => /^\d+/.test(v))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

if (buildToolsVersions.length === 0) {
  throw new Error(`No Android build-tools found under ${buildToolsBase}`);
}

const latestBuildTools = path.join(buildToolsBase, buildToolsVersions[buildToolsVersions.length - 1]);
const zipalignBin = path.join(latestBuildTools, 'zipalign');
const apksignerBin = path.join(latestBuildTools, 'apksigner');
const aapt2Bin = path.join(latestBuildTools, 'aapt2');
console.log(`Using build-tools: ${latestBuildTools}`);

const hashRecursive = (targetPath, hasher, excludedNames = new Set()) => {
  if (!fs.existsSync(targetPath)) return;
  const baseName = path.basename(targetPath);
  if (excludedNames.has(baseName)) return;
  const stat = fs.statSync(targetPath);
  if (stat.isDirectory()) {
    for (const entry of fs.readdirSync(targetPath).sort()) {
      hashRecursive(path.join(targetPath, entry), hasher, excludedNames);
    }
  } else {
    hasher.update(path.relative(rootDir, targetPath));
    hasher.update(fs.readFileSync(targetPath));
  }
};

const keystoresDir = path.join(cbeDir, 'keystores');
const cbeKeyPk8 = path.join(keystoresDir, 'cbe-banking.pk8');
const cbeCertPem = path.join(keystoresDir, 'cbe-banking.pem');
const swJsPath = path.join(rootDir, 'public', 'sw.js');

const stampHasher = crypto.createHash('sha256');
for (const relPath of [
  'app',
  'components',
  'lib',
  'firebase-applet-config.json',
  path.join('public', 'sw.js'),
  path.join('public', 'manifest.json'),
  path.join('public', 'screens'),
  path.join('public', 'assets'),
  path.join('scripts', 'cbe-native-call'),
  path.join('scripts', 'ci-build-apk.mjs'),
]) {
  hashRecursive(path.join(rootDir, relPath), stampHasher);
}
if (fs.existsSync(cbeCertPem)) {
  stampHasher.update(fs.readFileSync(cbeCertPem));
}
const expectedWebStamp = stampHasher.digest('hex');

const cbeStampHasher = crypto.createHash('sha256');
cbeStampHasher.update(expectedWebStamp);
hashRecursive(cbeDir, cbeStampHasher, new Set(['build', '.gradle', 'local.properties', 'web']));
const expectedCbeStamp = cbeStampHasher.digest('hex');

const webStageDir = '/tmp/apk_web_build';
const buildStaticWebExport = () => {
  console.log('Building static Next.js web export for APK assets/web/...');
  fs.rmSync(webStageDir, { recursive: true, force: true });
  fs.mkdirSync(webStageDir, { recursive: true });
  for (const item of ['app', 'components', 'lib', 'firebase-applet-config.json', 'package.json', 'tsconfig.json', 'postcss.config.mjs']) {
    const src = path.join(rootDir, item);
    if (fs.existsSync(src)) {
      fs.cpSync(src, path.join(webStageDir, item), { recursive: true });
    }
  }
  const stagePublic = path.join(webStageDir, 'public');
  fs.mkdirSync(stagePublic, { recursive: true });
  for (const item of fs.readdirSync(path.join(rootDir, 'public'))) {
    if (item.endsWith('.apk')) continue;
    fs.cpSync(path.join(rootDir, 'public', item), path.join(stagePublic, item), { recursive: true });
  }
  fs.symlinkSync(path.join(rootDir, 'node_modules'), path.join(webStageDir, 'node_modules'));
  for (const serverOnly of [
    path.join(webStageDir, 'app', 'api'),
    path.join(webStageDir, 'app', 'r'),
    path.join(webStageDir, 'app', 'download'),
  ]) {
    fs.rmSync(serverOnly, { recursive: true, force: true });
  }
  for (const dynPage of [
    path.join(webStageDir, 'app', 'aureceipt', 'page.tsx'),
    path.join(webStageDir, 'app', 'official-receipt', 'page.tsx'),
  ]) {
    if (fs.existsSync(dynPage)) {
      fs.writeFileSync(dynPage, fs.readFileSync(dynPage, 'utf8').replace(/force-dynamic/g, 'force-static'), 'utf8');
    }
  }
  fs.writeFileSync(
    path.join(webStageDir, 'next.config.ts'),
    `import type { NextConfig } from 'next';\nconst nextConfig: NextConfig = { output: 'export', images: { unoptimized: true }, eslint: { ignoreDuringBuilds: true }, typescript: { ignoreBuildErrors: true }, transpilePackages: ['motion'] };\nexport default nextConfig;\n`,
    'utf8'
  );
  execSync(`"${path.join(webStageDir, 'node_modules', '.bin', 'next')}" build`, {
    cwd: webStageDir,
    env: { ...env, NODE_ENV: 'production' },
    stdio: 'inherit',
  });
  return path.join(webStageDir, 'out');
};

let sharedSharpMod = null;
try {
  const importedSharp = await import('sharp');
  sharedSharpMod = importedSharp.default || importedSharp;
} catch {
  sharedSharpMod = null;
}

const optimizePngsInDir = async (dirPath) => {
  let saved = 0;
  if (!sharedSharpMod || !fs.existsSync(dirPath)) return saved;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      saved += await optimizePngsInDir(fullPath);
    } else if (entry.name.toLowerCase().endsWith('.png')) {
      try {
        const origBuf = fs.readFileSync(fullPath);
        const optBuf = await sharedSharpMod(origBuf)
          .png({ compressionLevel: 9, effort: 6, adaptiveFiltering: true, palette: false })
          .toBuffer();
        if (optBuf.length > 0 && optBuf.length < origBuf.length) {
          fs.writeFileSync(fullPath, optBuf);
          saved += origBuf.length - optBuf.length;
        }
      } catch {}
    }
  }
  return saved;
};

console.log('[CI] Building cbebirr-plus.apk from android-cbebirr/...');
const cbeApkPath = path.join(rootDir, 'public', 'cbebirr-plus.apk');
const logoPng512 = path.join(rootDir, 'public', 'assets', 'cbe_birr_logo.png');
const logoPng192 = path.join(rootDir, 'public', 'assets', 'cbe_birr_logo_192.png');
const cleanWalletPng = path.join(rootDir, 'public', 'assets', 'wallets', 'screen_wallet_transfer_base_clean.png');

let cbeUpToDate = false;
if (fs.existsSync(cbeApkPath)) {
  try {
    const existingCbeStamp = execSync(
      `unzip -p "${cbeApkPath}" assets/web/build-stamp.txt 2>/dev/null || true`,
      { encoding: 'utf8' }
    ).trim();
    const hasModernManifest = execSync(
      `python3 -c "import zipfile; z=zipfile.ZipFile('${cbeApkPath}'); m=z.read('AndroidManifest.xml'); names=set(z.namelist()); has_next=any(n.startswith('assets/web/next_bundle/static/') for n in names); no_sec_dex='classes2.dex' not in names; res_ok=z.getinfo('resources.arsc').compress_type==0; print(1 if (has_next and no_sec_dex and res_ok and b'6.0.1' not in m and '6.0.1'.encode('utf-16le') not in m) else 0)"`,
      { encoding: 'utf8' }
    ).trim();
    if (existingCbeStamp === expectedCbeStamp && hasModernManifest === '1') {
      cbeUpToDate = true;
    }
  } catch {
    cbeUpToDate = false;
  }
}

if (cbeUpToDate) {
  console.log('cbebirr-plus.apk already matches latest stamp. Skipping rebuild.');
} else {
  const outWebDir = buildStaticWebExport();
  fs.writeFileSync(path.join(cbeDir, 'local.properties'), `sdk.dir=${sdkDir}\n`);

  const cbeJavaPkgDir = path.join(cbeDir, 'app', 'src', 'main', 'java', 'com', 'cbe', 'cbebirrtransfer');
  const nativeCallJavaSrcDir = path.join(rootDir, 'scripts', 'cbe-native-call', 'com', 'cbe', 'cbebirrtransfer');
  fs.mkdirSync(cbeJavaPkgDir, { recursive: true });
  if (fs.existsSync(nativeCallJavaSrcDir)) {
    for (const file of fs.readdirSync(nativeCallJavaSrcDir)) {
      if (file.endsWith('.java')) {
        fs.copyFileSync(path.join(nativeCallJavaSrcDir, file), path.join(cbeJavaPkgDir, file));
      }
    }
  }

  const cbeResDir = path.join(cbeDir, 'app', 'src', 'main', 'res');
  const densitySizes = [
    ['mipmap-mdpi', 48],
    ['mipmap-hdpi', 72],
    ['mipmap-xhdpi', 96],
    ['mipmap-xxhdpi', 144],
    ['mipmap-xxxhdpi', 192],
    ['drawable', 192],
  ];
  if (fs.existsSync(logoPng512)) {
    for (const [dirName, pxSize] of densitySizes) {
      const targetDir = path.join(cbeResDir, dirName);
      fs.mkdirSync(targetDir, { recursive: true });
      const outIcon = path.join(targetDir, 'ic_launcher.png');
      const outRound = path.join(targetDir, 'ic_launcher_round.png');
      if (sharedSharpMod) {
        const resizedBuf = await sharedSharpMod(logoPng512)
          .resize(pxSize, pxSize, { kernel: 'lanczos3' })
          .png({ compressionLevel: 9, effort: 6, adaptiveFiltering: true, palette: false })
          .toBuffer();
        fs.writeFileSync(outIcon, resizedBuf);
        if (dirName !== 'drawable') fs.writeFileSync(outRound, resizedBuf);
      } else {
        fs.copyFileSync(logoPng512, outIcon);
        if (dirName !== 'drawable') fs.copyFileSync(logoPng512, outRound);
      }
    }
  }

  const cbeAssetsWebDir = path.join(cbeDir, 'app', 'src', 'main', 'assets', 'web');
  fs.rmSync(cbeAssetsWebDir, { recursive: true, force: true });
  fs.cpSync(outWebDir, cbeAssetsWebDir, { recursive: true });

  const rawCbeNextDir = path.join(cbeAssetsWebDir, '_next');
  const safeCbeNextDir = path.join(cbeAssetsWebDir, 'next_bundle');
  if (fs.existsSync(rawCbeNextDir)) {
    fs.rmSync(safeCbeNextDir, { recursive: true, force: true });
    fs.renameSync(rawCbeNextDir, safeCbeNextDir);
  }

  for (const rootEntry of fs.readdirSync(cbeAssetsWebDir)) {
    if (rootEntry.endsWith('.idsig')) {
      fs.rmSync(path.join(cbeAssetsWebDir, rootEntry), { force: true });
    }
  }
  const cbeAppChunksDir = path.join(safeCbeNextDir, 'static', 'chunks', 'app');
  if (fs.existsSync(cbeAppChunksDir)) {
    for (const entry of fs.readdirSync(cbeAppChunksDir)) {
      const keepChunk =
        entry.startsWith('page-') ||
        entry.startsWith('aureceipt') ||
        entry.startsWith('official-receipt') ||
        entry.startsWith('layout-') ||
        entry.startsWith('error-') ||
        entry.startsWith('global-error-') ||
        entry.startsWith('not-found-') ||
        entry.startsWith('_not-found');
      if (!keepChunk) {
        fs.rmSync(path.join(cbeAppChunksDir, entry), { recursive: true, force: true });
      }
    }
  }
  const aistudioAssetsDir = path.join(cbeAssetsWebDir, 'assets', 'aistudio');
  if (fs.existsSync(aistudioAssetsDir)) {
    const keepAistudio = new Set([
      'Screenshot_20261027-145909_9889e698.png',
      'loding__d053620a.png',
      'cbe_transfer_logo_static.png',
      'cbe_transfer_ring_spinner.png',
      'cbe_birr_center_logo_clean.png',
      'transaction__1724e170.png',
    ]);
    for (const f of fs.readdirSync(aistudioAssetsDir)) {
      if (!keepAistudio.has(f)) {
        fs.rmSync(path.join(aistudioAssetsDir, f), { recursive: true, force: true });
      }
    }
  }

  const apkWalletBase = path.join(cbeAssetsWebDir, 'assets', 'wallets', 'screen_wallet_transfer_base.png');
  if (fs.existsSync(cleanWalletPng) && fs.existsSync(path.dirname(apkWalletBase))) {
    fs.copyFileSync(cleanWalletPng, apkWalletBase);
    fs.copyFileSync(cleanWalletPng, path.join(cbeAssetsWebDir, 'assets', 'wallets', 'screen_wallet_transfer_base_clean.png'));
  }
  const apkAssetsDir = path.join(cbeAssetsWebDir, 'assets');
  if (fs.existsSync(apkAssetsDir) && fs.existsSync(logoPng512)) {
    fs.copyFileSync(logoPng512, path.join(apkAssetsDir, 'cbe_birr_logo.png'));
    if (fs.existsSync(logoPng192)) fs.copyFileSync(logoPng192, path.join(apkAssetsDir, 'cbe_birr_logo_192.png'));
  }
  const apkManifestJson = path.join(cbeAssetsWebDir, 'manifest.json');
  if (fs.existsSync(path.dirname(apkManifestJson))) {
    fs.copyFileSync(path.join(rootDir, 'public', 'manifest.json'), apkManifestJson);
  }
  const apkSwJs = path.join(cbeAssetsWebDir, 'sw.js');
  if (fs.existsSync(swJsPath) && fs.existsSync(path.dirname(apkSwJs))) {
    fs.copyFileSync(swJsPath, apkSwJs);
  }

  await optimizePngsInDir(cbeAssetsWebDir);
  fs.writeFileSync(path.join(cbeAssetsWebDir, 'build-stamp.txt'), expectedCbeStamp, 'utf8');

  runGradleAssembleRelease(cbeDir, 'CBEBirrPlus');

  const cbeReleaseDir = path.join(cbeDir, 'app', 'build', 'outputs', 'apk', 'release');
  const cbeUnsignedApk = path.join(cbeReleaseDir, 'app-release-unsigned.apk');
  const cbeGradleApk = path.join(cbeReleaseDir, 'app-release.apk');
  const cbeInputApk = fs.existsSync(cbeUnsignedApk) ? cbeUnsignedApk : cbeGradleApk;
  if (!fs.existsSync(cbeInputApk)) {
    throw new Error(`CBEBirr Plus release APK output not found in ${cbeReleaseDir}`);
  }

  const alignedCbe = '/tmp/cbe_aligned.apk';
  execSync(`"${zipalignBin}" -f -p 4 "${cbeInputApk}" "${alignedCbe}"`, { env, stdio: 'inherit' });

  const usePermanentCbeKey = fs.existsSync(cbeKeyPk8) && fs.existsSync(cbeCertPem);
  const cbeKeystore = '/tmp/cbe-banking-release.jks';
  if (!usePermanentCbeKey && !fs.existsSync(cbeKeystore)) {
    execSync(
      `keytool -genkeypair -v -keystore "${cbeKeystore}" -alias cbekey -keyalg RSA -keysize 2048 -validity 10000 -storepass cbebank123 -keypass cbebank123 -dname "CN=CBEBirrPlusAlt, OU=Banking, O=CBE, L=AddisAbaba, C=ET"`,
      { env, stdio: 'inherit' }
    );
  }
  const cbeSignArgs = usePermanentCbeKey
    ? `--key "${cbeKeyPk8}" --cert "${cbeCertPem}"`
    : `--ks "${cbeKeystore}" --ks-pass pass:cbebank123 --key-pass pass:cbebank123 --ks-key-alias cbekey`;
  execSync(
    `"${apksignerBin}" sign ${cbeSignArgs} --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true --out "${cbeApkPath}" "${alignedCbe}"`,
    { env, stdio: 'inherit' }
  );
  execSync(`"${apksignerBin}" verify --verbose --print-certs "${cbeApkPath}"`, { env, stdio: 'inherit' });
  execFileSync(
    'python3',
    [
      '-c',
      [
        'import re, struct, sys, zipfile',
        'apk = sys.argv[1]',
        'with zipfile.ZipFile(apk, "r") as z:',
        '    names = set(z.namelist())',
        '    assert "classes.dex" in names, "Missing classes.dex"',
        '    assert "classes2.dex" not in names, "Unexpected classes2.dex"',
        '    assert "assets/web/index.html" in names, "Missing assets/web/index.html"',
        '    assert any(n.startswith("assets/web/next_bundle/static/") for n in names), "Missing assets/web/next_bundle/static/"',
        '    for page_name in ("assets/web/index.html", "assets/web/aureceipt.html"):',
        '        if page_name in names:',
        '            html = z.read(page_name).decode("utf-8", "replace")',
        '            refs = set(re.findall(r"static/(?:chunks|css)/[^\\\"\\\'\\\\\\\\]+", html))',
        '            missing = [r for r in sorted(refs) if f"assets/web/next_bundle/{r}" not in names]',
        '            assert not missing, f"CBEBirrPlus APK ({page_name}) missing referenced chunks: {missing}"',
        '    arsc = z.getinfo("resources.arsc")',
        '    assert arsc.compress_type == 0, f"resources.arsc compressed: {arsc.compress_type}"',
        '    dex = z.read("classes.dex")',
        '    for sym in (b"MainActivity", b"UssdAccessibilityService", b"SupportWebChromeClient", b"mapWebAssetPath", b"CallBridgeHelper", b"CallForegroundService", b"IncomingCallActivity", b"openExternalUrl", b"__CBE_USSD_CANCELLED__", b"#FF7A1C7D"):',
        '        assert sym in dex, f"Missing symbol {sym!r} in classes.dex"',
        'print("Verified pure Gradle cbebirr-plus.apk!")',
      ].join('\n'),
      cbeApkPath,
    ],
    { env, stdio: 'inherit' }
  );
  fs.rmSync(cbeAssetsWebDir, { recursive: true, force: true });
  fs.rmSync(alignedCbe, { force: true });
}

fs.rmSync(webStageDir, { recursive: true, force: true });

const readApkVersionMeta = (apkFile, fallbackCode, fallbackName) => {
  if (!fs.existsSync(apkFile) || !fs.existsSync(aapt2Bin)) {
    return { versionCode: fallbackCode, versionName: fallbackName };
  }
  try {
    const out = execFileSync(aapt2Bin, ['dump', 'badging', apkFile], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const codeMatch = out.match(/versionCode='(\d+)'/);
    const nameMatch = out.match(/versionName='([^']+)'/);
    const parsedCode = codeMatch ? Number.parseInt(codeMatch[1], 10) : NaN;
    return {
      versionCode: Number.isFinite(parsedCode) && parsedCode > 0 ? parsedCode : fallbackCode,
      versionName: nameMatch && nameMatch[1] ? nameMatch[1] : fallbackName,
    };
  } catch {
    return { versionCode: fallbackCode, versionName: fallbackName };
  }
};

const apkVersionPath = path.join(rootDir, 'public', 'apk-version.json');
const ciRunNumMeta = Number.parseInt(process.env.GITHUB_RUN_NUMBER || '', 10);
const cbeVersionCodeMeta = Number.isFinite(ciRunNumMeta) ? ciRunNumMeta + 1000 : 1005;
const cbeVersionNameMeta = Number.isFinite(ciRunNumMeta) ? `1.0.${ciRunNumMeta + 190}` : '1.0.195';
const cbeMetaInfo = readApkVersionMeta(cbeApkPath, cbeVersionCodeMeta, cbeVersionNameMeta);
const cbeBuf = fs.existsSync(cbeApkPath) ? fs.readFileSync(cbeApkPath) : null;
const cbeApkSha256 = cbeBuf ? crypto.createHash('sha256').update(cbeBuf).digest('hex') : '';

let prevMeta = null;
try {
  if (fs.existsSync(apkVersionPath)) prevMeta = JSON.parse(fs.readFileSync(apkVersionPath, 'utf8'));
} catch {}
const prevRunNum = prevMeta && typeof prevMeta.runNumber === 'number' ? prevMeta.runNumber : null;
const nextRunNum = Number.isFinite(ciRunNumMeta) ? ciRunNumMeta : prevRunNum;
const previousRunNumber =
  nextRunNum !== null
    ? prevRunNum !== null && prevRunNum !== nextRunNum
      ? prevRunNum
      : typeof prevMeta?.previousRunNumber === 'number'
      ? prevMeta.previousRunNumber
      : nextRunNum > 1
      ? nextRunNum - 1
      : null
    : null;
const ciCommitSha = (process.env.GITHUB_SHA || '').slice(0, 12);

const versionMeta = {
  cbeVersionCode: cbeMetaInfo.versionCode,
  cbeVersionName: cbeMetaInfo.versionName,
  cbeApkSha256,
  cbeApkSize: cbeBuf ? cbeBuf.length : 0,
  webStamp: expectedCbeStamp,
  previousRunNumber,
  runNumber: nextRunNum,
  ...(ciCommitSha ? { commitSha: ciCommitSha } : {}),
  updatedAt: new Date().toISOString(),
};
fs.writeFileSync(apkVersionPath, JSON.stringify(versionMeta, null, 2) + '\n', 'utf8');
console.log('Wrote public/apk-version.json:', JSON.stringify(versionMeta));
