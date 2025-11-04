const {WsRouter} = require('@jambonz/node-client');
const router = new WsRouter();

// savg Redirect - SIP REFER route only
router.use('/sip-refer', require('./sip-refer'));

module.exports = router;
