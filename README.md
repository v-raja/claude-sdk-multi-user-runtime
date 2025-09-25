# @claude-sdk/multi-user-runtime

A powerful, reusable runtime package for building multi-user Claude SDK agents with WebSocket communication, isolated file systems, and environment management.

## Features

- 🌐 **Multi-user WebSocket Architecture** - Real-time bidirectional communication with multiple concurrent users
- 🔒 **User Isolation** - Each user has their own isolated file system and environment variables
- 💬 **Session Management** - Persistent multi-turn conversations with session resumption
- 🎛️ **Environment Management** - Per-user environment variables with automatic loading and validation
- 📁 **File System Organization** - Structured user directories for data, scripts, and configuration
- 🔌 **Extensible Design** - Easy to extend with custom handlers and message types
- 🛠️ **Built-in Tools** - Integrated with Claude SDK tools and MCP servers

## Installation

```bash
npm install @claude-sdk/multi-user-runtime
# or
bun add @claude-sdk/multi-user-runtime
```

## Quick Start

### 1. Create Your Agent Configuration

```typescript
import type { AgentConfig } from "@claude-sdk/multi-user-runtime";

const myAgentConfig: AgentConfig = {
  name: "my-agent",

  systemPrompt: "You are a helpful assistant...",

  allowedTools: [
    "Task", "Bash", "Read", "Write", "Edit"
  ],

  requiredEnvVars: ["API_KEY"],

  model: "opus",
  maxTurns: 100
};
```

### 2. Start the Runtime

```typescript
import { AgentRuntime } from "@claude-sdk/multi-user-runtime";

const runtime = new AgentRuntime(myAgentConfig, {
  port: 3000,
  host: "localhost"
});

await runtime.start();
```

### 3. Connect via WebSocket

```javascript
const ws = new WebSocket('ws://localhost:3000/ws');

ws.onopen = () => {
  // Send a chat message
  ws.send(JSON.stringify({
    type: 'chat',
    userId: 'user123',
    content: 'Hello, agent!'
  }));
};

ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  console.log('Received:', message);
};
```

## User Directory Structure

Each user gets an isolated directory structure:

```
user_data/
└── {userId}/
    ├── env/
    │   └── .env          # User-specific environment variables
    ├── data/
    │   ├── PROFILE.md    # User profile and preferences
    │   └── data.db       # User-specific database
    ├── custom_scripts/   # User's custom scripts
    └── .claude/          # Claude-specific data
```

## Advanced Usage

### Custom WebSocket Handler

Extend the base `WebSocketHandler` to add custom functionality:

```typescript
import { WebSocketHandler, type WSClient } from "@claude-sdk/multi-user-runtime";

export class CustomHandler extends WebSocketHandler {
  async onMessage(ws: WSClient, message: string) {
    const data = JSON.parse(message);

    // Handle custom message types
    if (data.type === 'custom') {
      // Your custom logic here
      ws.send(JSON.stringify({
        type: 'custom_response',
        data: 'processed'
      }));
      return;
    }

    // Fall back to default handling
    await super.onMessage(ws, message);
  }
}
```

### Custom Hooks

Add hooks to intercept and modify tool usage:

```typescript
const config: AgentConfig = {
  name: "my-agent",
  systemPrompt: "...",

  hooks: {
    PreToolUse: [
      {
        matcher: "Write|Edit",
        hooks: [
          async (input) => {
            // Validate or modify tool input
            console.log('Tool being used:', input.tool_name);
            return { continue: true };
          }
        ]
      }
    ]
  }
};
```

### Custom Message Types

Register custom WebSocket message handlers:

```typescript
const config: AgentConfig = {
  name: "my-agent",
  systemPrompt: "...",

  customMessageTypes: {
    'ping': async (ws, data) => {
      ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
    }
  }
};
```

### Environment Variables

Users configure their environment in `user_data/{userId}/env/.env`:

```env
API_KEY=your-api-key
DATABASE_URL=your-database-url
CUSTOM_CONFIG=value
```

The runtime automatically loads and validates these variables:

```typescript
const config: AgentConfig = {
  requiredEnvVars: ["API_KEY", "DATABASE_URL"],
  optionalEnvVars: ["CUSTOM_CONFIG"]
};
```

## WebSocket Protocol

### Client → Server Messages

#### Chat Message
```json
{
  "type": "chat",
  "userId": "user123",
  "content": "Your message here",
  "sessionId": "optional-session-id",
  "newConversation": false
}
```

#### Subscribe to Session
```json
{
  "type": "subscribe",
  "userId": "user123",
  "sessionId": "session-id"
}
```

#### Get Users List
```json
{
  "type": "get_users"
}
```

### Server → Client Messages

#### Assistant Message
```json
{
  "type": "assistant_message",
  "content": "Assistant's response",
  "sessionId": "session-id",
  "userId": "user123"
}
```

#### Tool Usage
```json
{
  "type": "tool_use",
  "toolName": "Read",
  "toolId": "tool-id",
  "toolInput": {},
  "sessionId": "session-id",
  "userId": "user123"
}
```

#### Error
```json
{
  "type": "error",
  "error": "Error message",
  "sessionId": "session-id",
  "userId": "user123"
}
```

## API Reference

### AgentRuntime

The main runtime class for starting your agent.

```typescript
class AgentRuntime {
  constructor(config: AgentConfig, options?: RuntimeOptions)
  async start(port?: number): Promise<void>
  async stop(): Promise<void>
  broadcastToUser(userId: string, message: any): void
}
```

### AgentConfig

Configuration for your agent:

```typescript
interface AgentConfig {
  name: string;
  systemPrompt: string | ((userId: string) => string);
  allowedTools?: string[];
  mcpServers?: Record<string, any>;
  hooks?: any;
  requiredEnvVars?: string[];
  optionalEnvVars?: string[];
  maxTurns?: number;
  model?: string;
  customHandlers?: {
    onUserMessage?: (message: string, context: UserContext) => Promise<void>;
    onSessionStart?: (session: any) => Promise<void>;
    onSessionEnd?: (session: any) => Promise<void>;
    onBroadcast?: (userId: string, message: any) => Promise<void>;
  };
  customMessageTypes?: Record<string, (ws: WSClient, data: any) => Promise<void>>;
}
```

### UserManager

Manages user directories and profiles:

```typescript
class UserManager {
  getUserDirectory(userId: string): string
  getUserEnvFile(userId: string): string
  getUserProfilePath(userId: string): string
  async initializeUserDirectories(userId: string): Promise<void>
  async getAllUsers(): Promise<string[]>
  isValidUserId(userId: string): boolean
}
```

### EnvLoader

Handles user environment variables:

```typescript
class EnvLoader {
  async loadUserEnv(userId: string): Promise<UserEnvironment>
  validateEnv(env: UserEnvironment, required: string[]): ValidationResult
  applyUserEnvToProcess(env: UserEnvironment): () => void
  async saveUserEnv(userId: string, env: UserEnvironment): Promise<void>
}
```

## Example: Email Agent

Here's how the email agent uses this runtime:

```typescript
import { AgentRuntime, type AgentConfig } from "@claude-sdk/multi-user-runtime";

const emailConfig: AgentConfig = {
  name: "email-agent",
  systemPrompt: "You are an email management assistant...",
  allowedTools: ["mcp__email__search_inbox", "mcp__email__read_emails"],
  requiredEnvVars: ["IMAP_HOST", "IMAP_PORT", "EMAIL_ADDRESS", "EMAIL_APP_PASSWORD"],
  mcpServers: {
    "email": emailMcpServer
  }
};

const runtime = new AgentRuntime(emailConfig);
await runtime.start(3000);
```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT