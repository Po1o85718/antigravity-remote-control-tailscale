// === Web Push Service ===
// Manages VAPID keys, push subscriptions, and sending push notifications.
// Push notifications work even when the browser tab is closed (unlike WebSocket-based notifications).

const webpush = require('web-push');
const fs = require('fs');
const path = require('path');
const { getSettings, saveSettings } = require('./config');

const SUBSCRIPTIONS_PATH = path.join(__dirname, '..', 'push-subscriptions.json');

// --- VAPID Key Management ---

// VAPID subject MUST be a valid mailto: or https: URL.
// Apple APNs rejects 'localhost' and '.local' domains → push silently fails on iOS/Safari.
const VAPID_SUBJECT = 'mailto:noreply@antigravity-rc.app';

function initVapid() {
    const settings = getSettings();
    if (settings.vapidPublicKey && settings.vapidPrivateKey) {
        webpush.setVapidDetails(
            VAPID_SUBJECT,
            settings.vapidPublicKey,
            settings.vapidPrivateKey
        );
        console.log('[Push] VAPID keys loaded from settings');
        return;
    }

    // Auto-generate VAPID keys on first run
    const vapidKeys = webpush.generateVAPIDKeys();
    saveSettings({
        vapidPublicKey: vapidKeys.publicKey,
        vapidPrivateKey: vapidKeys.privateKey,
    });
    webpush.setVapidDetails(
        VAPID_SUBJECT,
        vapidKeys.publicKey,
        vapidKeys.privateKey
    );
    console.log('[Push] VAPID keys generated and saved');
}

function getVapidPublicKey() {
    const settings = getSettings();
    return settings.vapidPublicKey || null;
}

// --- Subscription Management (in-memory cache + file persistence) ---

let _subsCache = null; // in-memory cache — avoids disk read on every push send

function loadSubscriptions() {
    if (_subsCache !== null) return _subsCache;
    try {
        if (fs.existsSync(SUBSCRIPTIONS_PATH)) {
            _subsCache = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_PATH, 'utf-8'));
            return _subsCache;
        }
    } catch {}
    _subsCache = [];
    return _subsCache;
}

function persistSubscriptions(subs) {
    _subsCache = subs; // update cache
    try {
        fs.writeFileSync(SUBSCRIPTIONS_PATH, JSON.stringify(subs, null, 2), 'utf-8');
    } catch (e) {
        console.error('[Push] Failed to save subscriptions:', e.message);
    }
}

function addSubscription(subscription) {
    if (!subscription?.endpoint) return false;
    const subs = loadSubscriptions();
    // Deduplicate by endpoint
    const exists = subs.some(s => s.endpoint === subscription.endpoint);
    if (exists) return false;
    subs.push(subscription);
    persistSubscriptions(subs);
    console.log(`[Push] Subscription added (total: ${subs.length})`);
    return true;
}

function removeSubscription(endpoint) {
    if (!endpoint) return false;
    const subs = loadSubscriptions();
    const filtered = subs.filter(s => s.endpoint !== endpoint);
    if (filtered.length === subs.length) return false;
    persistSubscriptions(filtered);
    console.log(`[Push] Subscription removed (total: ${filtered.length})`);
    return true;
}

// --- Send Push Notifications ---

async function sendPushToAll(payload) {
    const subs = loadSubscriptions();
    if (subs.length === 0) return;

    const message = JSON.stringify(payload);
    const expiredEndpoints = [];

    const results = await Promise.allSettled(
        subs.map(sub =>
            webpush.sendNotification(sub, message).catch(err => {
                // 404/410 = subscription expired/invalid
                // 401/403 = Apple APNs rejects invalid subscription (VAPID mismatch or revoked)
                if ([401, 403, 404, 410].includes(err.statusCode)) {
                    expiredEndpoints.push(sub.endpoint);
                    console.warn(`[Push] Subscription expired (HTTP ${err.statusCode}): ${sub.endpoint.substring(0, 60)}...`);
                } else {
                    console.error(`[Push] Send error (HTTP ${err.statusCode || 'N/A'}): ${err.message}`);
                }
                throw err;
            })
        )
    );

    // Cleanup expired subscriptions
    if (expiredEndpoints.length > 0) {
        const cleaned = subs.filter(s => !expiredEndpoints.includes(s.endpoint));
        persistSubscriptions(cleaned);
        console.log(`[Push] Cleaned ${expiredEndpoints.length} expired subscription(s)`);
    }

    const sent = results.filter(r => r.status === 'fulfilled').length;
    if (sent > 0) {
        console.log(`[Push] Sent to ${sent}/${subs.length} subscriber(s): ${payload.title || 'notification'}`);
    }
}

// --- Cascade Status → Push (called from poller.js) ---

const COMPLETE_STATUSES = [
    'CASCADE_RUN_STATUS_IDLE',
    'CASCADE_RUN_STATUS_DONE',
    'CASCADE_RUN_STATUS_COMPLETED',
];
const ACTIVE_STATUSES = [
    'CASCADE_RUN_STATUS_RUNNING',
    'CASCADE_RUN_STATUS_WAITING_FOR_USER',
];
const ERROR_STATUSES = [
    'CASCADE_RUN_STATUS_ERROR',
    'CASCADE_RUN_STATUS_FAILED',
    'CASCADE_RUN_STATUS_CANCELLED',
];

// Check if a specific notification event is enabled in settings
function isEventEnabled(eventKey) {
    const settings = getSettings();
    const ns = settings.notifications;
    if (!ns || !ns.enabled) return false;
    if (!ns.events) return true; // no per-event config = all enabled
    return ns.events[eventKey] !== false;
}

// Fetch conversation title from LS trajectory summary
// Returns summary string or null (best-effort, never throws)
async function getConversationSummary(convId) {
    try {
        const { lsInstances } = require('./config');
        const { callApiOnInstance } = require('./api');
        for (const inst of lsInstances) {
            try {
                const data = await callApiOnInstance(inst, 'GetAllCascadeTrajectories');
                const traj = data?.trajectorySummaries?.[convId];
                if (traj?.summary) return traj.summary;
            } catch { /* try next instance */ }
        }
    } catch { /* silently fail */ }
    return null;
}

// Fetch last step content for push notification body (best-effort)
async function getLastStepContent(convId) {
    try {
        const { stepCache } = require('./step-cache');
        const cache = stepCache[convId];
        if (!cache?.steps?.length) return null;
        const lastStep = cache.steps[cache.steps.length - 1];
        // Extract meaningful text from various step types
        const text = lastStep.content || lastStep.text || lastStep.title || '';
        if (!text) return null;
        // Truncate to ~120 chars for push notification body
        return text.length > 120 ? text.substring(0, 117) + '...' : text;
    } catch { /* silently fail */ }
    return null;
}

async function handleCascadeStatusPush(convId, prevStatus, newStatus) {
    const shortId = convId.substring(0, 8);

    // Cascade complete: ACTIVE → DONE/IDLE
    if (ACTIVE_STATUSES.includes(prevStatus) && COMPLETE_STATUSES.includes(newStatus)) {
        if (!isEventEnabled('cascadeComplete')) return;
        // Enrich: fetch conversation title + last step content
        const [summary, lastContent] = await Promise.all([
            getConversationSummary(convId),
            getLastStepContent(convId),
        ]);
        const title = summary || `Cascade ${shortId}`;
        const body = lastContent || 'Task has finished running.';
        sendPushToAll({
            title: `✅ ${title}`,
            body,
            tag: `cascade-complete-${shortId}`,
            data: { url: '/', convId },
        });
        return;
    }

    // Waiting for user
    if (newStatus === 'CASCADE_RUN_STATUS_WAITING_FOR_USER' && prevStatus !== 'CASCADE_RUN_STATUS_WAITING_FOR_USER') {
        if (!isEventEnabled('waitingForUser')) return;
        const summary = await getConversationSummary(convId);
        const title = summary || `Cascade ${shortId}`;
        sendPushToAll({
            title: `⏳ ${title}`,
            body: 'Waiting for your approval.',
            tag: `waiting-${shortId}`,
            data: { url: '/', convId },
        });
        return;
    }

    // Error
    if (ERROR_STATUSES.includes(newStatus) && !ERROR_STATUSES.includes(prevStatus)) {
        if (!isEventEnabled('error')) return;
        const summary = await getConversationSummary(convId);
        const title = summary || `Cascade ${shortId}`;
        sendPushToAll({
            title: `❌ ${title}`,
            body: 'Encountered an error.',
            tag: `error-${shortId}`,
            data: { url: '/', convId },
        });
        return;
    }
}

// Called from auto-accept.js when a step is auto-accepted
async function handleAutoAcceptedPush(convId) {
    if (!isEventEnabled('autoAccepted')) return;
    const shortId = convId.substring(0, 8);
    const summary = await getConversationSummary(convId);
    const title = summary || `Cascade ${shortId}`;
    sendPushToAll({
        title: `⚡ ${title}`,
        body: 'A change was auto-accepted.',
        tag: `auto-accepted-${shortId}`,
        data: { url: '/', convId },
    });
}

module.exports = {
    initVapid,
    getVapidPublicKey,
    addSubscription,
    removeSubscription,
    handleCascadeStatusPush,
    handleAutoAcceptedPush,
};
