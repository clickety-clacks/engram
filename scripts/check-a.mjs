#!/usr/bin/env node
// Exact-payload references, following blabbermark's reference resolver and the
// Harklight/Tightbeam digest inventory and exact-passage allowlist designs.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, mkdtempSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [payloadArg, version] = process.argv.slice(2);
if (!payloadArg || !version) throw Error('Usage: node scripts/check-a.mjs PAYLOAD VERSION');
const payload = path.resolve(payloadArg);
const entries = JSON.parse(readFileSync(path.join(root, 'packaging/customer-boundary-allowlist.json'))).entries;
for (const entry of entries) if (!['file', 'quote', 'reason', 'approved_by'].every(k => entry[k])) throw Error('Incomplete allowlist entry');
const findings = [], references = [], files = [];
const hash = b => createHash('sha256').update(b).digest('hex');
const fail = (file, quote, reason) => findings.push({file, quote, reason, allowlisted: entries.some(e => e.file === file && e.quote === quote)});
const read = file => readFileSync(file, 'utf8');
const assets = ['engram-aarch64-apple-darwin', 'engram-x86_64-unknown-linux-gnu', 'engram-x86_64-pc-windows-msvc.exe'];
const base = `https://github.com/clickety-clacks/engram/releases/download/v${version}/`;
const urls = new Map();
let packageRepo = 'clickety-clacks/engram';
async function url(file, ref) {
  if (ref.startsWith(base) && assets.includes(ref.slice(base.length))) {
    references.push({file, reference: ref, resolution: 'exact candidate asset'}); return;
  }
  if (!urls.has(ref)) urls.set(ref, (async () => {
    try {
      const response = await fetch(ref, {signal: AbortSignal.timeout(20000)});
      await response.body?.cancel();
      return response.ok ? null : `HTTP ${response.status}`;
    } catch (e) { return e.message; }
  })());
  const error = await urls.get(ref);
  if (error) fail(file, ref, `Unresolved public URL: ${error}`);
  else references.push({file, reference: ref, resolution: 'public web'});
}
// Hashes keep internal names out of plain text for readers; they are not secrecy.
const privateTokens = new Set(["04361edad36bac0e881a51901ac65f77e7e7e991781c639f0892ff756135654f", "2c8c4f00dee0bb25cb5cda2ef243456e7fa9a11dbb37a24b159d3c35177a0393", "34831eccb70007e3ed06bb8ba0e2c80e661c440d09fb6513c96cd1fdeb5c57cc", "425f582e5c8a6b5a980f2cfe36b5f057b8052c7ba70ff2c9802c8f5ccf2178af", "4dff957471d3d33ba7b406dd6e59179429f81f43928c5dc553214f6df51cba51", "64b4d0f47c93ce23d157e68a58767356283dc9b63c459d45d0e0e39b3a64b9b9", "833dc869548f1c4cf789a9fed733def2aae92697070cb31066b883ea6f91d4aa", "8b3d8d8d557b66d3a2524117171e1ad4cb6affb18b29f5ef2196755736d649ef", "b6ff9914366deb5d4d4a43d7d44c85ec462977d28600694816168ff707ade897", "c6c2307ac025abfed680cb646bc38ca3c3d6e02662a0f2faa143dcff22268a49", "c9bc5884fe86a6255d97633cb65e61d4a73f7eca69206fdfdc692d5bc6c6ec67", "d2f447346a412ee95872a46a3e2fa1348d08af52ff6ab3edd4dc48ed30c8660a", "e5f3fb38acf855bcada5710aad0bb6ef29e18a4a71e646df138d4e0fa88c66c2", "fe05771a3d1c86c1f2849cb099d8f5377f65e461ba999dbacf8337cdd501743e"]);
function identifiers(file, text, native = false) {
  for (const m of text.matchAll(/\b(?:wi|asg|art|att|dr|s|w|nb|nbt)_[a-f0-9]{8}(?:-[a-f0-9-]+)?\b/gi)) fail(file, m[0], 'Internal record identifier');
  // Like strings -n 8, exclude short printable fragments in machine code.
  // Help and package text remain scanned in full, including short names.
  const identityText = native ? (text.match(/[\x20-\x7e]{8,}/g) || []).join('\n') : text;
  for (const m of identityText.matchAll(/[A-Za-z][A-Za-z0-9_-]*/g)) if (privateTokens.has(hash(m[0].toLowerCase()))) fail(file, m[0], 'Internal identity');
  for (const m of text.matchAll(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:ts\.net|internal|local|lan|home\.arpa)\b/gi)) {
    // Bare PascalCase dotted tokens can be concatenated runtime/code text
    // (e.g. None.internal), rather than network references. URL authorities,
    // SSH destinations and known inventory identities remain case-insensitive.
    const prefix = text.slice(Math.max(0, m.index - 32), m.index);
    const authority = /(?:[a-z]+:\/\/|@|\bssh\s+)$/i.test(prefix);
    const pascalIdentifier = /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*\./.test(m[0]);
    const known = m[0].split('.').some(label => privateTokens.has(hash(label.toLowerCase())));
    if (!pascalIdentifier || authority || known) fail(file, m[0], 'Internal hostname');
  }
}
const helps = new Map();
let binary;
const schemas = new Map();
function help(commands) {
  const key = commands.join(' ');
  if (helps.has(key)) return helps.get(key);
  const options = {encoding: 'utf8', env: {...process.env, HOME: scratch}, cwd: scratch};
  const result = spawnSync(binary, [...commands, '--help'], options);
  const schema = spawnSync(binary, ['help', ...commands], options);
  if (result.status !== 0 || schema.status !== 0) { fail(`help:${key}`, key, 'Command help failed'); return ''; }
  const content = result.stdout;
  helps.set(key, content); schemas.set(key, schema.stdout);
  identifiers(`help:${key}`, content);
  const section = schema.stdout.split('Commands:\n')[1]?.split('\nOptions:')[0] || '';
  const advertised = content.split(/COMMANDS:\n|Commands:\n/)[1]?.split(/\n(?:Run |Options:|OPTIONS:)/)[0] || '';
  for (const m of advertised.matchAll(/^  ([a-z][a-z0-9-]*)[ \t]/gm)) {
    if (!new RegExp(`^  ${m[1]}[ \\t]`, 'm').test(section)) fail(`help:${key}`, m[1], 'Advertised command absent from parser help');
  }
  for (const m of section.matchAll(/^  ([a-z][a-z0-9-]*)\s/gm)) if (m[1] !== 'help') help([...commands, m[1]]);
  const optionsSection = content.split(/OPTIONS:\n|Options:\n/)[1]?.split(/\n[A-Z]+:/)[0] || '';
  for (const m of optionsSection.matchAll(/(?:^|\s)(--[a-z][a-z0-9-]*)/g)) {
    if (!schema.stdout.includes(m[1])) fail(`help:${key}`, m[1], 'Advertised flag absent from parser help');
  }
  return content;
}
async function text(file, content, packageRoot) {
  identifiers(file, content);
  for (const m of content.matchAll(/https?:\/\/[^\s`'"<>);]+/g)) {
    const ref = m[0].replace(/[.,]$/, '');
    // Dynamic installer URLs are evaluated for every supported platform below.
    if (!ref.includes('${')) await url(file, ref);
    else if (ref === 'https://github.com/${repo}') await url(file, `https://github.com/${packageRepo}`);
    else if (ref !== 'https://github.com/${repo}/releases/download/${version}/${selected.asset}') fail(file, ref, 'Unresolved URL template');
  }
  for (const m of content.matchAll(/\[[^\]]*\]\(([^\s)]+)\)/g)) {
    if (/^https?:/.test(m[1])) continue;
    const [target, fragment] = m[1].split('#');
    const dest = path.resolve(packageRoot, path.dirname(file.replace(/^npm\//, '')), target || path.basename(file));
    if (!existsSync(dest)) fail(file, m[1], 'Missing package link');
    else if (fragment && !read(dest).toLowerCase().replace(/[^\w\s-]/g, '').includes(fragment.replace(/-/g, ' '))) fail(file, m[1], 'Missing heading');
  }
  if (file.startsWith('npm/') && file.endsWith('.js')) {
    const localFile = path.join(packageRoot, file.slice(4));
    for (const m of content.matchAll(/require\(['"](\.[^'"]+)['"]\)/g)) {
      if (!existsSync(path.resolve(path.dirname(localFile), m[1]))) fail(file, m[1], 'Missing relative module');
    }
  }
  const snippets = [...content.matchAll(/`([^`\n]+)`/g)].map(m => m[1]);
  if (file.startsWith('help:')) snippets.push(...content.split('\n').map(line => line.trim()));
  for (const block of content.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) snippets.push(...block[1].split('\n'));
  for (const snippet of snippets) {
    const match = snippet.match(/^\s*engram(?:\s+([^\n]+))?$/);
    if (!match || match[1]?.startsWith('<command>')) continue;
    const args = (match[1] || '').split(/\s+/);
    const commands = [];
    while (args.length && helps.has([...commands, args[0]].join(' '))) commands.push(args.shift());
    if (!commands.length && args[0] && !args[0].startsWith('-')) fail(file, snippet, 'Unknown command');
    const supported = schemas.get(commands.join(' ')) || '';
    for (const flag of snippet.match(/--[a-z][a-z-]*/g) || []) if (!new RegExp(`${flag}\\b`).test(supported)) fail(file, snippet, `Unknown flag ${flag} for ${commands.join(' ')}`);
  }
  for (const m of content.matchAll(/`((?:npm|docs|specs|scripts|src|target|packaging|skills|roles|rules)\/[\w./*-]+)`/g)) {
    const ref = m[1];
    if (ref === 'target/release/engram') { references.push({file, reference: ref, resolution: 'documented cargo build output'}); continue; }
    if (existsSync(path.join(packageRoot, ref))) references.push({file, reference: ref, resolution: 'package file'});
    else await url(file, `https://github.com/clickety-clacks/engram/tree/master/${ref.replace(/\*.*$/, '')}`);
  }
}
const scratch = mkdtempSync(path.join(tmpdir(), 'engram-check-a-'));
try {
  for (const asset of assets) {
    const file = path.join(payload, asset);
    const bytes = readFileSync(file);
    files.push({file: asset, sha256: hash(bytes)});
    // Both ASCII and UTF-16LE strings (Windows) are covered.
    identifiers(asset, bytes.toString('latin1'), true);
    identifiers(asset, bytes.toString('utf16le'), true);
  }
  const actual = readdirSync(payload).filter(f => f.startsWith('engram-') && !f.endsWith('.tgz')).sort();
  if (JSON.stringify(actual) !== JSON.stringify([...assets].sort())) fail('release', actual.join(','), 'Release asset set mismatch');
  binary = path.join(payload, assets[1]); chmodSync(binary, 0o755);
  help([]); help(['peer-serve']); // Hidden but documented transport command.
  for (const [command, content] of helps) await text(`help:${command}`, content, payload);
  const tarballs = readdirSync(payload).filter(f => f.endsWith('.tgz'));
  if (tarballs.length !== 1) throw Error('Expected the single npm tarball to publish');
  const tarball = path.join(payload, tarballs[0]);
  files.push({file: tarballs[0], sha256: hash(readFileSync(tarball))});
  execFileSync('tar', ['-xzf', tarball, '-C', scratch]);
  const packageRoot = path.join(scratch, 'package');
  const pkg = JSON.parse(read(path.join(packageRoot, 'package.json')));
  packageRepo = pkg.engram?.githubRepo;
  if (pkg.version !== version || pkg.name !== '@clickety-clacks/engram') fail('npm/package.json', `${pkg.name}@${pkg.version}`, 'Package identity mismatch');
  for (const required of ['README.md', 'LICENSE', 'npm/bin/engram.js', 'npm/scripts/install.js', ...Object.values(pkg.bin)]) if (!existsSync(path.join(packageRoot, required))) fail('npm', required, 'Missing shipped file');
  async function walk(dir) {
    for (const name of readdirSync(dir, {withFileTypes: true})) {
      const file = path.join(dir, name.name);
      if (name.isDirectory()) await walk(file);
      else await text(`npm/${path.relative(packageRoot, file)}`, read(file), packageRoot);
    }
  }
  await walk(packageRoot);
  for (const [platform, arch, asset] of [['darwin','arm64',assets[0]], ['linux','x64',assets[1]], ['win32','x64',assets[2]]]) {
    const code = `Object.defineProperty(process,'platform',{value:${JSON.stringify(platform)}});Object.defineProperty(process,'arch',{value:${JSON.stringify(arch)}});process.argv.push('--dry-run');require(${JSON.stringify(path.join(packageRoot, 'npm/scripts/install.js'))})`;
    const output = execFileSync(process.execPath, ['-e', code], {encoding: 'utf8'});
    const ref = output.match(/Would install (\S+) ->/)?.[1];
    if (!output.trim().endsWith(`/npm/bin/${platform === 'win32' ? 'engram.exe' : 'engram'}`)) fail('npm/scripts/install.js', output, 'Installer destination does not match launcher');
    if (ref !== base + asset) fail('npm/scripts/install.js', ref || output, 'Installer URL does not match release asset');
    else references.push({file: 'npm/scripts/install.js', reference: ref, resolution: 'exact candidate asset'});
  }
  const formula = read(path.join(payload, 'engram.rb'));
  files.push({file: 'engram.rb', sha256: hash(formula)});
  await text('engram.rb', formula, payload);
  const formulaAssets = [...formula.matchAll(/url "([^"]+)"\s+sha256 "([^"]+)"/g)];
  if (formulaAssets.length !== 2) fail('engram.rb', formula, 'Expected two asset/checksum pairs');
  for (const [i, asset] of assets.slice(0,2).entries()) {
    const pair = formulaAssets[i];
    if (!pair || pair[1] !== base + asset || pair[2] !== hash(readFileSync(path.join(payload, asset)))) fail('engram.rb', pair?.[0] || asset, 'Formula URL/checksum does not match exact asset');
  }
  // Optional deterministic release notes, generated before publication.
  if (existsSync(path.join(payload, 'release-notes.md'))) {
    const notes = read(path.join(payload, 'release-notes.md'));
    files.push({file: 'release-notes.md', sha256: hash(notes)});
    await text('release-notes.md', notes, payload);
  }
} catch (error) { fail('candidate', error.message, 'Inventory failed'); }
finally { rmSync(scratch, {recursive: true, force: true}); }
const ok = !findings.some(f => !f.allowlisted);
console.log(JSON.stringify({check: 'A', version, ok, files, references, findings}, null, 2));
if (!ok) console.error(JSON.stringify({check: 'A', ok, findings: findings.filter(f => !f.allowlisted)}, null, 2));
process.exitCode = ok ? 0 : 1;
