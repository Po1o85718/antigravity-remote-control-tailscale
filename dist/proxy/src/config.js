// === Shared State & Constants ===
const os = require('os');
const fs = require('fs');
const path = require('path');

const lsConfig = { port: null, csrfToken: null, detected: false, useTls: false };
const lsInstances = []; // All detected LS instances: { pid, csrfToken, workspaceId, port, useTls, active }
const platform = os.platform(); // 'darwin', 'win32', 'linux'

let portOverride = null;
const portIdx = process.argv.indexOf('--port');
if (portIdx > -1 && process.argv[portIdx + 1]) {
    portOverride = parseInt(process.argv[portIdx + 1], 10);
}

const PORT = portOverride || parseInt(process.env.PORT, 10) || 3500;
const POLL_INTERVAL = 3000;
const FAST_POLL_INTERVAL = 1000;  // Active cascade (running / waiting for user)
const SLOW_POLL_INTERVAL = 5000;  // Idle
const BATCH_SIZE = 200;
const STEP_WINDOW_SIZE = 500;       // max steps to hold in memory per conversation
const STEP_LOAD_CHUNK = 200;        // how many older steps to load on scroll-up

// --- Persistent settings ---
// SETTINGS_DIR env var = globalStoragePath (persists across extension updates)
// Fallback to __dirname/.. for standalone use
const SETTINGS_DIR = process.env.SETTINGS_DIR || path.join(__dirname, '..');
try { fs.mkdirSync(SETTINGS_DIR, { recursive: true }); } catch { /* exists */ }

const SETTINGS_PATH = path.join(SETTINGS_DIR, 'settings.json');
const DEFAULT_SETTINGS = {
    defaultWorkspaceRoot: '',
    defaultModel: 'MODEL_PLACEHOLDER_M26', // Claude Opus 4.6 (Thinking)
    activeProfile: null,   // string | null — currently active profile name for profile swap
    profilesDir: null,     // string | null — custom profiles directory (default: %APPDATA%/AntigravityRC/profiles)
    gateway: {
        enabled: false,          // opt-in — must be enabled manually
        apiKey: '',              // API key for gateway auth (required when enabled)
        defaultModel: '',        // default model for API calls (empty = IDE auto-select)
        sessionTtlMinutes: 30,  // auto-cleanup inactive sessions
        maxConcurrentSessions: 5,
    },
    orchestrator: {
        enabled: false,           // smart toggle — ON/OFF for all channels
        maxSubtasks: 8,           // max tasks per orchestration
        maxParallel: 3,           // concurrent cascades limit (LS API semaphore)
        autoApprove: false,       // skip plan approval step
        subtaskTimeout: 300000,   // 5 min per subtask
        maxAutoFix: 3,            // retry limit before defer (GSD pattern)
        stuckStepLimit: 20,       // paralysis guard threshold
    },
};

let _settings = null;

function loadSettings() {
    if (_settings) return _settings;
    try {
        if (fs.existsSync(SETTINGS_PATH)) {
            const saved = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'));
            // Deep merge nested objects so partial saves don't lose default fields
            if (saved.gateway) saved.gateway = { ...DEFAULT_SETTINGS.gateway, ...saved.gateway };
            if (saved.orchestrator) saved.orchestrator = { ...DEFAULT_SETTINGS.orchestrator, ...saved.orchestrator };
            _settings = { ...DEFAULT_SETTINGS, ...saved };
        } else {
            // Migrate from old location (dist/proxy/) if exists
            const legacyPath = path.join(__dirname, '..', 'settings.json');
            if (legacyPath !== SETTINGS_PATH && fs.existsSync(legacyPath)) {
                try {
                    const legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf-8'));
                    if (legacy.gateway) legacy.gateway = { ...DEFAULT_SETTINGS.gateway, ...legacy.gateway };
                    if (legacy.orchestrator) legacy.orchestrator = { ...DEFAULT_SETTINGS.orchestrator, ...legacy.orchestrator };
                    _settings = { ...DEFAULT_SETTINGS, ...legacy };
                    saveSettings(_settings);
                    console.log(`[Config] Migrated settings from ${legacyPath}`);
                } catch { _settings = { ...DEFAULT_SETTINGS }; }
            } else {
                _settings = { ...DEFAULT_SETTINGS };
                saveSettings(_settings);
            }
        }
    } catch {
        _settings = { ...DEFAULT_SETTINGS };
    }

    // If defaultWorkspaceRoot is empty, do NOT auto-populate it anymore.
    // The frontend will receive empty string and launch the onboarding modal.
    _settings.suggestedWorkspaceRoot = path.join(os.homedir(), 'AntigravityWorkspace');

    return _settings;
}

function saveSettings(updates) {
    const current = loadSettings();
    // Deep merge gateway and orchestrator sub-objects to preserve fields during partial updates
    if (updates.gateway && current.gateway) {
        updates.gateway = { ...current.gateway, ...updates.gateway };
    }
    if (updates.orchestrator && current.orchestrator) {
        updates.orchestrator = { ...current.orchestrator, ...updates.orchestrator };
    }
    _settings = { ...current, ...updates };
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(_settings, null, 2), 'utf-8');
    return _settings;
}

function getSettings() { return loadSettings(); }

// --- Bridge-specific settings (bridge.settings.json) ---
const BRIDGE_SETTINGS_PATH = path.join(SETTINGS_DIR, 'bridge.settings.json');
const DEFAULT_BRIDGE_SETTINGS = {
    discordBotToken: '',
    discordChannelId: '',
    discordGuildId: '',
    telegramBotToken: '',
    telegramChatId: '',
    relayType: '',          // 'discord' | 'telegram' | '' (auto-detect)
    stepSoftLimit: 500,
    allowedBotIds: [],
    autoStart: false,
    currentWorkspace: '',
    lastCascadeId: '',
    lastStepCount: 0,
    lastRelayedStepIndex: -1,
};

let _bridgeSettings = null;

function loadBridgeSettings() {
    if (_bridgeSettings) return _bridgeSettings;
    try {
        if (fs.existsSync(BRIDGE_SETTINGS_PATH)) {
            _bridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS, ...JSON.parse(fs.readFileSync(BRIDGE_SETTINGS_PATH, 'utf-8')) };
        } else {
            _bridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS };
        }
    } catch {
        _bridgeSettings = { ...DEFAULT_BRIDGE_SETTINGS };
    }
    return _bridgeSettings;
}

function saveBridgeSettings(updates) {
    _bridgeSettings = { ...loadBridgeSettings(), ...updates };
    fs.writeFileSync(BRIDGE_SETTINGS_PATH, JSON.stringify(_bridgeSettings, null, 2), 'utf-8');
    return _bridgeSettings;
}

function getBridgeSettings() { return loadBridgeSettings(); }

module.exports = {
    lsConfig, lsInstances, platform, PORT,
    POLL_INTERVAL, FAST_POLL_INTERVAL, SLOW_POLL_INTERVAL, BATCH_SIZE,
    STEP_WINDOW_SIZE, STEP_LOAD_CHUNK,
    getSettings, saveSettings,
    getBridgeSettings, saveBridgeSettings,
};
