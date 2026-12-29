import { inject, Injectable } from '@angular/core';
import { AgentToolRunner } from '@axe/application/agent/agent-tool-runner.service';
import type { HeldExtension } from '@axe/application/extension/extension-shelf.service';
import type { AgentOutcome } from '@axe/core/agent/agent-error';
import type { AgentErrorCode } from '@axe/core/agent/agent-protocol';
import { AGENT_TOOLS, type AgentToolDefinition, agentToolOf, isReadOnlyTool } from '@axe/core/agent/agent-tools';
import { ChangeCount } from '@axe/domain/extension/extension-rules';
import { AgentToolsSetup } from '@axe/features/agent-tools/agent-tools-setup.service';

/**
 * Whether an extension may ask for a tool at all: none that takes or gives a file of the person's computer, keeps
 * something for them, only waits, or reaches a site of its own accord, as an extension reaches those it was let and no
 * other way.
 */
export function isForExtensions(tool: AgentToolDefinition): boolean {
  return !tool.localFile && !tool.keepsHere && !tool.waits && !tool.openWorld;
}

/** The tools an extension asks for that there are, the ones that only read before the ones that change something. */
export function toolsAskedFor(names: readonly string[]): AgentToolDefinition[] {
  const asked = AGENT_TOOLS.filter((tool) => names.includes(tool.name) && isForExtensions(tool));
  return [...asked].sort((a, b) => Number(isReadOnlyTool(b)) - Number(isReadOnlyTool(a)));
}

/** What came of a call, and whether the extension makes so many changes that it is to be stopped. */
export interface ExtensionAnswer {
  readonly outcome: AgentOutcome;
  readonly isWild: boolean;
}

/**
 * Runs what an extension calls, as this seat and no more than its reader lets it: the tool has to be one it asked for
 * and was granted, and what changes something is counted. The rest is weighed as it is for an AI on this seat (see
 * `AgentToolRunner`): what the input holds, and what the seat's own role may do.
 */
@Injectable({ providedIn: 'root' })
export class ExtensionRunnerService {
  private readonly runner = inject(AgentToolRunner);
  private readonly setup = inject(AgentToolsSetup);
  private readonly counts = new Map<string, ChangeCount>();

  async call(extension: HeldExtension, name: string, args: unknown, signal: AbortSignal): Promise<ExtensionAnswer> {
    const refuse = (code: AgentErrorCode, message: string, isWild = false): ExtensionAnswer => ({
      outcome: { ok: false, error: { code, message } },
      isWild,
    });
    const tool = agentToolOf(name);
    if (!tool || !isForExtensions(tool)) return refuse('unknown_tool', `There is no tool named ${name}.`);
    if (!extension.manifest.tools.includes(name)) {
      return refuse('not_allowed', `The manifest of this extension does not ask for ${name}.`);
    }
    if (!extension.granted.includes(name)) return refuse('not_allowed', `The reader has not allowed ${name}.`);
    if (typeof args !== 'object' || args === null || Array.isArray(args)) {
      return refuse('invalid_input', 'The input has to be an object.');
    }
    const isReading = isReadOnlyTool(tool);
    if (!isReading && !this.countOf(extension.id).take(Date.now())) {
      return refuse('not_allowed', 'Too many changes in a short time.', true);
    }
    this.setup.ensure();
    const input = args as Record<string, unknown>;
    return { outcome: await this.runner.run(name, input, isReading ? 'read' : 'write', signal), isWild: false };
  }

  private countOf(id: string): ChangeCount {
    const count = this.counts.get(id) ?? new ChangeCount();
    this.counts.set(id, count);
    return count;
  }
}
