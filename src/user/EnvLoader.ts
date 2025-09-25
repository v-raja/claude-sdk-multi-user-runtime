import * as fs from "fs";
import { UserManager } from "./UserManager";
import type { UserEnvironment, AgentConfig } from "../types";

export class EnvLoader {
  private userEnvCache: Map<string, UserEnvironment> = new Map();
  private cacheTimestamps: Map<string, number> = new Map();
  private readonly cacheTTL = 60000; // 1 minute cache
  private userManager: UserManager;
  private agentConfig?: AgentConfig;

  constructor(userManager?: UserManager, agentConfig?: AgentConfig) {
    this.userManager = userManager || new UserManager();
    this.agentConfig = agentConfig;
  }

  /**
   * Load environment variables for a specific user
   */
  async loadUserEnv(userId: string): Promise<UserEnvironment> {
    // Check cache first
    const cached = this.getCachedEnv(userId);
    if (cached) {
      return cached;
    }

    // Initialize user directories if they don't exist
    await this.userManager.initializeUserDirectories(userId);

    const envFile = this.userManager.getUserEnvFile(userId);
    const env: UserEnvironment = {};

    try {
      if (fs.existsSync(envFile)) {
        const envContent = await fs.promises.readFile(envFile, 'utf8');
        const lines = envContent.split('\n');

        for (const line of lines) {
          const trimmed = line.trim();

          // Skip empty lines and comments
          if (!trimmed || trimmed.startsWith('#')) {
            continue;
          }

          // Parse key=value pairs
          const equalIndex = trimmed.indexOf('=');
          if (equalIndex > 0) {
            const key = trimmed.substring(0, equalIndex).trim();
            let value = trimmed.substring(equalIndex + 1).trim();

            // Remove quotes if present
            if ((value.startsWith('"') && value.endsWith('"')) ||
                (value.startsWith("'") && value.endsWith("'"))) {
              value = value.substring(1, value.length - 1);
            }

            env[key] = value;
          }
        }
      }
    } catch (error) {
      console.error(`Error loading environment for user ${userId}:`, error);
    }

    // Cache the result
    this.userEnvCache.set(userId, env);
    this.cacheTimestamps.set(userId, Date.now());

    return env;
  }

  /**
   * Get cached environment if still valid
   */
  private getCachedEnv(userId: string): UserEnvironment | null {
    const cached = this.userEnvCache.get(userId);
    const timestamp = this.cacheTimestamps.get(userId);

    if (cached && timestamp && (Date.now() - timestamp) < this.cacheTTL) {
      return cached;
    }

    // Remove stale cache
    this.userEnvCache.delete(userId);
    this.cacheTimestamps.delete(userId);
    return null;
  }

  /**
   * Clear cache for a specific user
   */
  clearUserCache(userId: string): void {
    this.userEnvCache.delete(userId);
    this.cacheTimestamps.delete(userId);
  }

  /**
   * Clear all cached environments
   */
  clearAllCache(): void {
    this.userEnvCache.clear();
    this.cacheTimestamps.clear();
  }

  /**
   * Validate that required environment variables are present
   * Uses AgentConfig's requiredEnvVars if available, otherwise falls back to provided required array
   */
  validateEnv(env: UserEnvironment, required?: string[]): { valid: boolean; missing: string[] } {
    const requiredVars = required || this.agentConfig?.requiredEnvVars || [];
    const missing: string[] = [];

    for (const key of requiredVars) {
      if (!env[key] || env[key]?.trim() === '') {
        missing.push(key);
      }
    }

    return {
      valid: missing.length === 0,
      missing
    };
  }

  /**
   * Apply user environment to process.env temporarily
   * Returns a cleanup function to restore original values
   */
  applyUserEnvToProcess(env: UserEnvironment): () => void {
    const originalValues: { [key: string]: string | undefined } = {};

    // Store original values and apply new ones
    for (const [key, value] of Object.entries(env)) {
      if (value !== undefined) {
        originalValues[key] = process.env[key];
        process.env[key] = value;
      }
    }

    // Return cleanup function
    return () => {
      for (const [key, originalValue] of Object.entries(originalValues)) {
        if (originalValue === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = originalValue;
        }
      }
    };
  }

  /**
   * Create a new environment object that combines user env with current process.env
   * User env takes precedence
   */
  createMergedEnv(userEnv: UserEnvironment): NodeJS.ProcessEnv {
    return {
      ...process.env,
      ...userEnv
    };
  }


  /**
   * Save environment variables to user's .env file
   */
  async saveUserEnv(userId: string, env: UserEnvironment): Promise<void> {
    const envFile = this.userManager.getUserEnvFile(userId);
    let content = '';

    // Add header
    content += `# Environment Configuration for user: ${userId}\n`;
    content += `# Last updated: ${new Date().toISOString()}\n\n`;

    // Add each environment variable
    for (const [key, value] of Object.entries(env)) {
      if (value !== undefined) {
        // Escape quotes in value
        const escapedValue = value.includes(' ') || value.includes('"')
          ? `"${value.replace(/"/g, '\\"')}"`
          : value;
        content += `${key}=${escapedValue}\n`;
      }
    }

    await fs.promises.writeFile(envFile, content);

    // Clear cache for this user
    this.clearUserCache(userId);
  }
}