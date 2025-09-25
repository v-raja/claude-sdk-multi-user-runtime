import type { WSClient, IncomingMessage, AgentConfig, UserContext } from "../types";
import { UserSession } from "../session/UserSession";
import { UserManager } from "../user/UserManager";
import { EnvLoader } from "../user/EnvLoader";

export class WebSocketHandler {
  protected sessions: Map<string, UserSession> = new Map();
  protected clients: Map<string, WSClient> = new Map();
  protected config: AgentConfig;
  protected userManager: UserManager;
  protected envLoader: EnvLoader;

  constructor(config: AgentConfig) {
    this.config = config;
    this.userManager = new UserManager();
    this.envLoader = new EnvLoader();
  }

  protected generateSessionId(userId: string): string {
    return `session-${userId}-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  }

  protected getOrCreateSession(userId: string, sessionId?: string): UserSession {
    if (sessionId && this.sessions.has(sessionId)) {
      const session = this.sessions.get(sessionId)!;
      if (session.getUserId() === userId) {
        return session;
      }
    }

    const newSessionId = sessionId || this.generateSessionId(userId);
    const session = new UserSession(newSessionId, userId, this.config, this.envLoader);
    this.sessions.set(newSessionId, session);

    // Call custom session start handler if provided
    if (this.config.customHandlers?.onSessionStart) {
      this.config.customHandlers.onSessionStart(session);
    }

    return session;
  }

  public async onOpen(ws: WSClient) {
    const clientId = Date.now().toString() + '-' + Math.random().toString(36).substring(7);
    this.clients.set(clientId, ws);
    console.log('WebSocket client connected:', clientId);

    ws.send(JSON.stringify({
      type: 'connected',
      message: `Connected to ${this.config.name} multi-user runtime`,
      availableSessions: Array.from(this.sessions.keys())
    }));
  }

  public async onMessage(ws: WSClient, message: string) {
    try {
      const data = JSON.parse(message) as IncomingMessage;

      // Validate user ID for operations that require it
      if (!data.userId && ['chat', 'subscribe'].includes(data.type)) {
        ws.send(JSON.stringify({
          type: 'error',
          error: 'User ID is required for this operation'
        }));
        return;
      }

      if (data.userId && !this.userManager.isValidUserId(data.userId)) {
        ws.send(JSON.stringify({
          type: 'error',
          error: 'Invalid user ID format'
        }));
        return;
      }

      // Handle custom message types first
      if (this.config.customMessageTypes && data.type in this.config.customMessageTypes) {
        await this.config.customMessageTypes[data.type](ws, data);
        return;
      }

      switch (data.type) {
        case 'chat': {
          const userId = data.userId!;

          // Initialize user directories
          await this.userManager.initializeUserDirectories(userId);

          // Validate environment if required
          if (this.config.requiredEnvVars && this.config.requiredEnvVars.length > 0) {
            const env = await this.envLoader.loadUserEnv(userId);
            const validation = this.envLoader.validateEnv(env, this.config.requiredEnvVars);
            if (!validation.valid) {
              ws.send(JSON.stringify({
                type: 'error',
                error: `Missing required environment variables: ${validation.missing.join(', ')}. Please configure them in your user_data/${userId}/env/.env file`
              }));
              return;
            }
          }

          // Handle chat message
          const session = this.getOrCreateSession(userId, data.sessionId);

          // Auto-subscribe the sender to the session
          if (!ws.data.sessionId || ws.data.sessionId !== session.id) {
            session.subscribe(ws);
          }

          // Check if this is a request to start a new conversation
          if (data.newConversation) {
            session.endConversation();
          }

          // Call custom handler if provided
          if (this.config.customHandlers?.onUserMessage) {
            const context: UserContext = {
              userId,
              sessionId: session.id,
              userDirectory: this.userManager.getUserDirectory(userId),
              profilePath: this.userManager.getUserProfilePath(userId),
              databasePath: this.userManager.getUserDatabasePath(userId),
              env: await this.envLoader.loadUserEnv(userId)
            };
            await this.config.customHandlers.onUserMessage(data.content, context);
          }

          // Add the user message to the session
          await session.addUserMessage(data.content);
          break;
        }

        case 'subscribe': {
          const userId = data.userId!;

          // Subscribe to a specific session
          const session = this.sessions.get(data.sessionId);
          if (session && session.getUserId() === userId) {
            // Unsubscribe from current session if any
            if (ws.data.sessionId && ws.data.sessionId !== data.sessionId) {
              const currentSession = this.sessions.get(ws.data.sessionId);
              currentSession?.unsubscribe(ws);
            }

            session.subscribe(ws);
            ws.send(JSON.stringify({
              type: 'subscribed',
              sessionId: data.sessionId,
              userId: userId
            }));
          } else {
            ws.send(JSON.stringify({
              type: 'error',
              error: 'Session not found or access denied'
            }));
          }
          break;
        }

        case 'unsubscribe': {
          // Unsubscribe from a session
          const session = this.sessions.get(data.sessionId);
          if (session) {
            session.unsubscribe(ws);
            ws.data.sessionId = '';
            ws.data.userId = '';
            ws.send(JSON.stringify({
              type: 'unsubscribed',
              sessionId: data.sessionId
            }));
          }
          break;
        }

        case 'get_users': {
          // Return list of available users
          const users = await this.userManager.getAllUsers();
          ws.send(JSON.stringify({
            type: 'users_list',
            users: users
          }));
          break;
        }

        default:
          ws.send(JSON.stringify({
            type: 'error',
            error: 'Unknown message type'
          }));
      }
    } catch (error) {
      console.error('WebSocket error:', error);
      ws.send(JSON.stringify({
        type: 'error',
        error: 'Failed to process message'
      }));
    }
  }

  public onClose(ws: WSClient) {
    // Unsubscribe from any session
    if (ws.data.sessionId) {
      const session = this.sessions.get(ws.data.sessionId);
      session?.unsubscribe(ws);
    }

    // Remove from clients map
    const clientsArray = Array.from(this.clients.entries());
    for (const [id, client] of clientsArray) {
      if (client === ws) {
        this.clients.delete(id);
        console.log('WebSocket client disconnected:', id);
        break;
      }
    }

    // Clean up empty sessions
    this.cleanupEmptySessions();
  }

  private cleanupEmptySessions() {
    for (const [id, session] of this.sessions) {
      if (!session.hasSubscribers()) {
        // Keep session for a grace period
        setTimeout(() => {
          if (!session.hasSubscribers()) {
            // Call custom session end handler if provided
            if (this.config.customHandlers?.onSessionEnd) {
              this.config.customHandlers.onSessionEnd(session);
            }

            session.cleanup();
            this.sessions.delete(id);
            console.log('Cleaned up empty session:', id);
          }
        }, 60000); // 1 minute grace period
      }
    }
  }

  public getActiveSessionsCount(): number {
    return this.sessions.size;
  }

  public getActiveSessions(): string[] {
    return Array.from(this.sessions.keys());
  }

  public broadcastToUser(userId: string, message: any) {
    const messageStr = JSON.stringify(message);
    for (const client of this.clients.values()) {
      if (client.data.userId === userId) {
        try {
          client.send(messageStr);
        } catch (error) {
          console.error(`Error broadcasting to client for user ${userId}:`, error);
        }
      }
    }

    // Call custom broadcast handler if provided
    if (this.config.customHandlers?.onBroadcast) {
      this.config.customHandlers.onBroadcast(userId, message);
    }
  }

  public cleanup() {
    // Clean up sessions
    for (const session of this.sessions.values()) {
      session.cleanup();
    }
    this.sessions.clear();
    this.clients.clear();
  }
}