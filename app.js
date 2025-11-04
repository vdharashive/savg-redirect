const {WebSocketServer} = require('ws');
const {WsSession, handleProtocols} = require('@jambonz/node-client');
const router = require('./lib/routes');
const opts = Object.assign({
  timestamp: () => `, "time": "${new Date().toISOString()}"`,
  level: process.env.LOGLEVEL || 'info'
});
const logger = require('pino')(opts);
const port = process.env.WS_PORT || 8080;
const wss = new WebSocketServer({ port, handleProtocols });

wss.on('listening', () => {
  logger.info(`websocket server listening on port ${port}`);
});
wss.on('connection', (ws, req) => {
  // Patch the WebSocket to handle session:redirect messages
  const originalEmit = ws.emit.bind(ws);
  ws.emit = function(event, ...args) {
    if (event === 'message' && args[0]) {
      try {
        const data = JSON.parse(args[0]);
        if (data.type === 'session:redirect') {
          // Convert session:redirect to session:new for compatibility
          data.type = 'session:new';
          args[0] = JSON.stringify(data);
          logger.info('Converted session:redirect to session:new');
        }
      } catch (e) {
        // Not JSON or parsing error, continue normally
      }
    }
    return originalEmit(event, ...args);
  };
  
  new WsSession({logger, router, ws, req});
});
