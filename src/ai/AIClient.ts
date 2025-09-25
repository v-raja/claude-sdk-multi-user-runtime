import { query } from "@anthropic-ai/claude-code";
import type { HookJSONOutput } from "@anthropic-ai/claude-code";
import type { SDKMessage, SDKUserMessage, AgentConfig } from "../types";
import type { AIQueryOptions } from "./types";
import { UserManager } from "../user/UserManager";
import { EnvLoader } from "../user/EnvLoader";

export class AIClient {
  private userId: string;
  private config: AgentConfig;
  private defaultOptions: AIQueryOptions;
  private userManager: UserManager;
  private envLoader: EnvLoader;

  constructor(userId: string, config: AgentConfig, envLoader?: EnvLoader) {
    this.userId = userId;
    this.config = config;
    this.userManager = new UserManager();
    this.envLoader = envLoader || new EnvLoader(this.userManager);

    // Build default options
    this.defaultOptions = {
      maxTurns: config.maxTurns || 100,
      cwd: this.userManager.getUserDirectory(userId),
      model: config.model || "opus",
      allowedTools: config.allowedTools || [
        "Task", "Bash", "Glob", "Grep", "LS", "ExitPlanMode", "Read", "Edit",
        "MultiEdit", "Write", "NotebookEdit", "WebFetch", "TodoWrite",
        "WebSearch", "BashOutput", "KillBash"
      ],
      appendSystemPrompt: this.createSystemPrompt(userId),
      mcpServers: config.mcpServers,
      hooks: config.hooks
    };
  }

  private createSystemPrompt(userId: string): string {
    const basePrompt = typeof this.config.systemPrompt === 'function'
      ? this.config.systemPrompt(userId)
      : this.config.systemPrompt;

    const userProfilePath = this.userManager.getUserProfilePath(userId);

    return `${basePrompt}

## User Context
- User ID: ${userId}
- Working Directory: ${this.userManager.getUserDirectory(userId)}
- Profile Path: ${userProfilePath}
- Database Path: ${this.userManager.getUserDatabasePath(userId)}

You are operating in a multi-user environment. All file operations should be relative to the user's working directory.
The user's profile and preferences can be found in their PROFILE.md file.`;
  }

  async *queryStream(
    prompt: string | AsyncIterable<SDKUserMessage>,
    options?: Partial<AIQueryOptions>
  ): AsyncIterable<SDKMessage> {
    // Load user environment and apply it for this query
    const userEnv = await this.envLoader.loadUserEnv(this.userId);
    const restoreEnv = this.envLoader.applyUserEnvToProcess(userEnv);

    try {
      const mergedOptions = { ...this.defaultOptions, ...options };

      for await (const message of query({
        prompt,
        options: mergedOptions
      })) {
        yield message;
      }
    } finally {
      // Restore original environment
      restoreEnv();
    }
  }

  async querySingle(prompt: string, options?: Partial<AIQueryOptions>): Promise<{
    messages: SDKMessage[];
    cost: number;
    duration: number;
  }> {
    const messages: SDKMessage[] = [];
    let totalCost = 0;
    let duration = 0;

    for await (const message of this.queryStream(prompt, options)) {
      messages.push(message);

      if (message.type === "result" && message.subtype === "success") {
        totalCost = message.total_cost_usd;
        duration = message.duration_ms;
      }
    }

    return { messages, cost: totalCost, duration };
  }

  /**
   * Get the user ID this client is associated with
   */
  getUserId(): string {
    return this.userId;
  }

  /**
   * Get the user's working directory
   */
  getUserWorkingDirectory(): string {
    return this.userManager.getUserDirectory(this.userId);
  }

  /**
   * Update the system prompt to include fresh user profile information
   */
  async refreshSystemPrompt(): Promise<void> {
    this.defaultOptions.appendSystemPrompt = this.createSystemPrompt(this.userId);
  }
}