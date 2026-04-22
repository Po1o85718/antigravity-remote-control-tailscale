// === Zod Input Validators ===
// Centralized validation schemas for API endpoints.
// Prevents malformed/malicious input from reaching business logic.

const { z } = require('zod');

// ── Cascade Endpoints ────────────────────────────────────────────────────────

const CascadeSendSchema = z.object({
    message: z.string().min(1, 'Message is required').max(100000),
    cascadeId: z.string().min(1).max(200).optional(),
    workspace: z.string().max(200).optional(),
    images: z.array(z.string().max(5000000)).max(5).optional(), // base64 images
});

const CascadeSubmitSchema = z.object({
    message: z.string().min(1, 'Message is required').max(100000),
    workspace: z.string().max(200).optional(),
    model: z.string().max(100).optional(),
    images: z.array(z.string().max(5000000)).max(5).optional(),
});

// ── Orchestrator ─────────────────────────────────────────────────────────────

const OrchestratorSubmitSchema = z.object({
    task: z.string().min(1, 'Task is required').max(50000),
});

const OrchestratorToggleSchema = z.object({
    enabled: z.boolean(),
});

// ── Profiles ─────────────────────────────────────────────────────────────────

const ProfileSwapSchema = z.object({
    targetProfile: z.string().min(1, 'targetProfile required').max(100),
});

const ProfileCreateSchema = z.object({
    name: z.string().min(1).max(100)
        .regex(/^[a-zA-Z0-9_.-]+$/, 'Profile name must be alphanumeric with _.- only'),
    force: z.boolean().optional(),
});

const ProfileCancelAddSchema = z.object({
    previousProfile: z.string().min(1, 'previousProfile required').max(100),
});

// ── Workspace ────────────────────────────────────────────────────────────────

const WorkspaceCreateSchema = z.object({
    path: z.string().max(1000).optional(),
    name: z.string().max(200).optional(),
}).refine(data => data.path || data.name, {
    message: 'Either path or name is required',
});

// ── Agent Bridge ─────────────────────────────────────────────────────────────

const AgentBridgeStartSchema = z.object({
    discordBotToken: z.string().min(1).max(200).optional(),
    discordChannelId: z.string().min(1).max(50).optional(),
    workspace: z.string().max(200).optional(),
});

const AgentBridgeSettingsSchema = z.object({
    discordBotToken: z.string().max(200).optional(),
    discordChannelId: z.string().max(50).optional(),
    autoStart: z.boolean().optional(),
    workspace: z.string().max(200).optional(),
});

// ── Push Notifications ───────────────────────────────────────────────────────

const PushSubscribeSchema = z.object({
    endpoint: z.string().url('Invalid endpoint URL').max(2000),
    keys: z.object({
        p256dh: z.string().min(1).max(500),
        auth: z.string().min(1).max(500),
    }).optional(),
    expirationTime: z.number().nullable().optional(),
});

const PushUnsubscribeSchema = z.object({
    endpoint: z.string().url('Invalid endpoint URL').max(2000),
});

// ── Auto Accept ──────────────────────────────────────────────────────────────

const AutoAcceptSchema = z.object({
    enabled: z.boolean(),
});

// ── Media Save ───────────────────────────────────────────────────────────────

const MediaSaveSchema = z.object({
    cascadeId: z.string().min(1).max(200),
    stepIndex: z.number().int().min(0),
    data: z.string().min(1), // base64 data
    filename: z.string().max(500).optional(),
    mimeType: z.string().max(100).optional(),
});

// ── Middleware helper ────────────────────────────────────────────────────────

/**
 * Express middleware factory for Zod validation.
 * Usage: app.post('/api/foo', validate(FooSchema), handler)
 *
 * @param {z.ZodSchema} schema
 * @returns {import('express').RequestHandler}
 */
function validate(schema) {
    return (req, res, next) => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            return res.status(400).json({
                error: 'Validation failed',
                details: result.error.issues.map(i => ({
                    path: i.path.join('.'),
                    message: i.message,
                })),
            });
        }
        // Replace body with parsed (coerced/stripped) data
        req.body = result.data;
        next();
    };
}

module.exports = {
    // Schemas
    CascadeSendSchema,
    CascadeSubmitSchema,
    OrchestratorSubmitSchema,
    OrchestratorToggleSchema,
    ProfileSwapSchema,
    ProfileCreateSchema,
    ProfileCancelAddSchema,
    WorkspaceCreateSchema,
    AgentBridgeStartSchema,
    AgentBridgeSettingsSchema,
    PushSubscribeSchema,
    PushUnsubscribeSchema,
    AutoAcceptSchema,
    MediaSaveSchema,
    // Middleware
    validate,
};
