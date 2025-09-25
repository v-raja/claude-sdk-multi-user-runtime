// Main runtime
export { AgentRuntime, type RuntimeOptions } from "./AgentRuntime";

// Core types
export type {
  AgentConfig,
  UserContext,
  UserEnvironment,
  WSClient,
  ChatMessage,
  SubscribeMessage,
  UnsubscribeMessage,
  IncomingMessage,
  SDKMessage,
  SDKUserMessage
} from "./types";

// WebSocket components
export { WebSocketHandler } from "./websocket/WebSocketHandler";
export type { WebSocketMessage, SessionInfo, ErrorMessage } from "./websocket/types";

// Session management
export { UserSession } from "./session/UserSession";
export { MessageQueue } from "./session/MessageQueue";

// User management
export { UserManager } from "./user/UserManager";
export { EnvLoader } from "./user/EnvLoader";

// AI components
export { AIClient } from "./ai/AIClient";
export type { AIQueryOptions, AIClientOptions } from "./ai/types";

// Version
export const VERSION = "1.0.0";