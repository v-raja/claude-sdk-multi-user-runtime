import type { HookJSONOutput } from "@anthropic-ai/claude-code";

export interface AIQueryOptions {
  maxTurns?: number;
  cwd?: string;
  model?: string;
  allowedTools?: string[];
  appendSystemPrompt?: string;
  mcpServers?: any;
  hooks?: any;
  resume?: string;
  continue?: boolean;
}

export interface AIClientOptions extends AIQueryOptions {
  userDirectory?: string;
  envLoader?: any;
}