import * as path from "path";
import * as fs from "fs";

export class UserManager {
  private readonly userDataDir: string;

  constructor(baseDir?: string) {
    this.userDataDir = baseDir || path.join(process.cwd(), "user_data");
  }

  /**
   * Get the base directory for a specific user
   */
  getUserDirectory(userId: string): string {
    // Sanitize user ID to prevent directory traversal
    const sanitizedUserId = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!sanitizedUserId || sanitizedUserId !== userId) {
      throw new Error('Invalid user ID. Only alphanumeric characters, hyphens, and underscores are allowed.');
    }

    return path.join(this.userDataDir, sanitizedUserId);
  }

  /**
   * Get the environment directory for a specific user
   */
  getUserEnvDirectory(userId: string): string {
    return path.join(this.getUserDirectory(userId), "env");
  }

  /**
   * Get the data directory for a specific user
   */
  getUserDataDirectory(userId: string): string {
    return path.join(this.getUserDirectory(userId), "data");
  }

  /**
   * Get the custom scripts directory for a specific user
   */
  getUserScriptsDirectory(userId: string): string {
    return path.join(this.getUserDirectory(userId), "custom_scripts");
  }

  /**
   * Get the .claude directory for a specific user
   */
  getUserClaudeDirectory(userId: string): string {
    return path.join(this.getUserDirectory(userId), ".claude");
  }

  /**
   * Get the path to the user's environment file
   */
  getUserEnvFile(userId: string): string {
    return path.join(this.getUserEnvDirectory(userId), ".env");
  }

  /**
   * Get the path to the user's database file
   */
  getUserDatabasePath(userId: string): string {
    return path.join(this.getUserDataDirectory(userId), "data.db");
  }

  /**
   * Get the path to the user's profile file
   */
  getUserProfilePath(userId: string): string {
    return path.join(this.getUserDataDirectory(userId), "PROFILE.md");
  }

  /**
   * Initialize user directory structure if it doesn't exist
   */
  async initializeUserDirectories(userId: string, agentName: string = "agent"): Promise<void> {
    const userDir = this.getUserDirectory(userId);
    const envDir = this.getUserEnvDirectory(userId);
    const dataDir = this.getUserDataDirectory(userId);
    const scriptsDir = this.getUserScriptsDirectory(userId);
    const claudeDir = this.getUserClaudeDirectory(userId);

    // Create directories if they don't exist
    await fs.promises.mkdir(userDir, { recursive: true });
    await fs.promises.mkdir(envDir, { recursive: true });
    await fs.promises.mkdir(dataDir, { recursive: true });
    await fs.promises.mkdir(scriptsDir, { recursive: true });
    await fs.promises.mkdir(claudeDir, { recursive: true });

    // Create default .env file if it doesn't exist
    const envFile = this.getUserEnvFile(userId);
    if (!fs.existsSync(envFile)) {
      const defaultEnvContent = `# Environment Configuration for user: ${userId}
# Agent: ${agentName}
#
# Add your environment variables below:
# Example:
# API_KEY=your-api-key-here
# DATABASE_URL=your-database-url-here
`;
      await fs.promises.writeFile(envFile, defaultEnvContent);
    }

    // Create default profile if it doesn't exist
    const profileFile = this.getUserProfilePath(userId);
    if (!fs.existsSync(profileFile)) {
      const defaultProfileContent = `# User Profile: ${userId}

This is your personal ${agentName} profile. You can customize this file to help the AI understand your preferences and context.

## About You
- Name:
- Role:
- Time Zone:

## Preferences
- Communication style:
- Key priorities:

## Context
- Current projects:
- Important notes:

Feel free to update this profile to help your ${agentName} provide better, more personalized assistance.
`;
      await fs.promises.writeFile(profileFile, defaultProfileContent);
    }
  }

  /**
   * Check if a user directory exists
   */
  userExists(userId: string): boolean {
    try {
      const userDir = this.getUserDirectory(userId);
      return fs.existsSync(userDir);
    } catch {
      return false;
    }
  }

  /**
   * Get all existing user IDs
   */
  async getAllUsers(): Promise<string[]> {
    try {
      if (!fs.existsSync(this.userDataDir)) {
        return [];
      }

      const items = await fs.promises.readdir(this.userDataDir);
      const users: string[] = [];

      for (const item of items) {
        const itemPath = path.join(this.userDataDir, item);
        const stat = await fs.promises.stat(itemPath);
        if (stat.isDirectory()) {
          users.push(item);
        }
      }

      return users;
    } catch {
      return [];
    }
  }

  /**
   * Validate user ID format
   */
  isValidUserId(userId: string): boolean {
    if (!userId || typeof userId !== 'string') {
      return false;
    }

    // Only allow alphanumeric characters, hyphens, and underscores
    // Length between 1 and 50 characters
    const pattern = /^[a-zA-Z0-9_-]{1,50}$/;
    return pattern.test(userId);
  }

  /**
   * Delete user directory (use with caution)
   */
  async deleteUser(userId: string): Promise<void> {
    const userDir = this.getUserDirectory(userId);
    if (fs.existsSync(userDir)) {
      await fs.promises.rm(userDir, { recursive: true, force: true });
    }
  }

  /**
   * Get user data base directory
   */
  getUserDataBaseDir(): string {
    return this.userDataDir;
  }
}