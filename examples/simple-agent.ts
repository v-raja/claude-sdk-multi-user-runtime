#!/usr/bin/env bun

import { AgentRuntime, type AgentConfig } from "../src/index";

// Simple math agent configuration
const mathAgentConfig: AgentConfig = {
  name: "math-agent",

  systemPrompt: `You are a helpful math tutor assistant. You help users with:
- Basic arithmetic
- Algebra problems
- Geometry calculations
- Statistics and probability
- Mathematical explanations

Always show your work step by step and explain your reasoning.`,

  allowedTools: [
    "Task", "Read", "Write", "Edit", "TodoWrite"
  ],

  // No required environment variables for this simple agent
  requiredEnvVars: [],

  maxTurns: 50,
  model: "opus",

  // Custom handlers to demonstrate extensibility
  customHandlers: {
    onUserMessage: async (message: string, context) => {
      console.log(`📚 User ${context.userId} asked: ${message.substring(0, 50)}...`);
    },

    onSessionStart: async (session) => {
      console.log(`🎓 New math tutoring session started for user ${session.getUserId()}`);
    },

    onSessionEnd: async (session) => {
      console.log(`👋 Math session ended for user ${session.getUserId()}`);
    }
  },

  // Custom message type for math-specific operations
  customMessageTypes: {
    'calculate': async (ws, data) => {
      try {
        // Simple calculator (in a real agent, you'd use proper math evaluation)
        const expression = data.expression;
        console.log(`🔢 Calculating: ${expression}`);

        ws.send(JSON.stringify({
          type: 'calculation_result',
          expression: expression,
          result: `I received your calculation request: ${expression}. Let me help you solve this step by step!`,
          userId: data.userId
        }));
      } catch (error) {
        ws.send(JSON.stringify({
          type: 'error',
          error: 'Failed to process calculation',
          userId: data.userId
        }));
      }
    }
  }
};

async function startMathAgent() {
  console.log("🚀 Starting Math Tutor Agent with Multi-User Runtime...");

  const runtime = new AgentRuntime(mathAgentConfig, {
    port: 3001,  // Different port to avoid conflicts
    host: "localhost"
  });

  await runtime.start();

  console.log("\n📋 How to use:");
  console.log("1. Connect via WebSocket: ws://localhost:3001/ws");
  console.log("2. Send a chat message:");
  console.log('   {"type": "chat", "userId": "student1", "content": "Help me solve 2x + 5 = 17"}');
  console.log("3. Send a custom calculation:");
  console.log('   {"type": "calculate", "userId": "student1", "expression": "2 + 2"}');
  console.log("4. Check health: http://localhost:3001/health");

  // Graceful shutdown
  process.on('SIGINT', async () => {
    console.log('\n👋 Shutting down Math Agent...');
    await runtime.stop();
    process.exit(0);
  });
}

// Start the math agent
startMathAgent().catch(console.error);