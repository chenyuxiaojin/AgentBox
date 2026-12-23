// Attach the license files that accompany the Rust dependency versions in Cargo.lock.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { join, dirname } = require('node:path');
const base = process.argv[2];
if (!base || !base.endsWith('/AgentBox') || !fs.existsSync(join(base, 'target/release/abctl')))
  throw Error('Use scripts/package.sh');
const dir = join(base, 'licenses/rust');
fs.mkdirSync(dir, { recursive: true });
const metadata = JSON.parse(
  execFileSync(
    'cargo',
    [
      'metadata',
      '--offline',
      '--locked',
      '--format-version',
      '1',
      '--filter-platform',
      'aarch64-apple-darwin',
    ],
    { maxBuffer: 1024 * 1024 * 8 },
  ),
);
const rows = [];
for (const crate of metadata.packages.filter((x) => x.source)) {
  const crateDir = dirname(crate.manifest_path);
  const files = fs
    .readdirSync(crateDir)
    .filter(
      (name) => /^(licen[cs]e|copying|notice)/i.test(name) && fs.statSync(join(crateDir, name)).isFile(),
    );
  if (!files.length) throw Error('Missing notices for ' + crate.name);
  const name = crate.name + '-' + crate.version;
  fs.mkdirSync(join(dir, name));
  for (const file of files) fs.copyFileSync(join(crateDir, file), join(dir, name, file));
  rows.push(name + '\t' + crate.license);
}
fs.writeFileSync(join(dir, 'INDEX.txt'), rows.sort().join('\n') + '\n');
console.log(rows.length + ' crates with license files included');
