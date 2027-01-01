#!/usr/bin/env node
// Local candidate regression probes. Never build, tag or publish anything.
import { mkdtempSync, cpSync, appendFileSync, readFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync, execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [candidate, version] = process.argv.slice(2);
if (!candidate || !version) throw Error('Usage: node scripts/probe-check-a.mjs PAYLOAD VERSION');
const room = mkdtempSync(path.join(tmpdir(), 'engram-reference-probes-'));
const assets = ['engram-aarch64-apple-darwin', 'engram-x86_64-unknown-linux-gnu', 'engram-x86_64-pc-windows-msvc.exe'];
function probe(name, content, expected) {
  const payload = path.join(room, name);
  cpSync(path.resolve(candidate), payload, {recursive: true});
  // Recreate the failure surface: strings embedded in otherwise clean bytes.
  for (const asset of assets) appendFileSync(path.join(payload, asset), `\n${content}\n`);
  const sha = asset => createHash('sha256').update(readFileSync(path.join(payload, asset))).digest('hex');
  execFileSync(process.execPath, [path.join(root, '.github/scripts/write-homebrew-formula.mjs')], {
    env: {...process.env, VERSION: version, MAC_SHA: sha(assets[0]), LINUX_SHA: sha(assets[1]), OUT: path.join(payload, 'engram.rb')},
    stdio: 'pipe',
  });
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/check-a.mjs'), payload, version], {encoding: 'utf8'});
  const receipt = JSON.parse(result.stdout);
  if (receipt.ok !== expected || result.status !== (expected ? 0 : 1)) throw Error(`${name}: ${result.stderr || result.stdout}`);
  if (!expected) for (const host of content.split('\n')) {
    for (const asset of assets) if (!receipt.findings.some(f => f.file === asset && f.quote === host && f.reason === 'Internal hostname' && !f.allowlisted)) throw Error(`${name}: missing ${host} finding in ${asset}`);
  }
  console.log(`${name}: ${expected ? 'passes without findings' : 'blocks every injected private hostname in all native slots'}`);
}
try {
  probe('dotted-code-identifiers', 'None.internal\nSome.internal\nResult.internal', true);
  probe('private-hostnames', 'build.internal\nBUILD.INTERNAL\nbuild.local\nnode.lan\nhost.home.arpa\nnode.example.ts.net', false);
} finally { rmSync(room, {recursive: true, force: true}); }
