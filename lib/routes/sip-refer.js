const {WebhookResponse} = require('@jambonz/node-client');

/**
 * savg Redirect - SIP REFER Application
 * 
 * This WebSocket handler captures transfer parameters from the WebSocket URL
 * and executes blind transfers using the SIP REFER method with fallback capabilities.
 * 
 * URL Parameters:
 * - refer-to: Primary transfer destination (required)
 *   - Can be phone numbers: +1234567890
 *   - Can be SIP URIs: <sip:user@domain:port?params>
 *   - Data is passed exactly as provided (after URL decoding)
 * - failed-refer-to: Fallback destination (optional)
 *   - Same formats as refer-to
 * - primary-fail-message: Message to play when primary transfer fails (optional)
 *   - Text that will be synthesized and played to the caller
 * - fallback-fail-message: Message to play when both transfers fail (optional)
 *   - Text that will be synthesized and played to the caller
 * - X-*: Custom headers (optional)
 * 
 * Note: URL parameters are automatically decoded by URLSearchParams but no
 * additional processing or modification is performed on the data
 * 
 * SIP REFER Status Codes:
 * - 100: Trying - Transfer request received and being processed
 * - 202: Accepted - Transfer has been accepted and will be attempted
 * - 4xx-6xx: Various failure codes indicating transfer failed
 *   - 404: Not Found - Destination not reachable
 *   - 484: Address Incomplete - Invalid or incomplete destination number
 *   - 486: Busy Here - Destination is busy
 *   - 487: Request Terminated - Transfer was cancelled
 *   - 503: Service Unavailable - Transfer service not available
 * 
 * Note: refer_status indicates if the REFER was accepted (202)
 * final_referred_call_status contains the actual result of the transfer attempt
 */

module.exports = (ws) => {
  const {logger, url: wsUrl} = ws.locals;
  logger.info(`got websocket connection for url ${wsUrl}`);
  
  // Parse URL parameters from the WebSocket connection
  const url = new URL(wsUrl, 'http://localhost');
  const queryParams = url.searchParams;
  
  // Extract transfer parameters
  // URLSearchParams converts + to space, but we need to preserve the original
  // Get the raw query string and parse it manually to preserve + signs
  const rawQuery = url.search.substring(1); // Remove the ? at the start
  const params = new Map();
  
  // Parse query string manually to preserve + signs
  rawQuery.split('&').forEach(pair => {
    const [key, value] = pair.split('=');
    if (key && value) {
      // Decode everything except + signs
      params.set(decodeURIComponent(key), decodeURIComponent(value.replace(/\+/g, '%2B')));
    }
  });
  
  const referTo = params.get('refer-to');
  const failedReferTo = params.get('failed-refer-to');
  const primaryFailMessage = params.get('primary-fail-message');
  const fallbackFailMessage = params.get('fallback-fail-message');
  
  // Extract custom X-headers using the same manual parsing
  const customHeaders = {};
  for (const [key, value] of params) {
    if (key.toLowerCase().startsWith('x-')) {
      customHeaders[key] = value; 
    }
  }
  
  // Log connection details
  logger.info({
    url: wsUrl,
    referTo,
    failedReferTo,
    primaryFailMessage,
    fallbackFailMessage,
    customHeaders
  }, 'New SIP REFER session');

  ws.on('session:new', async ({msgid, payload}) => {
    logger.info({msgid, payload}, 'Session started');
    
    const app = new WebhookResponse();
    
    // Validate required parameters
    if (!referTo) {
      logger.error('Missing required parameter: refer-to');
      app
        // .say({
        //   text: 'We apologize, but we cannot complete your call transfer at this time. Please try again later.'
        // })
        .hangup();
      
      ws.ack(msgid, app);
      return;
    }
    
    // Build the initial transfer response
    app
      .tag({
        data: {
          transferTo: referTo,
          fallbackTo: failedReferTo,
          primaryFailMessage,
          fallbackFailMessage,
          customHeaders,
          timestamp: new Date().toISOString()
        }
      });
      // .say({
      //   text: 'Please wait while we transfer your call.'
      // });
    
    // Execute the SIP REFER
    app.sip_refer({
      referTo,
      referredBy: payload.from || 'anonymous',
      headers: customHeaders,
      eventHook: '/refer-status',
      actionHook: '/refer-complete'
    });
    
    ws.ack(msgid, app);
  });

  ws.on('verb:hook', async ({msgid, hook, payload}) => {
    logger.info({msgid, payload, hook}, 'Received verb hook');
    
    const app = new WebhookResponse();
    
    switch (hook) {
      case '/refer-status':
        // Handle NOTIFY events from the transfer
        logger.info({notify: payload}, 'Transfer status notification');
        
        if (payload.sip_status && payload.sip_status >= 400) {
          logger.warn({
            status: payload.sip_status,
            reason: payload.sip_reason
          }, 'Transfer failed');
        }
        break;
        
      case '/refer-complete':
        // Handle transfer completion
        logger.info({result: payload}, 'Transfer completed');
        
        // Check transfer status to determine success/failure
        // final_referred_call_status contains the actual result of the transfer
        // refer_status just indicates if the REFER was accepted (202)
        const finalStatus = payload.final_referred_call_status || payload.refer_status;
        const transferFailed = finalStatus && finalStatus >= 400;
        
        if (transferFailed && failedReferTo) {
          // Primary transfer failed, attempt fallback
          logger.info({
            failedReferTo,
            refer_status: payload.refer_status,
            final_referred_call_status: payload.final_referred_call_status,
            finalStatus,
            reason: 'Primary transfer failed'
          }, 'Attempting fallback transfer');
          
          // Play primary fail message if provided
          if (primaryFailMessage) {
            app.say({
              text: [primaryFailMessage]
            });
          } else {
            app.say({
              text: 'Please hold while we redirect your call.'
            });
          }
          
          app.sip_refer({
            referTo: failedReferTo,
            referredBy: payload.from || 'anonymous',
            headers: customHeaders,
            eventHook: '/fallback-status',
            actionHook: '/fallback-complete'
          });
        } else if (transferFailed) {
          // Transfer failed with no fallback
          logger.error({
            refer_status: payload.refer_status,
            final_referred_call_status: payload.final_referred_call_status,
            finalStatus,
            msg: 'Transfer failed with no fallback available'
          });
          
          // Play primary fail message if provided and no fallback destination
          if (fallbackFailMessage) {
            app.say({
              text: [fallbackFailMessage]
            });
          }
          // .say({
          //   text: 'We apologize, but we were unable to complete your transfer. Please try again later.'
          // })
          app.hangup();
        } else {
          // Transfer succeeded
          logger.info({
            refer_status: payload.refer_status,
            final_referred_call_status: payload.final_referred_call_status,
            finalStatus,
            msg: 'Transfer completed successfully'
          });
          app.hangup();
        }
        break;
        
      case '/fallback-status':
        // Handle fallback NOTIFY events
        logger.info({notify: payload}, 'Fallback transfer status notification');
        break;
        
      case '/fallback-complete':
        // Handle fallback completion
        logger.info({result: payload}, 'Fallback transfer completed');
        
        // Check transfer status for fallback transfer
        const fallbackFinalStatus = payload.final_referred_call_status || payload.refer_status;
        const fallbackFailed = fallbackFinalStatus && fallbackFinalStatus >= 400;
        
        if (fallbackFailed) {
          // Fallback also failed
          logger.error({
            refer_status: payload.refer_status,
            msg: 'Fallback transfer failed'
          });
          
          // Play fallback fail message if provided
          if (fallbackFailMessage) {
            app.say({
              text: [fallbackFailMessage]
            });
          }
          // .say({
          //   text: 'We apologize, but we were unable to complete your transfer. Please try again later.'
          // })
          app.hangup();
        } else {
          // Fallback succeeded
          logger.info({
            refer_status: payload.refer_status,
            msg: 'Fallback transfer completed successfully'
          });
          app.hangup();
        }
        break;
        
      default:
        logger.warn({hook}, 'Unknown hook received');
    }
    
    ws.ack(msgid, app);
  });

  ws.on('call:status', ({msgid, payload}) => {
    logger.info({msgid, payload}, 'Call status update');
    
    // Handle call termination
    if (payload.call_termination_by) {
      logger.info({
        terminatedBy: payload.call_termination_by,
        sipStatus: payload.sip_status,
        sipReason: payload.sip_reason
      }, 'Call terminated');
    }
  });

  ws.on('error', ({msgid, payload}) => {
    logger.error({msgid, payload}, 'WebSocket error');
  });

  ws.on('close', () => {
    logger.info('WebSocket closed, call ended');
  });
};
