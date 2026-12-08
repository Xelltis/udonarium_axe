import { AGENT_BRIDGE_PORT } from '@axe/core/agent/agent-protocol';

/** The version of the MCP Bundle manifest spec the manifest keeps to. */
export const MCPB_MANIFEST_VERSION = '0.3';

/** Where the bundled bridge sits inside the bundle. */
export const MCPB_SERVER_ENTRY = 'server/axe-mcp.mjs';

/** Where the icon sits inside the bundle. */
export const MCPB_ICON = 'icon.png';

/** A setting the app installing the bundle asks the person for, as the manifest spec shapes it. */
export interface McpbUserConfigOption {
  readonly type: 'string' | 'number' | 'boolean' | 'directory' | 'file';
  readonly title: string;
  readonly description: string;
  readonly default: string | number;
  readonly min?: number;
  readonly max?: number;
}

/** The manifest.json of the bundle, with the fields of the manifest spec it fills. */
export interface McpbManifest {
  readonly manifest_version: string;
  readonly name: string;
  readonly display_name: string;
  readonly version: string;
  readonly description: string;
  readonly author: { readonly name: string; readonly url: string };
  readonly repository: { readonly type: 'git'; readonly url: string };
  readonly homepage: string;
  readonly documentation: string;
  readonly support: string;
  readonly icon: string;
  readonly license: string;
  readonly keywords: readonly string[];
  readonly server: {
    readonly type: 'node';
    readonly entry_point: string;
    readonly mcp_config: {
      readonly command: 'node';
      readonly args: readonly string[];
      readonly env: Readonly<Record<string, string>>;
    };
  };
  readonly tools_generated: boolean;
  readonly prompts_generated: boolean;
  readonly compatibility: { readonly runtimes: { readonly node: string } };
  readonly user_config: Readonly<Record<string, McpbUserConfigOption>>;
}

const REPOSITORY = 'https://github.com/Xelltis/udonarium_axe';
const MANUAL = 'https://xelltis.github.io/udonarium_axe/manual/ai-link';

/**
 * The manifest of the bridge packed as an MCP Bundle, for Claude Desktop and any other app that installs
 * one: the app runs the bridge with its own Node over standard input and output, as `node axe-mcp.mjs`
 * is run when registered by hand. The settings the app asks for are the bridge's own options, each
 * handed on as the bridge reads it and each given a default that means what leaving the option out
 * means: an app leaves a setting with no value as the text of its placeholder, which the bridge would
 * refuse to start with. A setting that may be empty goes in the environment, where an app puts an
 * empty value as it is, rather than in the arguments, where it may keep the placeholder instead. No
 * secret is asked for: the bearer token and the API keys belong to the ways of running the bridge an
 * app installing a bundle does not use.
 */
export function mcpbManifest(version: string): McpbManifest {
  return {
    manifest_version: MCPB_MANIFEST_VERSION,
    name: 'udonarium-axe',
    display_name: 'Udonarium Axe',
    version,
    description:
      'Lets the AI read and play a tab of Udonarium Axe, a table for tabletop role-playing games, ' +
      'through the seat that tab holds.',
    author: { name: 'SavageChieftain / Xelltis', url: REPOSITORY },
    repository: { type: 'git', url: `${REPOSITORY}.git` },
    homepage: REPOSITORY,
    documentation: MANUAL,
    support: `${REPOSITORY}/issues`,
    icon: MCPB_ICON,
    license: 'MIT',
    keywords: ['trpg', 'tabletop', 'udonarium'],
    server: {
      type: 'node',
      entry_point: MCPB_SERVER_ENTRY,
      mcp_config: {
        command: 'node',
        args: [`\${__dirname}/${MCPB_SERVER_ENTRY}`, '--port', '${user_config.port}'],
        env: {
          AXE_MCP_ALLOW_ORIGINS: '${user_config.allow_origins}',
          AXE_MCP_FILES_DIR: '${user_config.files_dir}',
        },
      },
    },
    tools_generated: true,
    prompts_generated: true,
    compatibility: { runtimes: { node: '>=22.0.0' } },
    user_config: {
      port: {
        type: 'number',
        title: 'Bridge port',
        description:
          `The port the tab of Axe connects to the bridge on, ${AGENT_BRIDGE_PORT} unless changed. ` +
          'Set "Bridge port" in the AI link panel of Axe to the same number.',
        default: AGENT_BRIDGE_PORT,
        min: 1,
        max: 65535,
      },
      allow_origins: {
        type: 'string',
        title: 'More pages of Axe',
        description:
          'Pages of Axe served on a server of your own to accept a tab from, such as https://example.com, ' +
          'separated by commas. Leave it empty for the official pages only.',
        default: '',
      },
      files_dir: {
        type: 'directory',
        title: 'Folder for files',
        description:
          'The folder the AI may read pictures from and save rooms to; a path leading out of it is refused. ' +
          'Left empty, or set to the top of a disk or the home folder itself, the AI reads and saves no file.',
        default: '',
      },
    },
  };
}
