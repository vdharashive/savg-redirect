# Cigna Redirect - Jambonz WebSocket Applications

This repository contains WebSocket-based applications for the Jambonz platform, including the Cigna Redirect SIP REFER application.

## Table of Contents

- [Overview](#overview)
- [Cigna Redirect Application](#cigna-redirect-application)
- [Installation](#installation)
- [Configuration](#configuration)
- [Usage](#usage)
- [API Documentation](#api-documentation)
- [Development](#development)
- [Deployment](#deployment)

## Overview

This project implements WebSocket applications for the Jambonz open-source CPaaS platform. The main application is the Cigna Redirect service, which enables intelligent call transfers using the SIP REFER method.

### Key Features

- **Dynamic Call Transfers**: Transfer calls based on URL query parameters
- **Fallback Support**: Automatic fallback to alternative destinations
- **Custom Headers**: Pass custom SIP headers through transfers
- **Real-time Processing**: WebSocket-based for low latency

### Architecture

The application uses the Jambonz WebSocket API with the following components:

- `WsSession`: WebSocket session management
- `WsRouter`: URL-based routing
- `handleProtocols`: WebSocket subprotocol handling

## Cigna Redirect Application

The Cigna Redirect application (`/sip-refer` route) captures transfer parameters from WebSocket URLs and executes blind transfers with fallback capabilities.

### How It Works

1. **Connection**: When a call arrives, Jambonz connects via WebSocket to the application
2. **Parameter Capture**: The application extracts transfer parameters from the WebSocket URL
3. **Transfer Execution**: Initiates a SIP REFER to transfer the call
4. **Fallback Handling**: If the primary transfer fails, attempts the fallback destination
5. **Custom Headers**: Passes any X-headers through the transfer process

### URL Parameters

- `refer-to` (required): Primary transfer destination
  - Phone number: `+12125551234`
  - SIP URI: `sip:support@example.com`
- `failed-refer-to` (optional): Fallback destination
- `primary-fail-message` (optional): Message to play when primary transfer fails
  - Text that will be synthesized and played to the caller
  - Used when primary transfer fails (before attempting fallback or if no fallback is configured)
- `fallback-fail-message` (optional): Message to play when both transfers fail
  - Text that will be synthesized and played to the caller
  - Only used when both primary and fallback transfers fail
- `X-*` (optional): Custom headers to pass through

### Example URLs

```
# Basic transfer
wss://your-app.com/sip-refer?refer-to=+12125551234

# With fallback
wss://your-app.com/sip-refer?refer-to=+12125551234&failed-refer-to=+19145555678

# With custom headers
wss://your-app.com/sip-refer?refer-to=sip:support@example.com&X-Department=Sales&X-Priority=High

# With failure messages
wss://your-app.com/sip-refer?refer-to=+12125551234&primary-fail-message=We%20are%20unable%20to%20reach%20that%20number.%20Please%20hold%20for%20assistance.

# With fallback and both failure messages
wss://your-app.com/sip-refer?refer-to=+12125551234&failed-refer-to=+19145555678&primary-fail-message=Transferring%20to%20backup%20line&fallback-fail-message=We%20apologize%20but%20all%20lines%20are%20busy.%20Please%20try%20again%20later.
```

## Installation

### Prerequisites

- Node.js 18.x or higher
- npm or yarn
- Access to a Jambonz platform

### Steps

1. Clone the repository:
```bash
git clone https://github.com/your-org/cigna-redirect.git
cd cigna-redirect
```

2. Install dependencies:
```bash
npm install
```

3. Set environment variables:
```bash
export WS_PORT=8080
export LOGLEVEL=info
```

4. Start the application:
```bash
node app.js
```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `WS_PORT` | WebSocket server port | 8080 |
| `LOGLEVEL` | Logging level (debug, info, warn, error) | info |

### Jambonz Configuration

1. In your Jambonz application settings, configure the WebSocket URL:
```
wss://your-domain.com/sip-refer?refer-to=+12125551234
```

2. Ensure your Jambonz instance can reach your WebSocket server

3. Configure any necessary firewall rules for WebSocket connections

## Usage

### Basic Transfer

To transfer a call to a phone number:
```
wss://your-app.com/sip-refer?refer-to=+12125551234
```

### Transfer with Fallback

To provide a fallback destination:
```
wss://your-app.com/sip-refer?refer-to=+12125551234&failed-refer-to=+18005551234
```

### Department Routing

Route to different departments with custom headers:
```
wss://your-app.com/sip-refer?refer-to=sip:sales@company.com&X-Department=Sales&X-Customer-Type=Premium
```

### Multi-tenant Support

Include tenant information in headers:
```
wss://your-app.com/sip-refer?refer-to=+12125551234&X-Tenant-ID=acme-corp&X-Account-ID=12345
```

## API Documentation

### WebSocket Events

#### Incoming Events (from Jambonz)

##### session:new
Received when a new call session starts.
```javascript
{
  msgid: "unique-message-id",
  payload: {
    call_sid: "call-session-id",
    from: "caller-number",
    to: "called-number",
    // ... other call details
  }
}
```

##### verb:hook
Received for verb lifecycle events (actionHook, eventHook).
```javascript
{
  msgid: "unique-message-id",
  hook: "/refer-status",
  payload: {
    // Event-specific data
  }
}
```

##### call:status
Received for call state changes.
```javascript
{
  msgid: "unique-message-id",
  payload: {
    call_termination_by: "caller|callee|system",
    sip_status: 200,
    sip_reason: "OK"
  }
}
```

#### Outgoing Responses (to Jambonz)

##### ws.ack()
Acknowledge messages with optional new instructions:
```javascript
ws.ack(msgid, webhookResponse);
```

### Utility Functions

The `lib/utils/wss-url-builder.js` module provides helper functions:

```javascript
const { buildWebSocketUrl, formatDestination, validateTransferParams } = require('./lib/utils/wss-url-builder');

// Build a WebSocket URL
const url = buildWebSocketUrl('wss://example.com', '/sip-refer', {
  referTo: '+12125551234',
  failedReferTo: '+18005551234',
  headers: {
    'X-Department': 'Sales'
  }
});

// Format a destination
const sipUri = formatDestination('+12125551234', 'sip.example.com');
// Returns: sip:+12125551234@sip.example.com

// Validate parameters
const validation = validateTransferParams({
  referTo: '+12125551234'
});
// Returns: { isValid: true, errors: [] }
```

## Development

### Project Structure

```
cigna-redirect/
├── app.js                      # Main application entry
├── lib/
│   ├── routes/
│   │   ├── index.js           # Route loader
│   │   ├── sip-refer.js       # Cigna Redirect handler
│   │   └── ...                # Other routes
│   └── utils/
│       └── wss-url-builder.js # URL building utilities
├── package.json               # Dependencies
└── README.md                  # This file
```

### Adding New Routes

1. Create a new route handler in `lib/routes/`:
```javascript
module.exports = (ws, req) => {
  const {logger} = ws.locals;
  
  ws.on('session:new', ({msgid, payload}) => {
    // Handle new session
    ws.ack(msgid, responseApp);
  });
};
```

2. Register the route in `lib/routes/index.js`:
```javascript
router.use('/your-route', require('./your-route'));
```

### Testing

Run linting:
```bash
npm run jslint
```

Test with a Jambonz instance:
1. Configure a Jambonz application to use your WebSocket URL
2. Place a test call
3. Monitor logs for transfer activity

### Logging

The application uses Pino for structured logging:

```javascript
logger.info({ referTo, customHeaders }, 'Transfer initiated');
logger.error({ error }, 'Transfer failed');
```

## Deployment

### Docker Deployment

Create a Dockerfile:
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --only=production
COPY . .
EXPOSE 8080
CMD ["node", "app.js"]
```

Build and run:
```bash
docker build -t cigna-redirect .
docker run -p 8080:8080 -e LOGLEVEL=info cigna-redirect
```

### Production Considerations

1. **SSL/TLS**: Use a reverse proxy (nginx, HAProxy) for WSS termination
2. **Load Balancing**: The application is stateless and supports horizontal scaling
3. **Monitoring**: Implement health checks and metrics collection
4. **Logging**: Configure centralized logging (ELK, CloudWatch, etc.)
5. **Security**: Validate all input parameters and implement rate limiting

### Example Nginx Configuration

```nginx
upstream websocket {
    server localhost:8080;
}

server {
    listen 443 ssl;
    server_name your-domain.com;
    
    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;
    
    location / {
        proxy_pass http://websocket;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## Troubleshooting

### Common Issues

1. **Transfer Fails Immediately**
   - Check that the `refer-to` parameter is properly URL encoded
   - Verify the destination format (E.164 for phone numbers)
   - Check Jambonz SIP trunk configuration

2. **Fallback Not Working**
   - Ensure `failed-refer-to` parameter is included in the URL
   - Check logs for the primary transfer failure reason
   - Verify the fallback destination is reachable

3. **Custom Headers Not Passed**
   - Ensure headers start with `X-`
   - Check for URL encoding issues
   - Verify the downstream system supports custom headers

### Debug Logging

Enable debug logging for detailed information:
```bash
export LOGLEVEL=debug
node app.js
```

## License

MIT

## Support

For issues and questions:
- GitHub Issues: [your-repo-url]/issues
- Documentation: [your-docs-url]
- Jambonz Community: https://github.com/jambonz/jambonz-feature-server