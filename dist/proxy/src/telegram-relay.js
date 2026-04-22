// === Telegram Relay ===
// Raw HTTPS to Telegram Bot API — no npm dependency needed.
//
// Same API surface as discord-relay.js:
//   init(token, chatId) → startListening(replyCb, commandCb) → sendMessage/sendResponse/stop
//
// Two event streams:
//   Bot commands (/help, /listws, /setws)  → commandCallback
//   Regular messages                       → replyCallback (relay to Antigravity cascade)

const https = require('https');

let botToken = null;
let chatId = null;
let onReplyCallback = null;
let onCommandCallback = null;
let onEventCallback = null;
let isReady = false;
let pollOffset = 0;
let pollTimer = null;
let botInfo = null;

// ── Telegram Bot API helpers ────────────────────────────────────────────────

function apiCall(method, body = {}) {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(body);
        const req = https.request({
            hostname: 'api.telegram.org',
            path: `/bot${botToken}/${method}`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(payload),
            },
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.ok) resolve(json.result);
                    else reject(new Error(`Telegram API error: ${json.description || 'Unknown'}`));
                } catch (e) {
                    reject(new Error(`Telegram parse error: ${e.message}`));
                }
            });
        });
        req.on('error', reject);
        req.write(payload);
        req.end();
    });
}

// ── Format helpers (same interface as discord-relay) ─────────────────────────
// Using HTML parse mode — much simpler than MarkdownV2 escaping

function escapeHtml(text) {
    if (!text) return '';
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Convert GitHub/Discord markdown to Telegram HTML
function markdownToHtml(md) {
    if (!md) return '';
    let html = md;
    // Code blocks first (```lang\n...```) → <pre>...</pre>
    html = html.replace(/```[\w]*\n([\s\S]*?)```/g, (_, code) => `<pre>${escapeHtml(code.trim())}</pre>`);
    // Inline code `...` → <code>...</code>
    html = html.replace(/`([^`]+)`/g, (_, code) => `<code>${escapeHtml(code)}</code>`);
    // Headers ### → bold line
    html = html.replace(/^#{1,6}\s+(.+)$/gm, '<b>$1</b>');
    // Bold **text** or __text__
    html = html.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
    html = html.replace(/__(.+?)__/g, '<b>$1</b>');
    // Italic *text* or _text_ (not inside words)
    html = html.replace(/(?<![\w*])\*([^*]+)\*(?![\w*])/g, '<i>$1</i>');
    html = html.replace(/(?<![\w_])_([^_]+)_(?![\w_])/g, '<i>$1</i>');
    // Strikethrough ~~text~~
    html = html.replace(/~~(.+?)~~/g, '<s>$1</s>');
    // Links [text](url) → text (url)
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
    // Escape remaining < > & in non-tag portions
    // (already handled by code block escaping above)
    return html;
}

function formatNotifyUser({ workspaceName, cascadeIdShort, stepCount, softLimit, content, mentionUserName }) {
    const lines = [];
    if (mentionUserName) lines.push(`@${escapeHtml(mentionUserName)}`);
    lines.push(
        `🤖 <b>[ANTIGRAVITY AGENT]</b>`,
        `━━━━━━━━━━━━━━━━━━━━━━`,
        `<b>Project:</b> ${escapeHtml(workspaceName)}`,
        `<b>Cascade:</b> #${cascadeIdShort} (step ${stepCount}/~${softLimit})`,
        `━━━━━━━━━━━━━━━━━━━━━━`,
        ``,
        markdownToHtml(content),
    );
    return lines.join('\n');
}

function formatCascadeSwitch({ oldShort, newShort, stepCount }) {
    return [
        `🔄 <b>[CASCADE SWITCHED]</b>`,
        `━━━━━━━━━━━━━━━━━━━━━━`,
        `<b>Old:</b> #${oldShort} → ${stepCount} steps`,
        `<b>New:</b> #${newShort} → fresh start`,
        `━━━━━━━━━━━━━━━━━━━━━━`,
        ``,
        `Please re-inject your plan context into the new cascade.`,
    ].join('\n');
}

function formatBridgeStatus(msg) {
    return `ℹ️ <b>[BRIDGE]</b> ${markdownToHtml(msg)}`;
}

// ── Parse reply (same as discord-relay) ──────────────────────────────────────

function parsePiReply(text) {
    if (!text) return null;
    const actionMatch = text.match(/\[ACTION:\s*(accept|reject|none)\]/i);
    const action = actionMatch ? actionMatch[1].toLowerCase() : null;
    let reply = text
        .replace(/^\[REPLY\]\s*/i, '')
        .replace(/\[ACTION:\s*(?:accept|reject|none)\]\s*/gi, '')
        .trim();
    if (!reply) return null;
    return { reply, action: action === 'none' ? null : action };
}

// ── Long polling for updates ─────────────────────────────────────────────────

async function pollUpdates() {
    if (!isReady) return;

    try {
        const updates = await apiCall('getUpdates', {
            offset: pollOffset,
            timeout: 30,
            allowed_updates: ['message'],
        });

        for (const update of updates) {
            pollOffset = update.update_id + 1;
            if (update.message) {
                handleMessage(update.message);
            }
        }
    } catch (e) {
        console.error('[Telegram] Poll error:', e.message);
        if (onEventCallback) onEventCallback('error', { message: e.message });
    }

    // Schedule next poll
    if (isReady) {
        pollTimer = setTimeout(pollUpdates, 500);
    }
}

function handleMessage(msg) {
    if (!msg.text) return;

    // Bot loop prevention: ignore own messages
    if (botInfo && msg.from?.id === botInfo.id) return;
    // Ignore other bots
    if (msg.from?.is_bot) return;

    const msgChatId = String(msg.chat.id);
    const from = msg.from?.username || msg.from?.first_name || 'unknown';
    const text = msg.text;

    // Only listen to configured chat
    if (msgChatId !== chatId) return;

    // Bot commands
    if (text.startsWith('/')) {
        const parts = text.split(/\s+/);
        const cmd = parts[0].replace('/', '').replace(`@${botInfo?.username}`, '').toLowerCase();
        const args = parts.slice(1);

        console.log(`[Telegram] Command: /${cmd} from @${from}`);
        if (onEventCallback) onEventCallback('command', { command: cmd, from });

        if (onCommandCallback) {
            const replyFn = async (content) => {
                try {
                    await sendMessage(content);
                } catch (e) {
                    console.warn('[Telegram] Reply failed:', e.message);
                }
            };
            const namedOpts = {};
            if (args[0]) namedOpts.name = args[0];
            onCommandCallback(cmd, args, replyFn, namedOpts);
        }
        return;
    }

    // Regular message → relay to cascade
    console.log(`[Telegram] Message from @${from}: "${text.substring(0, 60)}"`);
    if (onEventCallback) onEventCallback('update', { channel: msgChatId, from, text: text.substring(0, 60) });

    const parsed = parsePiReply(text);
    if (parsed && onReplyCallback) {
        parsed.authorId = String(msg.from?.id || '');
        parsed.authorName = msg.from?.first_name || msg.from?.username || 'User';
        if (onEventCallback) onEventCallback('reply', { action: parsed.action });
        onReplyCallback(parsed);
    } else if (!parsed) {
        // Raw text without [REPLY] prefix — treat as direct message
        const directParsed = {
            reply: text.trim(),
            action: null,
            authorId: String(msg.from?.id || ''),
            authorName: msg.from?.first_name || msg.from?.username || 'User',
        };
        if (onReplyCallback) {
            if (onEventCallback) onEventCallback('reply', { action: null });
            onReplyCallback(directParsed);
        }
    }
}

// ── Bot lifecycle ─────────────────────────────────────────────────────────────

async function init(token, targetChatId, _guildId = '', eventHook = null) {
    if (isReady) await stop();
    botToken = token;
    chatId = String(targetChatId);
    onEventCallback = eventHook;

    try {
        botInfo = await apiCall('getMe');
        // Delete any existing webhook to prevent conflict with getUpdates polling
        await apiCall('deleteWebhook', { drop_pending_updates: false }).catch(e =>
            console.warn('[Telegram] deleteWebhook warning:', e.message)
        );
        isReady = true;
        console.log(`[Telegram] Bot: @${botInfo.username}, chat: ${chatId} (webhook cleared)`);
        if (onEventCallback) onEventCallback('ready', { tag: `@${botInfo.username}`, channelId: chatId });
    } catch (e) {
        throw new Error(`Telegram login failed: ${e.message}`);
    }
}

function startListening(replyCallback, commandCallback = null) {
    if (!isReady) throw new Error('Telegram bot not ready');
    onReplyCallback = replyCallback;
    onCommandCallback = commandCallback;

    // Start long polling
    pollUpdates();

    console.log('[Telegram] Listening (commands + messages)...');
    if (onEventCallback) onEventCallback('listening', { channelId: chatId });
}

async function sendTyping() {
    if (!isReady) return;
    try {
        await apiCall('sendChatAction', { chat_id: chatId, action: 'typing' });
    } catch { }
}

async function sendMessage(text) {
    if (!isReady) throw new Error('Telegram bot not ready');

    // Telegram limit: 4096 chars per message
    if (text.length <= 4096) {
        await apiCall('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML' })
            .catch(() => apiCall('sendMessage', { chat_id: chatId, text })); // fallback without parse_mode
    } else {
        const chunks = text.match(/.{1,4000}/gs) || [text];
        for (const chunk of chunks) {
            await apiCall('sendMessage', { chat_id: chatId, text: chunk });
        }
    }
}

// Send agent response — long content (>3800 chars) sent as document
async function sendResponse(params) {
    if (!isReady) throw new Error('Telegram bot not ready');

    const { content } = params;

    if (content.length > 3800) {
        // Long message → send as document
        const header = formatNotifyUser({
            ...params,
            content: '📄 Message too long, see attached file.',
        });
        await sendMessage(header);

        // Send as document using multipart/form-data
        await sendDocument(chatId, Buffer.from(content, 'utf-8'), 'response.md');
    } else {
        const text = formatNotifyUser(params);
        await sendMessage(text);
    }
}

// Multipart upload for documents
function sendDocument(targetChatId, buffer, filename) {
    return new Promise((resolve, reject) => {
        const boundary = `----TelegramBoundary${Date.now()}`;
        const parts = [];

        // chat_id field
        parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${targetChatId}`);
        // document field
        parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="document"; filename="${filename}"\r\nContent-Type: text/markdown\r\n\r\n`);

        const head = Buffer.from(parts.join('\r\n') + '\r\n', 'utf-8');
        const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8');
        const body = Buffer.concat([head, buffer, tail]);

        const req = https.request({
            hostname: 'api.telegram.org',
            path: `/bot${botToken}/sendDocument`,
            method: 'POST',
            headers: {
                'Content-Type': `multipart/form-data; boundary=${boundary}`,
                'Content-Length': body.length,
            },
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.ok) resolve(json.result);
                    else reject(new Error(json.description));
                } catch (e) { reject(e); }
            });
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

async function stop() {
    onReplyCallback = null;
    onCommandCallback = null;
    isReady = false;
    if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
    }
    botToken = null;
    botInfo = null;
    console.log('[Telegram] Bot stopped');
}

module.exports = {
    init, stop,
    sendMessage, sendTyping, sendResponse,
    startListening,
    formatNotifyUser, formatCascadeSwitch, formatBridgeStatus,
    parsePiReply,
};
