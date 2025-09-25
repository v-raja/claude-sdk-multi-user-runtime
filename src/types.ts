import type { ServerWebSocket } from "bun";
import type { SDKUserMessage, SDKMessage } from "@anthropic-ai/claude-code";

// WebSocket client type with user context
export type WSClient = ServerWebSocket<{
  sessionId: string;
  userId?: string;
}>;

// Base message types for WebSocket communication
export interface BaseMessage {
  type: string;
  userId?: string;
}

export interface ChatMessage extends BaseMessage {
  type: "chat";
  content: string;
  sessionId?: string;
  newConversation?: boolean;
}

export interface SubscribeMessage extends BaseMessage {
  type: "subscribe";
  sessionId: string;
}

export interface UnsubscribeMessage extends BaseMessage {
  type: "unsubscribe";
  sessionId: string;
}

export interface GetUsersMessage extends BaseMessage {
  type: "get_users";
}

export type IncomingMessage = ChatMessage | SubscribeMessage | UnsubscribeMessage | GetUsersMessage;

// Agent configuration
export interface AgentConfig {
  name: string;
  systemPrompt: string | ((userId: string) => string);
  allowedTools?: string[];
  mcpServers?: Record<string, any>;
  hooks?: any;
  requiredEnvVars?: string[];
  optionalEnvVars?: string[];
  maxTurns?: number;
  model?: string;

  // Custom handlers
  customHandlers?: {
    onUserMessage?: (message: string, context: UserContext) => Promise<void>;
    onSessionStart?: (session: any) => Promise<void>;
    onSessionEnd?: (session: any) => Promise<void>;
    onBroadcast?: (userId: string, message: any) => Promise<void>;
  };

  // Custom message types
  customMessageTypes?: {
    [key: string]: (ws: WSClient, data: any) => Promise<void>;
  };
}

// User context
export interface UserContext {
  userId: string;
  sessionId: string;
  userDirectory: string;
  profilePath: string;
  databasePath: string;
  env: UserEnvironment;
}

// User environment
export interface UserEnvironment {
  [key: string]: string | undefined;
}

// Re-export SDK types
export type { SDKUserMessage, SDKMessage };