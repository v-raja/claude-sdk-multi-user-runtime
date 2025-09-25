export interface WebSocketMessage {
  type: string;
  [key: string]: any;
}

export interface SessionInfo {
  sessionId: string;
  userId: string;
  messageCount: number;
  isActive: boolean;
}

export interface ErrorMessage {
  type: 'error';
  error: string;
  sessionId?: string;
  userId?: string;
}