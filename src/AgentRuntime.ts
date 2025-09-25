import type { WSClient, AgentConfig } from "./types";
import { WebSocketHandler } from "./websocket/WebSocketHandler";

export interface RuntimeOptions {
  port?: number;
  host?: string;
  idleTimeout?: number;
  corsOrigins?: string | string[];
  staticPath?: string;
  onServerStart?: (server: any) => void;
  onServerStop?: () => void;
}

export class AgentRuntime {
  private config: AgentConfig;
  private wsHandler: WebSocketHandler;
  private server: any;
  private runtimeOptions: RuntimeOptions;

  constructor(config: AgentConfig, options?: RuntimeOptions) {
    this.config = config;
    this.runtimeOptions = options || {};
    this.wsHandler = new WebSocketHandler(config);
  }

  /**
   * Start the WebSocket server
   */
  async start(port?: number): Promise<void> {
    const serverPort = port || this.runtimeOptions.port || 3000;
    const host = this.runtimeOptions.host || "localhost";
    const idleTimeout = this.runtimeOptions.idleTimeout || 120;

    const corsHeaders = this.getCorsHeaders();
    const runtime = this;

    this.server = Bun.serve({
      port: serverPort,
      hostname: host,
      idleTimeout,

      websocket: {
        open: (ws: WSClient) => {
          this.wsHandler.onOpen(ws);
        },

        message: (ws: WSClient, message: string) => {
          this.wsHandler.onMessage(ws, message);
        },

        close: (ws: WSClient) => {
          this.wsHandler.onClose(ws);
        }
      },

      async fetch(req: Request, server: any) {
        const url = new URL(req.url);

        // Handle CORS
        if (req.method === 'OPTIONS') {
          return new Response(null, { headers: corsHeaders });
        }

        // WebSocket upgrade
        if (url.pathname === '/ws') {
          const upgraded = server.upgrade(req, {
            data: {
              sessionId: '',
              userId: ''
            }
          });
          if (!upgraded) {
            return new Response('WebSocket upgrade failed', { status: 400 });
          }
          return;
        }

        // Static file serving
        if (runtime.runtimeOptions.staticPath && url.pathname === '/') {
          const file = Bun.file(runtime.runtimeOptions.staticPath);
          if (await file.exists()) {
            return new Response(file, {
              headers: {
                'Content-Type': 'text/html',
                ...corsHeaders
              }
            });
          }
        }

        // Health check endpoint
        if (url.pathname === '/health') {
          return new Response(JSON.stringify({
            status: 'ok',
            agent: runtime.config.name,
            sessions: runtime.wsHandler.getActiveSessionsCount()
          }), {
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders
            }
          });
        }

        // Sessions endpoint
        if (url.pathname === '/sessions') {
          return new Response(JSON.stringify({
            sessions: runtime.wsHandler.getActiveSessions()
          }), {
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders
            }
          });
        }

        return new Response('Not found', { status: 404 });
      }
    });

    console.log(`🚀 ${this.config.name} runtime started on ${host}:${serverPort}`);
    console.log(`WebSocket endpoint: ws://${host}:${serverPort}/ws`);
    console.log(`Health check: http://${host}:${serverPort}/health`);

    if (this.runtimeOptions.onServerStart) {
      this.runtimeOptions.onServerStart(this.server);
    }
  }

  /**
   * Stop the server
   */
  async stop(): Promise<void> {
    if (this.server) {
      this.wsHandler.cleanup();
      this.server.stop();
      console.log(`${this.config.name} runtime stopped`);

      if (this.runtimeOptions.onServerStop) {
        this.runtimeOptions.onServerStop();
      }
    }
  }

  /**
   * Get CORS headers based on configuration
   */
  private getCorsHeaders(): Record<string, string> {
    const origins = this.runtimeOptions.corsOrigins || '*';
    const originHeader = Array.isArray(origins) ? origins.join(', ') : origins;

    return {
      'Access-Control-Allow-Origin': originHeader,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    };
  }

  /**
   * Get the WebSocket handler instance
   */
  getWebSocketHandler(): WebSocketHandler {
    return this.wsHandler;
  }

  /**
   * Get the agent configuration
   */
  getConfig(): AgentConfig {
    return this.config;
  }

  /**
   * Broadcast a message to all clients for a specific user
   */
  broadcastToUser(userId: string, message: any): void {
    this.wsHandler.broadcastToUser(userId, message);
  }
}