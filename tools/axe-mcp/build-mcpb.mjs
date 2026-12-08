#!/usr/bin/env node
// Packs the bridge build.mjs bundled, dist/axe-mcp.mjs as it is, into dist/axe-mcp.mcpb: an MCP Bundle,
// the zip of a manifest.json and the server that Claude Desktop installs as an extension. The manifest
// comes from src/mcpb-manifest.ts, bundled with esbuild as build.mjs bundles the bridge; the zip is made
// with fflate, as scripts/zip-dist.mjs makes the zip of Axe, so this adds no dependency.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { strToU8, zipSync } from 'fflate';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const bridge = resolve(here, 'dist/axe-mcp.mjs');
const outfile = resolve(here, 'dist/axe-mcp.mcpb');
const icon = resolve(root, 'src/assets/icons/icon-512.png');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

if (!existsSync(bridge)) {
  console.error('tools/axe-mcp/dist/axe-mcp.mjs is not there: run npm run build:mcp first');
  process.exit(1);
}
const server = readFileSync(bridge);
const banner = server.subarray(0, 512).toString('utf8');
if (!banner.includes(`Udonarium Axe MCP bridge ${version}.`)) {
  console.error(`tools/axe-mcp/dist/axe-mcp.mjs was not built for ${version}: run npm run build:mcp again`);
  process.exit(1);
}

const bundled = await build({
  absWorkingDir: here,
  entryPoints: [resolve(here, 'src/mcpb-manifest.ts')],
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  tsconfig: resolve(here, 'tsconfig.json'),
  logLevel: 'warning',
});
const source = Buffer.from(bundled.outputFiles[0].contents).toString('base64');
const { MCPB_ICON, MCPB_SERVER_ENTRY, mcpbManifest } = await import(`data:text/javascript;base64,${source}`);

const manifest = mcpbManifest(version);
const archive = zipSync(
  {
    'manifest.json': strToU8(`${JSON.stringify(manifest, null, 2)}\n`),
    [MCPB_SERVER_ENTRY]: server,
    [MCPB_ICON]: readFileSync(icon),
  },
  { level: 9 }
);
writeFileSync(outfile, archive);
console.log(`Built tools/axe-mcp/dist/axe-mcp.mcpb (${version}, ${(archive.length / 1024 / 1024).toFixed(2)} MB)`);
