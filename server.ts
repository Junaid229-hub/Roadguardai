import express from 'express';
import path from 'path';
import axios from 'axios';
import dotenv from 'dotenv';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  extractJsonPayload,
  isSafeImageUrl,
  isValidLocation,
  isValidReportStatus,
  normalizeAnalysisResult,
} from './src/utils/civicLogic';

dotenv.config();

const CONFIG_PATH = path.join(process.cwd(), 'tg-config.json');
const REPORTS_FILE = path.join(process.cwd(), 'reports.json');
const CITIZENS_FILE = path.join(process.cwd(), 'citizens.json');
const PORT = Number(process.env.PORT) || 3000;
const MAX_DELIVERY_LOGS = 100;
const DEDUP_WINDOW_MS = 15000;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'Gemini API key is not configured. Please add your API key in the Settings > Secrets panel.'
    ) as Error & { status?: number; code?: string };
    err.status = 503;
    err.code = 'MISSING_API_KEY';
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 20000,
    },
  });
}

function formatGeminiError(error: any): { status: number; message: string } {
  const rawMessage = String(error?.message || error?.error?.message || 'Gemini API request failed.');
  const code = error?.status ?? error?.code ?? error?.error?.code;

  if (code === 'MISSING_API_KEY') {
    return { status: 503, message: rawMessage };
  }
  if (
    code === 400 ||
    code === 401 ||
    code === 403 ||
    /API_KEY_INVALID|PERMISSION_DENIED|invalid api key|unauthenticated/i.test(rawMessage)
  ) {
    return {
      status: 403,
      message:
        'Your Gemini API key was rejected or lacks permission. Please verify your selected key in Settings > Secrets.',
    };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMessage)) {
    return {
      status: 429,
      message:
        'Gemini API quota reached. Please check your usage limits or select a billing-enabled key in Settings > Secrets.',
    };
  }
  if (code === 404 || /NOT_FOUND/i.test(rawMessage)) {
    return {
      status: 502,
      message: 'The configured Gemini model was not found on this API key. Please try again shortly.',
    };
  }
  if (/timeout|aborted|ETIMEDOUT|ECONNRESET/i.test(rawMessage)) {
    return {
      status: 504,
      message: 'AI inspection timed out while waiting for Gemini. Please retry in a moment.',
    };
  }
  return {
    status: 502,
    message: `AI inspection failed: ${rawMessage}`,
  };
}

function hashPassword(plain: string, saltHex?: string): string {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(plain: string, stored: string | undefined): { valid: boolean; needsUpgrade: boolean } {
  if (!stored || !plain) return { valid: false, needsUpgrade: false };

  if (stored.startsWith('scrypt:')) {
    const parts = stored.split(':');
    if (parts.length !== 3) return { valid: false, needsUpgrade: false };
    const [, salt, hashHex] = parts;
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return { valid: false, needsUpgrade: false };
    return { valid: crypto.timingSafeEqual(derived, expected), needsUpgrade: false };
  }

  // Legacy plaintext compatibility for pre-existing records; upgrade to scrypt hash on login
  const a = Buffer.from(plain);
  const b = Buffer.from(stored);
  const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { valid, needsUpgrade: valid };
}

function maskSecret(token: string): string {
  if (!token) return '';
  if (token.length <= 8) return '••••';
  return `••••••${token.slice(-4)}`;
}

// Delivery logs for internal monitoring
const deliveryLogs: any[] = [];
function pushDeliveryLog(entry: any) {
  deliveryLogs.push(entry);
  if (deliveryLogs.length > MAX_DELIVERY_LOGS) {
    deliveryLogs.splice(0, deliveryLogs.length - MAX_DELIVERY_LOGS);
  }
}

// Initial baseline reports so dashboard is never blank
const INITIAL_REPORTS = [
  {
    id: 'rep-001',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Severe Pothole & Asphalt Fracture',
    status: 'Pending',
    severity: 'High',
    priority: 'High',
    department: 'Roads & Infrastructure',
    zone: 'Central Zone',
    hazardWeight: 8,
    confidence: 94,
    estimatedCost: 7500,
    riskLevel: 'Dangerous 14cm depression creating acute hazard for two-wheelers and night traffic.',
    location: { lat: 12.9716, lng: 77.5946 },
    locationName: 'MG Road Junction, Central Bengaluru',
    imageUrl: 'https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 42,
    isEmergency: false,
  },
  {
    id: 'rep-002',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Exposed High-Voltage Utility Cable',
    status: 'In Progress',
    severity: 'Critical',
    priority: 'Emergency',
    department: 'Electrical & Energy',
    zone: 'East Zone',
    hazardWeight: 10,
    confidence: 97,
    estimatedCost: 18500,
    riskLevel: 'Damaged insulation with exposed live junction box near pedestrian crossing.',
    location: { lat: 12.9783, lng: 77.6408 },
    locationName: 'Indiranagar 100ft Road, East Zone',
    imageUrl: 'https://images.unsplash.com/photo-1544620347-c4fd4a3d5957?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 120,
    isEmergency: true,
  },
  {
    id: 'rep-003',
    userId: 'jarvis-civic-01',
    userName: 'Jarvis',
    type: 'Monsoon Waterlogging & Storm Drain Clog',
    status: 'Verified',
    severity: 'High',
    priority: 'High',
    department: 'Water & Sewage Supply',
    zone: 'South Zone',
    hazardWeight: 8,
    confidence: 91,
    estimatedCost: 12000,
    riskLevel: 'Flooding covering 45m of carriageway causing severe vehicular congestion.',
    location: { lat: 12.9279, lng: 77.6271 },
    locationName: 'Koramangala 80ft Road, South Zone',
    imageUrl: 'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 240,
    isEmergency: false,
  },
  {
    id: 'rep-004',
    userId: 'citizen-99',
    userName: 'Anita Rao',
    type: 'Illegal Construction Waste Dumping',
    status: 'Resolved',
    severity: 'Medium',
    priority: 'Medium',
    department: 'Sanitation & Health',
    zone: 'West Zone',
    hazardWeight: 5,
    confidence: 89,
    estimatedCost: 4500,
    riskLevel: 'Commercial concrete rubble encroaching onto pedestrian footpath.',
    location: { lat: 12.9915, lng: 77.5558 },
    locationName: 'Rajajinagar 1st Block, West Zone',
    imageUrl: 'https://images.unsplash.com/photo-1605600659908-0ef719419d41?auto=format&fit=crop&w=800&q=80',
    timestamp: Date.now() - 1000 * 60 * 480,
    isEmergency: false,
  },
];

let memoryReportsCache: any[] | null = null;
let memoryCitizensCache: any[] | null = null;

function loadServerReports(): any[] {
  if (memoryReportsCache && memoryReportsCache.length > 0) {
    return memoryReportsCache;
  }
  try {
    if (fs.existsSync(REPORTS_FILE)) {
      const data = JSON.parse(fs.readFileSync(REPORTS_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) {
        memoryReportsCache = data;
        return data;
      }
    }
  } catch (e) {
    console.error('Failed to load server reports:', e);
  }
  memoryReportsCache = [...INITIAL_REPORTS];
  return memoryReportsCache;
}

function saveServerReports(reports: any[]) {
  memoryReportsCache = reports;
  try {
    fs.writeFileSync(REPORTS_FILE, JSON.stringify(reports, null, 2));
  } catch (e) {
    console.warn('Disk write skipped for reports.json (in-memory active):', e);
  }
}

function loadServerCitizens(): any[] {
  if (memoryCitizensCache && memoryCitizensCache.length > 0) {
    return memoryCitizensCache;
  }
  try {
    if (fs.existsSync(CITIZENS_FILE)) {
      const data = JSON.parse(fs.readFileSync(CITIZENS_FILE, 'utf-8'));
      if (Array.isArray(data) && data.length > 0) {
        memoryCitizensCache = data;
        return data;
      }
    }
  } catch (e) {
    console.error('Failed to load citizens.json:', e);
  }
  memoryCitizensCache = [
    {
      id: 'Jarvis',
      password: hashPassword('Jarvis6996'),
      name: 'Jarvis',
      email: 'jarvis@roadguard.ai',
      role: 'citizen',
      rank: 'Urban Guardian',
      points: 320,
      reportCount: 14,
      resolvedCount: 9,
      zone: 'Central Zone',
      avatarUrl: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80',
      badges: ['Civic Pioneer', 'Early Sentinel', 'Hazard Spotter', 'Urban Guardian'],
      registeredAt: 1757900000000,
    },
  ];
  return memoryCitizensCache;
}

function saveServerCitizens(citizens: any[]) {
  memoryCitizensCache = citizens;
  try {
    fs.writeFileSync(CITIZENS_FILE, JSON.stringify(citizens, null, 2));
  } catch (e) {
    console.warn('Disk write skipped for citizens.json (in-memory active):', e);
  }
}

function loadConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8'));
    }
  } catch (e) {
    console.error('Failed to load TG config:', e);
  }
  return null;
}

function saveConfig(chatId: string, chatTitle: string, botToken?: string) {
  try {
    const current = loadConfig() || {};
    const next = {
      ...current,
      chatId,
      chatTitle,
      ...(botToken ? { botToken } : {}),
    };
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(next));
  } catch (e) {
    console.error('Failed to save TG config:', e);
  }
}

const escapeHtml = (text: any) => {
  if (text === null || text === undefined) return '';
  return text
    .toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
};

const recentDispatchedReports = new Map<string, number>();
function pruneDispatchedReports() {
  const cutoff = Date.now() - 60000;
  for (const [id, ts] of recentDispatchedReports.entries()) {
    if (ts < cutoff) recentDispatchedReports.delete(id);
  }
}

async function sendTelegramAlert(report: any, botToken: string, chatId: string) {
  if (!botToken) return { success: false, warning: 'Telegram bot token not configured' };
  if (!chatId) return { success: false, warning: 'Telegram chat not linked' };

  pruneDispatchedReports();
  if (report?.id) {
    const lastTime = recentDispatchedReports.get(report.id);
    if (lastTime && Date.now() - lastTime < DEDUP_WINDOW_MS) {
      return { success: true, duplicateSkipped: true, message: 'Alert already dispatched recently' };
    }
    recentDispatchedReports.set(report.id, Date.now());
  }

  const priorityLabel =
    report.priority === 'Emergency' ? 'EMERGENCY' : String(report.priority || 'NORMAL').toUpperCase();
  const timestampLabel = new Date(report.timestamp || Date.now()).toLocaleString();
  const lat = isValidLocation(report.location) ? report.location.lat : 12.9716;
  const lng = isValidLocation(report.location) ? report.location.lng : 77.5946;
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

  const message =
    `<b>RoadGuard AI Incident Alert</b>\n\n` +
    `<b>Defect:</b> ${escapeHtml(report.type)}\n` +
    `<b>Priority:</b> ${escapeHtml(priorityLabel)}\n` +
    `<b>Department:</b> ${escapeHtml(report.department || 'Roads & Infrastructure')}\n` +
    `<b>Zone:</b> ${escapeHtml(report.zone || 'Central Zone')}\n` +
    `<b>Severity:</b> ${escapeHtml(report.severity)}\n` +
    `<b>AI Confidence:</b> ${Number(report.confidence) || 90}%\n` +
    `<b>Est. Repair Cost:</b> ₹${(Number(report.estimatedCost) || 0).toLocaleString()}\n` +
    `<b>Location:</b> ${escapeHtml(report.locationName || 'Report Coordinates')}\n` +
    `<b>Report ID:</b> <code>${escapeHtml(report.id)}</code>\n` +
    `<b>Citizen:</b> ${escapeHtml(report.userName || 'Citizen')} (ID: ${escapeHtml(report.userId || 'N/A')})\n` +
    `<b>Time:</b> ${escapeHtml(timestampLabel)}\n\n` +
    `<a href="${mapsUrl}">View on Google Maps</a>`;

  const baseUrl = `https://api.telegram.org/bot${botToken}`;

  if (typeof report.imageUrl === 'string' && report.imageUrl.startsWith('data:image/')) {
    try {
      const matches = report.imageUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      const mimeType = matches ? matches[1] : 'image/jpeg';
      const base64Data = matches ? matches[2] : report.imageUrl;
      const buffer = Buffer.from(base64Data, 'base64');
      const file = new File([buffer], 'report_incident.jpg', { type: mimeType });

      const formData = new FormData();
      formData.append('chat_id', chatId);
      formData.append('photo', file);
      formData.append('caption', message.slice(0, 1024));
      formData.append('parse_mode', 'HTML');

      const res = await axios.post(`${baseUrl}/sendPhoto`, formData, { timeout: 15000 });
      return { success: true, messageId: res.data?.result?.message_id, hasPhoto: true };
    } catch (e: any) {
      console.warn('sendPhoto base64 fallback:', e.response?.data?.description || e.message);
    }
  }

  if (typeof report.imageUrl === 'string' && (report.imageUrl.startsWith('https://') || report.imageUrl.startsWith('http://'))) {
    try {
      const res = await axios.post(
        `${baseUrl}/sendPhoto`,
        {
          chat_id: chatId,
          photo: report.imageUrl,
          caption: message.slice(0, 1024),
          parse_mode: 'HTML',
        },
        { timeout: 15000 }
      );
      return { success: true, messageId: res.data?.result?.message_id, hasPhoto: true };
    } catch (e: any) {
      console.warn('sendPhoto URL fallback:', e.response?.data?.description || e.message);
    }
  }

  const textRes = await axios.post(
    `${baseUrl}/sendMessage`,
    {
      chat_id: chatId,
      text: message,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
    },
    { timeout: 15000 }
  );
  return { success: true, messageId: textRes.data?.result?.message_id, hasPhoto: false };
}

const ANALYSIS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    hasDefect: { type: 'boolean', description: 'True if a genuine road or civic hazard is visible.' },
    type: {
      type: 'string',
      description:
        'Specific defect name (e.g. Pothole, Asphalt Crack, Overflowing Waste Bin, Waterlogging, Broken Streetlight) or "No Issue Detected".',
    },
    confidence: {
      type: 'integer',
      description: 'Confidence score as an integer from 50 to 99 (NOT a 0-1 decimal).',
    },
    severity: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] },
    priority: { type: 'string', enum: ['Low', 'Medium', 'High', 'Emergency'] },
    department: {
      type: 'string',
      enum: [
        'Roads & Infrastructure',
        'Water & Sewage Supply',
        'Electrical & Energy',
        'Sanitation & Health',
        'Emergency & Civic Safety',
      ],
    },
    zone: {
      type: 'string',
      enum: ['North Zone', 'South Zone', 'East Zone', 'West Zone', 'Central Zone'],
    },
    hazardWeight: { type: 'integer', description: 'Severity weight integer 0-10 (0 if no defect).' },
    estimatedCost: {
      type: 'integer',
      description: 'Estimated municipal repair cost in INR (e.g. 2500-25000 for defects; 0 if no defect).',
    },
    riskLevel: {
      type: 'string',
      description: 'Specific 1-2 sentence safety assessment describing what is actually visible in the photo and its impact.',
    },
    isEmergency: {
      type: 'boolean',
      description: 'True only for immediate life-safety hazards such as exposed live wires, fallen trees blocking roads, or open manholes.',
    },
  },
  required: [
    'hasDefect',
    'type',
    'confidence',
    'severity',
    'priority',
    'department',
    'zone',
    'hazardWeight',
    'estimatedCost',
    'riskLevel',
    'isEmergency',
  ],
};

function extractInteractionText(interaction: any): string {
  if (typeof interaction?.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text;
  }
  if (Array.isArray(interaction?.steps)) {
    let combined = '';
    for (const step of interaction.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const part of step.content) {
          if (part?.type === 'text' && typeof part.text === 'string') {
            combined += part.text;
          }
        }
      }
    }
    return combined;
  }
  return '';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  const config = loadConfig();
  let currentToken = (process.env.TELEGRAM_BOT_TOKEN || config?.botToken || '').replace(/\s+/g, '').trim();
  let activeChatId = (config?.chatId || process.env.TELEGRAM_CHAT_ID || '').toString().trim();
  let activeChatTitle = (config?.chatTitle || 'Authority Group').toString().trim();

  const configuredAdminId = (process.env.AUTHORITY_ADMIN_ID || 'Junaid').trim();
  const configuredAdminPassHash = hashPassword(process.env.AUTHORITY_ADMIN_PASS || 'Junaid6969');

  // API Route: Server-side Gemini AI Image Analysis (Interactions API)
  app.post('/api/analyze-image', async (req, res) => {
    try {
      const { image, location } = req.body || {};
      if (typeof image !== 'string' || !image.trim()) {
        return res.status(400).json({ success: false, error: 'A valid road image is required.' });
      }

      const mimeMatch = image.match(/^data:([^;,]+)(?:;[^;,]+)*;base64,/i);
      const rawMime = mimeMatch ? mimeMatch[1].trim().toLowerCase() : 'image/jpeg';
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
        return res.status(400).json({
          success: false,
          error: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photo.',
        });
      }

      const base64Data = (image.includes(',') ? image.split(',')[1] : image).replace(/\s+/g, '');
      if (!base64Data || base64Data.length < 32) {
        return res.status(400).json({ success: false, error: 'Image data appears empty or corrupted.' });
      }
      const approxBytes = Math.floor((base64Data.length * 3) / 4);
      if (approxBytes > 10 * 1024 * 1024) {
        return res.status(400).json({
          success: false,
          error: 'Image is too large (max 10 MB). Please upload a smaller photo.',
        });
      }

      const safeLocation = isValidLocation(location) ? location : undefined;
      const ai = getGeminiClient();

      const prompt = `You are a Municipal Civil Infrastructure AI Inspector for RoadGuard AI.
Analyze this image carefully. Determine whether there is an actual road defect, civic hazard, or public infrastructure issue present.

Civic hazards/defects to detect:
1. Roads: Pothole, Asphalt Crack, Road Fracture, Road Sinking, Damaged Divider, Road Erosion, Missing Manhole Cover.
2. Water & Drainage: Waterlogging, Flooded Road, Drainage Overflow, Sewage Leakage, Broken Pipeline.
3. Electrical: Broken Streetlight, Damaged Utility Pole, Exposed Wires, Damaged Traffic Signal.
4. Cleanliness: Garbage Accumulation, Debris Dumping, Overflowing Waste Bin.
5. Civic Safety: Fallen Tree/Branch, Blocked Roadway, Construction Hazard.

Rules:
- If the image shows a clean normal road, indoor room, person/selfie, food, document, pet, solid blank color, or no visible hazard, set "hasDefect": false, "type": "No Issue Detected", "hazardWeight": 0, "estimatedCost": 0, "isEmergency": false.
- If the image shows a genuine road or civic hazard, set "hasDefect": true and estimate severity, priority, department, hazardWeight (integer 1-10), confidence (integer 50-99, NOT a 0-1 decimal), and repair cost in INR.
- Describe specifically what you see in the image inside "riskLevel".
- Coordinates hint: ${safeLocation ? `${safeLocation.lat.toFixed(4)}, ${safeLocation.lng.toFixed(4)}` : 'default city center'}. Assign zone from: North Zone, South Zone, East Zone, West Zone, Central Zone.`;

      // Prefer gemini-3.5-flash-lite for fast (~2s), accurate structured vision analysis.
      const modelsToTry = ['gemini-3.5-flash-lite', 'gemini-helium'];
      let parsedResult: Record<string, unknown> | null = null;
      let usedModel = modelsToTry[0];
      let lastError: any = null;
      const startedAt = Date.now();

      for (const model of modelsToTry) {
        let attempts = 0;
        const maxAttempts = model === 'gemini-3.5-flash-lite' ? 2 : 1;
        while (attempts < maxAttempts && !parsedResult) {
          attempts++;
          try {
            const interaction = await (ai.interactions.create as any)(
              {
                model,
                input: [
                  {
                    type: 'image',
                    mime_type: mimeType,
                    data: base64Data,
                  },
                  {
                    type: 'text',
                    text: prompt,
                  },
                ],
                store: false,
                generation_config: {
                  thinking_level: 'minimal',
                },
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: ANALYSIS_RESPONSE_SCHEMA,
                },
              },
              {
                timeout: model === 'gemini-3.5-flash-lite' ? 18000 : 22000,
                maxRetries: 0,
              }
            );

            const text = extractInteractionText(interaction);
            if (!text || !text.trim()) {
              throw new Error('Gemini returned an empty response.');
            }

            const parsed = extractJsonPayload(text);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              parsedResult = parsed as Record<string, unknown>;
              usedModel = model;
              break;
            }
            throw new Error('Gemini returned an unexpected JSON structure.');
          } catch (err: any) {
            lastError = err;
            const status = err?.status ?? err?.code;
            const msg = String(err?.message || '');
            console.warn(`[AI] Model ${model} attempt ${attempts} failed:`, status, msg);

            const isAuthOrQuota =
              status === 400 ||
              status === 401 ||
              status === 403 ||
              status === 429 ||
              /API_KEY_INVALID|PERMISSION_DENIED|RESOURCE_EXHAUSTED|quota/i.test(msg);

            if (isAuthOrQuota) {
              // Fail fast on invalid key / permission / quota so user gets accurate guidance
              const formatted = formatGeminiError(err);
              return res.status(formatted.status).json({ success: false, error: formatted.message });
            }

            const isTransient =
              status === 503 ||
              status === 504 ||
              /high demand|temporarily unavailable|ECONNRESET|ETIMEDOUT/i.test(msg);

            if (isTransient && attempts < maxAttempts) {
              await new Promise((resolve) => setTimeout(resolve, 400 * attempts));
            } else {
              break;
            }
          }
        }
        if (parsedResult) break;
      }

      if (!parsedResult) {
        const formatted = formatGeminiError(lastError);
        return res.status(formatted.status).json({ success: false, error: formatted.message });
      }

      const normalized = normalizeAnalysisResult(parsedResult, safeLocation);
      return res.json({
        success: true,
        data: normalized,
        model: usedModel,
        durationMs: Date.now() - startedAt,
      });
    } catch (err: any) {
      const formatted = formatGeminiError(err);
      console.error('[AI] /api/analyze-image error:', err?.message || err);
      return res.status(formatted.status).json({ success: false, error: formatted.message });
    }
  });

  // API Routes: Reports Store Synchronization
  app.get('/api/reports', (_req, res) => {
    try {
      const reports = loadServerReports();
      res.json({ success: true, reports });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.post('/api/reports', async (req, res) => {
    try {
      const { report } = req.body || {};
      if (!report || typeof report !== 'object' || typeof report.id !== 'string' || !report.id.trim()) {
        return res.status(400).json({ success: false, error: 'Valid report payload with id is required.' });
      }
      if (!isValidLocation(report.location)) {
        return res.status(400).json({ success: false, error: 'Valid latitude and longitude coordinates are required.' });
      }
      if (!isSafeImageUrl(report.imageUrl)) {
        return res.status(400).json({ success: false, error: 'Valid image URL or image data is required.' });
      }
      if (report.status && !isValidReportStatus(report.status)) {
        return res.status(400).json({ success: false, error: 'Invalid report status value.' });
      }

      const sanitizedReport = {
        ...report,
        id: report.id.trim().slice(0, 128),
        userId: String(report.userId || 'citizen').slice(0, 128),
        userName: String(report.userName || 'Citizen').slice(0, 120),
        type: String(report.type || 'Infrastructure Defect').slice(0, 160),
        status: isValidReportStatus(report.status) ? report.status : 'Pending',
        timestamp: typeof report.timestamp === 'number' && Number.isFinite(report.timestamp) ? report.timestamp : Date.now(),
        estimatedCost: typeof report.estimatedCost === 'number' && Number.isFinite(report.estimatedCost) ? Math.max(0, report.estimatedCost) : 0,
        confidence: typeof report.confidence === 'number' && Number.isFinite(report.confidence) ? Math.max(0, Math.min(100, report.confidence)) : 90,
      };

      const reports = loadServerReports();
      const existingIdx = reports.findIndex((r: any) => r.id === sanitizedReport.id);
      if (existingIdx >= 0) {
        reports[existingIdx] = { ...reports[existingIdx], ...sanitizedReport };
      } else {
        reports.unshift(sanitizedReport);
      }
      saveServerReports(reports);

      let telegramResult = null;
      if (activeChatId && currentToken) {
        try {
          telegramResult = await sendTelegramAlert(sanitizedReport, currentToken, activeChatId);
          pushDeliveryLog({
            timestamp: new Date().toISOString(),
            reportId: sanitizedReport.id,
            status: telegramResult.success ? 'Success' : 'Notice',
            chatId: activeChatId,
            messageId: telegramResult.messageId,
          });
        } catch (tgErr: any) {
          pushDeliveryLog({
            timestamp: new Date().toISOString(),
            reportId: sanitizedReport.id,
            status: 'Notice',
            chatId: activeChatId,
            error: tgErr.response?.data?.description || tgErr.message,
          });
        }
      }

      res.json({ success: true, report: sanitizedReport, telegramResult });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.patch('/api/reports/:id/status', async (req, res) => {
    try {
      const { id } = req.params;
      const { status } = req.body || {};
      if (!isValidReportStatus(status)) {
        return res.status(400).json({ success: false, error: 'Invalid report status value.' });
      }

      const reports = loadServerReports();
      const target = reports.find((r: any) => r.id === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Report not found.' });
      }

      target.status = status;
      target.updatedAt = Date.now();
      saveServerReports(reports);

      if (activeChatId && currentToken) {
        try {
          const statusUpdateMsg =
            `<b>RoadGuard Status Update</b>\n\n` +
            `<b>Report:</b> ${escapeHtml(target.type)}\n` +
            `<b>New Status:</b> <b>${escapeHtml(status)}</b>\n` +
            `<b>Location:</b> ${escapeHtml(target.locationName || 'N/A')}\n` +
            `<b>ID:</b> <code>${escapeHtml(target.id)}</code>`;
          await axios.post(
            `https://api.telegram.org/bot${currentToken}/sendMessage`,
            {
              chat_id: activeChatId,
              text: statusUpdateMsg,
              parse_mode: 'HTML',
            },
            { timeout: 10000 }
          );
        } catch {
          // Ignore Telegram notification failures during status transition
        }
      }

      res.json({ success: true, id, status });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.delete('/api/reports/:id', (req, res) => {
    try {
      const { id } = req.params;
      const reports = loadServerReports();
      const initialCount = reports.length;
      const updatedReports = reports.filter((r: any) => r.id !== id);
      if (updatedReports.length !== initialCount) {
        saveServerReports(updatedReports);
      }
      res.json({ success: true, id, deleted: updatedReports.length !== initialCount });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // API Routes: Authority Authentication
  app.post('/api/authority/login', (req, res) => {
    const cleanId = String(req.body?.id || '').trim();
    const cleanPass = String(req.body?.password || '').trim();
    if (!cleanId || !cleanPass) {
      return res.status(400).json({ success: false, error: 'Please enter both Authority ID and Password.' });
    }

    const idMatches = cleanId.toLowerCase() === configuredAdminId.toLowerCase();
    const passCheck = verifyPassword(cleanPass, configuredAdminPassHash);
    if (!idMatches || !passCheck.valid) {
      return res.status(401).json({
        success: false,
        error: 'Access Denied: Incorrect Authority ID or Password.',
      });
    }

    return res.json({
      success: true,
      admin: {
        id: configuredAdminId,
        name: `Commissioner ${configuredAdminId}`,
        role: 'admin',
        title: 'Chief Municipal Officer & Commander',
        department: 'Urban Safety & Infrastructure Bureau',
        avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=120&q=80',
      },
    });
  });

  // API Routes: Citizen Registration & Profile Management
  app.get('/api/citizens', (_req, res) => {
    try {
      const citizens = loadServerCitizens();
      const safeCitizens = citizens.map(({ password: _p, ...c }) => c);
      res.json({ success: true, citizens: safeCitizens });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.post('/api/citizens/register', (req, res) => {
    try {
      const { id, password, name, email, zone, avatarUrl } = req.body || {};
      const cleanId = String(id || '').trim();
      const cleanPass = String(password || '').trim();
      const cleanName = String(name || '').trim();

      if (!cleanId || cleanId.length < 3 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
        return res.status(400).json({
          success: false,
          error: 'Citizen ID must be at least 3 characters (letters, numbers, underscores, or hyphens).',
        });
      }
      if (!cleanPass || cleanPass.length < 4) {
        return res.status(400).json({ success: false, error: 'Password must be at least 4 characters.' });
      }
      if (!cleanName) {
        return res.status(400).json({ success: false, error: 'Full name is required.' });
      }

      const citizens = loadServerCitizens();
      const exists = citizens.find((c) => c.id.toLowerCase() === cleanId.toLowerCase());
      if (exists) {
        return res.status(409).json({
          success: false,
          error: `Citizen ID "${cleanId}" is already registered. Please choose another ID or sign in.`,
        });
      }

      const safeAvatar = isSafeImageUrl(avatarUrl)
        ? avatarUrl
        : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=120&q=80';

      const newCitizen = {
        id: cleanId,
        password: hashPassword(cleanPass),
        name: cleanName.slice(0, 100),
        email: String(email || '').trim().slice(0, 150) || `${cleanId.toLowerCase()}@citizen.roadguard.ai`,
        role: 'citizen',
        rank: 'Civic Scout',
        points: 100,
        reportCount: 0,
        resolvedCount: 0,
        zone: String(zone || 'Central Zone').slice(0, 60),
        avatarUrl: safeAvatar,
        badges: ['Civic Pioneer', 'Verified Citizen'],
        registeredAt: Date.now(),
      };

      citizens.push(newCitizen);
      saveServerCitizens(citizens);

      const { password: _p, ...safeProfile } = newCitizen;
      res.json({
        success: true,
        citizen: safeProfile,
        message: 'Welcome to RoadGuard AI! 100 Civic Points granted.',
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.post('/api/citizens/login', (req, res) => {
    try {
      const cleanId = String(req.body?.id || '').trim();
      const cleanPass = String(req.body?.password || '').trim();
      if (!cleanId || !cleanPass) {
        return res.status(400).json({ success: false, error: 'Please enter both Citizen ID and Password.' });
      }

      const citizens = loadServerCitizens();
      const target = citizens.find((c) => c.id.toLowerCase() === cleanId.toLowerCase());
      const check = target ? verifyPassword(cleanPass, target.password) : { valid: false, needsUpgrade: false };

      if (!target || !check.valid) {
        return res.status(401).json({
          success: false,
          error:
            'Incorrect Citizen ID or Password. If you are a new user, please switch to New Registration or continue with Google.',
        });
      }

      if (check.needsUpgrade) {
        target.password = hashPassword(cleanPass);
        saveServerCitizens(citizens);
      }

      const { password: _p, ...safeProfile } = target;
      res.json({ success: true, citizen: safeProfile });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.post('/api/citizens/award', (req, res) => {
    try {
      const { id, points = 25, isResolved = false } = req.body || {};
      const cleanPoints = Number(points);
      if (!Number.isFinite(cleanPoints) || cleanPoints < 0 || cleanPoints > 100) {
        return res.status(400).json({ success: false, error: 'Invalid point award amount.' });
      }

      const citizens = loadServerCitizens();
      const target = citizens.find((c) => c.id.toLowerCase() === String(id || '').trim().toLowerCase());

      if (target) {
        target.points = (Number(target.points) || 0) + cleanPoints;
        if (!isResolved) {
          target.reportCount = (Number(target.reportCount) || 0) + 1;
        } else {
          target.resolvedCount = (Number(target.resolvedCount) || 0) + 1;
        }

        if (target.points >= 500) target.rank = 'City Hero';
        else if (target.points >= 200) target.rank = 'Urban Guardian';
        else target.rank = 'Civic Scout';

        if (!Array.isArray(target.badges)) target.badges = [];
        if (target.reportCount >= 1 && !target.badges.includes('Early Sentinel')) target.badges.push('Early Sentinel');
        if (target.reportCount >= 5 && !target.badges.includes('Hazard Spotter')) target.badges.push('Hazard Spotter');
        if (target.points >= 200 && !target.badges.includes('Urban Guardian')) target.badges.push('Urban Guardian');
        if (target.points >= 500 && !target.badges.includes('City Hero')) target.badges.push('City Hero');

        saveServerCitizens(citizens);
        const { password: _p, ...safeProfile } = target;
        return res.json({ success: true, citizen: safeProfile });
      }

      res.status(404).json({ success: false, error: 'Citizen not found' });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // API Routes: Telegram System (never returns raw bot token)
  app.get('/api/telegram/status', async (_req, res) => {
    let botInfo = null;
    let botError = null;
    if (!currentToken) {
      botError = 'Telegram bot token is not configured yet.';
    } else {
      try {
        const response = await axios.get(`https://api.telegram.org/bot${currentToken}/getMe`, {
          timeout: 8000,
        });
        botInfo = response.data.result;
      } catch (e: any) {
        botError = e.response?.data?.description || e.message;
      }
    }

    res.json({
      activeChatId: activeChatId || null,
      activeChatTitle,
      isConfigured: Boolean(activeChatId && currentToken),
      hasToken: Boolean(currentToken),
      botTokenMasked: maskSecret(currentToken),
      botInfo,
      botError,
      deliveryLogs: deliveryLogs.slice(-20).reverse(),
    });
  });

  app.post('/api/telegram/update-token', async (req, res) => {
    try {
      const token = String(req.body?.token || '').replace(/\s+/g, '').trim();
      if (!token) return res.status(400).json({ success: false, error: 'Token is required.' });
      currentToken = token;
      saveConfig(activeChatId || '', activeChatTitle, currentToken);

      try {
        const testRes = await axios.get(`https://api.telegram.org/bot${currentToken}/getMe`, {
          timeout: 8000,
        });
        return res.json({
          success: true,
          message: `Bot verified: @${testRes.data.result.username}`,
          botInfo: testRes.data.result,
          botTokenMasked: maskSecret(currentToken),
        });
      } catch (e: any) {
        return res.json({
          success: true,
          message: `Token saved, but verification noted: ${e.response?.data?.description || e.message}`,
          warning: e.response?.data?.description || e.message,
          botTokenMasked: maskSecret(currentToken),
        });
      }
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.post('/api/telegram/set-chat', async (req, res) => {
    try {
      const chatId = String(req.body?.chatId || '').trim();
      const chatTitle = String(req.body?.chatTitle || 'Authority Group').trim();
      if (!chatId) return res.status(400).json({ success: false, error: 'Chat ID is required.' });

      activeChatId = chatId;
      activeChatTitle = chatTitle;
      saveConfig(activeChatId, activeChatTitle, currentToken || undefined);

      let pingSuccess = false;
      let pingError = null;
      if (currentToken) {
        try {
          const confirmationMsg =
            `<b>RoadGuard AI System Linked</b>\n\n` +
            `Authorized Command Center: <b>${escapeHtml(activeChatTitle)}</b>\n` +
            `Chat ID: <code>${escapeHtml(activeChatId)}</code>\n` +
            `Status: Ready to receive real-time incident dispatches.`;
          await axios.post(
            `https://api.telegram.org/bot${currentToken}/sendMessage`,
            {
              chat_id: activeChatId,
              text: confirmationMsg,
              parse_mode: 'HTML',
            },
            { timeout: 10000 }
          );
          pingSuccess = true;
        } catch (err: any) {
          pingError = err.response?.data?.description || err.message;
        }
      } else {
        pingError = 'Bot token is not configured yet.';
      }

      res.json({
        success: true,
        chatId: activeChatId,
        chatTitle: activeChatTitle,
        pingSuccess,
        pingError,
        message: pingSuccess
          ? `Successfully linked and sent ping to ${activeChatTitle}!`
          : `Linked Chat ID ${activeChatId}. (Ping notice: ${pingError || 'Verify bot is member'})`,
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  app.get('/api/telegram/setup', async (_req, res) => {
    try {
      if (!currentToken) {
        return res.status(200).json({
          success: false,
          message: 'Telegram bot token is not configured yet. Configure TELEGRAM_BOT_TOKEN or enter one below.',
        });
      }

      const response = await axios.get(`https://api.telegram.org/bot${currentToken}/getUpdates`, {
        params: { limit: 100, timeout: 5 },
        timeout: 10000,
      });
      const updates = response.data.result;

      if (Array.isArray(updates) && updates.length > 0) {
        const candidate = [...updates].reverse().find((u: any) => {
          const chat = u.message?.chat || u.my_chat_member?.chat || u.channel_post?.chat || u.edited_message?.chat;
          return Boolean(chat?.id);
        });

        const targetChat =
          candidate?.message?.chat ||
          candidate?.my_chat_member?.chat ||
          candidate?.channel_post?.chat ||
          candidate?.edited_message?.chat;

        if (targetChat?.id) {
          activeChatId = targetChat.id.toString();
          activeChatTitle = targetChat.title || targetChat.first_name || targetChat.username || 'Authority Channel';
          saveConfig(activeChatId, activeChatTitle, currentToken);

          const linkMsg =
            `<b>RoadGuard AI System Linked</b>\n\n` +
            `This chat has been successfully linked as your Command Center.\n` +
            `<b>Authority:</b> ${escapeHtml(activeChatTitle)}\n` +
            `<b>Chat ID:</b> <code>${escapeHtml(activeChatId)}</code>\n` +
            `<b>Status:</b> Ready to receive real-time citizen reports.`;

          try {
            await axios.post(
              `https://api.telegram.org/bot${currentToken}/sendMessage`,
              {
                chat_id: activeChatId,
                text: linkMsg,
                parse_mode: 'HTML',
              },
              { timeout: 10000 }
            );
          } catch (e) {
            console.error('Failed to send link confirmation message:', e);
          }

          return res.json({
            success: true,
            chatId: activeChatId,
            chatTitle: activeChatTitle,
            message: `Successfully linked to: ${activeChatTitle} (ID: ${activeChatId})`,
          });
        }
      }
      res.json({
        success: false,
        message:
          'No recent Telegram messages detected. Open https://t.me/roadguardmessenger_bot and send /start, or add the bot to your group and post a message.',
      });
    } catch (error: any) {
      res.status(200).json({
        success: false,
        message: `Telegram polling notice: ${error.response?.data?.description || error.message}`,
      });
    }
  });

  app.post('/api/reports/notify', async (req, res) => {
    const logEntry: any = {
      timestamp: new Date().toISOString(),
      reportId: req.body?.report?.id,
      attempt: deliveryLogs.length + 1,
    };

    try {
      const { report } = req.body || {};
      if (!report) {
        return res.status(200).json({ success: false, warning: 'Missing report payload' });
      }
      if (!activeChatId || !currentToken) {
        const warningMsg = 'Telegram system not linked yet. Connect via Authority Dashboard.';
        logEntry.status = 'Skipped';
        logEntry.error = warningMsg;
        pushDeliveryLog(logEntry);
        return res.status(200).json({ success: false, warning: warningMsg });
      }

      const alertResult = await sendTelegramAlert(report, currentToken, activeChatId);
      logEntry.status = alertResult.success ? 'Success' : 'Notice';
      logEntry.chatId = activeChatId;
      logEntry.messageId = alertResult.messageId;
      pushDeliveryLog(logEntry);

      return res.status(200).json(alertResult);
    } catch (error: any) {
      console.error('[NOTIFY] Delivery error:', error.message);
      logEntry.status = 'Notice';
      logEntry.error = error.message;
      pushDeliveryLog(logEntry);
      return res.status(200).json({ success: false, warning: error.message });
    }
  });

  app.post('/api/telegram/test', async (_req, res) => {
    try {
      if (!currentToken) throw new Error('Telegram bot token is not configured.');
      if (!activeChatId) throw new Error('No active chat linked. Enter a Chat ID or click Auto-Sync.');

      const testMsg =
        `<b>RoadGuard AI Connection Test</b>\n\n` +
        `This is a verified test notification from your Intelligence Dashboard.\n` +
        `<b>Chat ID:</b> <code>${escapeHtml(activeChatId)}</code>\n` +
        `<b>Time:</b> ${escapeHtml(new Date().toLocaleTimeString())}\n\n` +
        `Notifications are live and active.`;

      const response = await axios.post(
        `https://api.telegram.org/bot${currentToken}/sendMessage`,
        {
          chat_id: activeChatId,
          text: testMsg,
          parse_mode: 'HTML',
        },
        { timeout: 10000 }
      );

      res.json({
        success: true,
        messageId: response.data?.result?.message_id,
        message: 'Test message sent successfully to Telegram!',
      });
    } catch (e: any) {
      res.status(200).json({
        success: false,
        message: `Telegram test notice: ${e.response?.data?.description || e.message}`,
      });
    }
  });

  // Return JSON 404 for unknown API paths instead of SPA HTML
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ success: false, error: 'API endpoint not found.' });
  });

  // Production static serving vs Development Vite middleware
  const distPath = path.join(process.cwd(), 'dist');
  const isBundledProd =
    process.env.NODE_ENV === 'production' ||
    path.basename(process.argv[1] || '').endsWith('.cjs');

  if (!isBundledProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT} (mode: ${isBundledProd ? 'production' : 'development'})`);
  });
}

startServer();
