import type { WSClient, SDKMessage, AgentConfig } from "../types";
import { MessageQueue } from "./MessageQueue";
import { AIClient } from "../ai/AIClient";
import { EnvLoader } from "../user/EnvLoader";
import { UserManager } from "../user/UserManager";

export class UserSession {
  public readonly id: string;
  public readonly userId: string;
  private messageQueue: MessageQueue<SDKMessage>;
  private queryPromise: Promise<void> | null = null;
  private subscribers: Set<WSClient> = new Set();
  private messageCount = 0;
  private aiClient: AIClient;
  private sdkSessionId: string | null = null;
  private config: AgentConfig;

  constructor(id: string, userId: string, config: AgentConfig, envLoader?: EnvLoader) {
    this.id = id;
    this.userId = userId;
    this.config = config;
    this.messageQueue = new MessageQueue();
    this.aiClient = new AIClient(userId, config, envLoader);
  }

  // Process a single user message
  async addUserMessage(content: string): Promise<void> {
    if (this.queryPromise) {
      // Queue is busy, wait for it
      await this.queryPromise;
    }

    this.messageCount++;
    console.log(`Processing message ${this.messageCount} in session ${this.id} for user ${this.userId}`);

    this.queryPromise = (async () => {
      try {
        // Use resume for multi-turn, continue for first message
        const options = this.sdkSessionId
          ? { resume: this.sdkSessionId }
          : {};

        for await (const message of this.aiClient.queryStream(content, options)) {
          this.broadcastToSubscribers(message);

          // Capture SDK session ID for multi-turn
          if (message.type === 'system' && message.subtype === 'init') {
            this.sdkSessionId = message.session_id;
            console.log(`Captured SDK session ID: ${this.sdkSessionId} for user ${this.userId}`);
          }

          // Check if conversation ended with a result
          if (message.type === 'result') {
            console.log(`Result received for user ${this.userId}, ready for next user message`);
          }
        }
      } catch (error) {
        console.error(`Error in session ${this.id} for user ${this.userId}:`, error);
        this.broadcastError("Query failed: " + (error as Error).message);
      } finally {
        this.queryPromise = null;
      }
    })();

    await this.queryPromise;
  }

  // Subscribe a WebSocket client to this session
  subscribe(client: WSClient) {
    this.subscribers.add(client);
    client.data.sessionId = this.id;
    client.data.userId = this.userId;

    // Send session info to new subscriber
    client.send(JSON.stringify({
      type: 'session_info',
      sessionId: this.id,
      userId: this.userId,
      messageCount: this.messageCount,
      isActive: this.queryPromise !== null
    }));
  }

  // Unsubscribe a WebSocket client from this session
  unsubscribe(client: WSClient) {
    this.subscribers.delete(client);
  }

  // Broadcast a message to all subscribers
  private broadcastToSubscribers(message: SDKMessage) {
    let wsMessage: any = null;

    if (message.type === "assistant") {
      // Stream assistant responses
      const content = message.message.content;
      if (typeof content === 'string') {
        wsMessage = {
          type: 'assistant_message',
          content: content,
          sessionId: this.id,
          userId: this.userId
        };
      } else if (Array.isArray(content)) {
        // Handle content blocks
        for (const block of content) {
          if (block.type === 'text') {
            wsMessage = {
              type: 'assistant_message',
              content: block.text,
              sessionId: this.id,
              userId: this.userId
            };
          } else if (block.type === 'tool_use') {
            wsMessage = {
              type: 'tool_use',
              toolName: block.name,
              toolId: block.id,
              toolInput: block.input,
              sessionId: this.id,
              userId: this.userId
            };
          } else if (block.type === 'tool_result') {
            wsMessage = {
              type: 'tool_result',
              toolUseId: block.tool_use_id,
              content: block.content,
              isError: block.is_error,
              sessionId: this.id,
              userId: this.userId
            };
          }
          if (wsMessage) {
            this.broadcast(wsMessage);
          }
        }
        return; // Already broadcasted block by block
      }
    } else if (message.type === "result") {
      if (message.subtype === "success") {
        wsMessage = {
          type: 'result',
          success: true,
          result: message.result,
          cost: message.total_cost_usd,
          duration: message.duration_ms,
          sessionId: this.id,
          userId: this.userId
        };
      } else {
        wsMessage = {
          type: 'result',
          success: false,
          error: message.subtype,
          sessionId: this.id,
          userId: this.userId
        };
      }
    } else if (message.type === "system") {
      wsMessage = {
        type: 'system',
        subtype: message.subtype,
        sessionId: this.id,
        userId: this.userId,
        data: message
      };
    } else if (message.type === "user") {
      // Echo user messages to subscribers
      wsMessage = {
        type: 'user_message',
        content: message.message.content,
        sessionId: this.id,
        userId: this.userId
      };
    }

    if (wsMessage) {
      this.broadcast(wsMessage);
    }
  }

  private broadcast(message: any) {
    const messageStr = JSON.stringify(message);
    for (const client of this.subscribers) {
      try {
        client.send(messageStr);
      } catch (error) {
        console.error('Error broadcasting to client:', error);
        this.subscribers.delete(client);
      }
    }
  }

  private broadcastError(error: string) {
    this.broadcast({
      type: 'error',
      error: error,
      sessionId: this.id,
      userId: this.userId
    });
  }

  // Check if session has any subscribers
  hasSubscribers(): boolean {
    return this.subscribers.size > 0;
  }

  // Clean up session
  async cleanup() {
    this.messageQueue.close();
    this.subscribers.clear();
  }

  // End current conversation (for starting fresh)
  endConversation() {
    this.sdkSessionId = null;
    this.queryPromise = null;
  }

  // Get user ID for this session
  getUserId(): string {
    return this.userId;
  }

  // Get message count
  getMessageCount(): number {
    return this.messageCount;
  }

  // Check if session is active
  isActive(): boolean {
    return this.queryPromise !== null;
  }
}