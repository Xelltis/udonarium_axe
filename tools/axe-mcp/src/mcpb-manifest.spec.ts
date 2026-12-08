import { AGENT_BRIDGE_PORT } from '@axe/core/agent/agent-protocol';

import { MCPB_ICON, MCPB_MANIFEST_VERSION, MCPB_SERVER_ENTRY, type McpbManifest, mcpbManifest } from './mcpb-manifest';
import { readOptions } from './options';

const PLACEHOLDER = /\$\{user_config\.([^}]+)\}/g;

/** The settings a manifest's command names, by their keys. */
function namedSettings(manifest: McpbManifest): string[] {
  const { args, env } = manifest.server.mcp_config;
  return [...args, ...Object.values(env)].flatMap((text) => [...text.matchAll(PLACEHOLDER)].map((match) => match[1]!));
}

/** The command an app installing the bundle runs, with the settings given, or their defaults where left out. */
function runWith(manifest: McpbManifest, given: Readonly<Record<string, string | number>> = {}) {
  const valueOf = (key: string) => String(given[key] ?? manifest.user_config[key]!.default);
  const fill = (text: string) =>
    text.replace('${__dirname}', '/extensions/axe').replace(PLACEHOLDER, (_whole, key: string) => valueOf(key));
  const { args, env } = manifest.server.mcp_config;
  return {
    args: args.map(fill),
    env: Object.fromEntries(Object.entries(env).map(([name, text]) => [name, fill(text)])),
  };
}

describe('mcpbManifest', () => {
  it('names the version of Axe it is built with, the spec it keeps to and the bridge it runs', () => {
    const manifest = mcpbManifest('1.84.0');

    expect(manifest.manifest_version).toBe(MCPB_MANIFEST_VERSION);
    expect(manifest.manifest_version).toBe('0.3');
    expect(manifest.version).toBe('1.84.0');
    expect(manifest.name).toMatch(/^[a-z0-9-]+$/);
    expect(manifest.icon).toBe(MCPB_ICON);
    expect(manifest.server).toEqual({
      type: 'node',
      entry_point: MCPB_SERVER_ENTRY,
      mcp_config: {
        command: 'node',
        args: ['${__dirname}/server/axe-mcp.mjs', '--port', '${user_config.port}'],
        env: { AXE_MCP_ALLOW_ORIGINS: '${user_config.allow_origins}', AXE_MCP_FILES_DIR: '${user_config.files_dir}' },
      },
    });
    expect(manifest.compatibility.runtimes.node).toBe('>=22.0.0');
  });

  it('asks for the tab’s port, more pages of Axe and the folder for files, each with a default', () => {
    const manifest = mcpbManifest('1.84.0');

    expect(Object.keys(manifest.user_config)).toEqual(['port', 'allow_origins', 'files_dir']);
    expect(manifest.user_config['port']).toMatchObject({
      type: 'number',
      default: AGENT_BRIDGE_PORT,
      min: 1,
      max: 65535,
    });
    expect(manifest.user_config['allow_origins']).toMatchObject({ type: 'string', default: '' });
    expect(manifest.user_config['files_dir']).toMatchObject({ type: 'directory', default: '' });
    expect(new Set(namedSettings(manifest))).toEqual(new Set(Object.keys(manifest.user_config)));
  });

  it('runs the bridge as it runs with no options when every setting is left at its default, but with no folder for files', () => {
    const { args, env } = runWith(mcpbManifest('1.84.0'));

    expect(args[0]).toBe('/extensions/axe/server/axe-mcp.mjs');
    expect(readOptions(args.slice(1), env)).toEqual({ ...readOptions([], {}), filesDir: null });
  });

  it('hands each setting given on to the bridge as the option it stands for', () => {
    const { args, env } = runWith(mcpbManifest('1.84.0'), {
      port: 47620,
      allow_origins: 'https://example.com, https://axe.example.org',
      files_dir: '/home/someone/sessions',
    });

    expect(readOptions(args.slice(1), env)).toMatchObject({
      port: 47620,
      origins: expect.arrayContaining(['https://example.com', 'https://axe.example.org']),
      filesDir: '/home/someone/sessions',
    });
  });

  it('keeps every secret out: no sensitive setting, and none of the bridge’s keys or token in the environment', () => {
    const manifest = mcpbManifest('1.84.0');

    expect(Object.values(manifest.user_config).some((option) => 'sensitive' in option)).toBe(false);
    expect(JSON.stringify(manifest)).not.toMatch(/TOKEN|API_KEY/);
  });
});
