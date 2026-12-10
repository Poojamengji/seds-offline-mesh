import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const STATE_FILE = path.resolve(__dirname, '.seds-state.json');

interface ServerAlertRecord {
  id: string;
  createdAt: string;
  deliveredAt?: string;
  profileId: string;
  profileName: string;
  emergencyContact: string;
  contactsNotified: Array<{ id: string; name: string; phone: string; relation: string }>;
  liveLocation: Record<string, unknown>;
  audioClip?: Record<string, unknown>;
  photo?: Record<string, unknown>;
  chainHash?: string;
  prevHash?: string;
  covert?: boolean;
  helpfulNote: string;
  scenarioId: string;
  scenarioTitle: string;
  silentMode: boolean;
  telemetry: Record<string, unknown>;
  plainRiskReason: string;
  deliveryStatus: string;
  hopIndex: number;
  hopPath: string[];
  summary?: Record<string, unknown>;
  isSummarizing?: boolean;
}

interface ServerPersonProfile {
  id: string;
  displayName: string;
  shortName: string;
  subtitle: string;
  avatarUrl: string;
  relationshipNote: string;
  helpfulNote: string;
  emergencyContact: string;
  defaultContacts: Array<{ id: string; name: string; phone: string; relation: string }>;
  defaultCoordinates: { lat: number; lng: number };
  defaultSilentMode: boolean;
  defaultTelemetry: Record<string, unknown>;
  isCustom?: boolean;
}

interface PersistedServerState {
  profiles: ServerPersonProfile[];
  contactsByProfile: Record<
    string,
    Array<{ id: string; name: string; phone: string; relation: string }>
  >;
  alerts: ServerAlertRecord[];
}

function loadServerState(): PersistedServerState {
  const empty: PersistedServerState = {
    profiles: [],
    contactsByProfile: {},
    alerts: [],
  };
  try {
    if (!fs.existsSync(STATE_FILE)) return empty;
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedServerState>;
    return {
      profiles: Array.isArray(parsed.profiles) ? parsed.profiles : [],
      contactsByProfile:
        parsed.contactsByProfile && typeof parsed.contactsByProfile === 'object'
          ? parsed.contactsByProfile
          : {},
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
    };
  } catch {
    return empty;
  }
}

function persistServerState(state: PersistedServerState): void {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state), 'utf8');
  } catch {
    // Fallback: strip large base64 audio payloads if disk write fails
    try {
      const compact: PersistedServerState = {
        ...state,
        alerts: state.alerts.map((a) => ({ ...a, audioClip: undefined })),
      };
      fs.writeFileSync(STATE_FILE, JSON.stringify(compact), 'utf8');
    } catch {
      // Ignore disk errors
    }
  }
}

interface SosEmailRequestBody {
  recipients?: string[];
  alert?: ServerAlertRecord;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function photoAttachment(photo: Record<string, unknown> | undefined): {
  filename: string;
  content: string;
  content_type: string;
} | null {
  const dataUrl = typeof photo?.dataUrl === 'string' ? photo.dataUrl : '';
  if (!dataUrl.startsWith('data:image/')) return null;

  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex < 0) return null;

  const header = dataUrl.slice(5, commaIndex);
  const payload = dataUrl.slice(commaIndex + 1);
  const mimeType = header.split(';')[0]?.trim() || 'image/jpeg';
  const isBase64 = /;base64/i.test(header);
  const content = isBase64
    ? payload
    : Buffer.from(decodeURIComponent(payload), 'utf8').toString('base64');
  const extension = mimeType.includes('png') ? 'png' : 'jpg';

  return {
    filename: `scene-snapshot.${extension}`,
    content,
    content_type: mimeType,
  };
}

function voiceAttachment(audioClip: Record<string, unknown> | undefined): {
  filename: string;
  content: string;
  content_type: string;
} | null {
  const dataUrl = typeof audioClip?.dataUrl === 'string' ? audioClip.dataUrl : '';
  if (!dataUrl.startsWith('data:')) return null;

  const commaIndex = dataUrl.indexOf(',');
  if (commaIndex < 0) return null;

  const header = dataUrl.slice(5, commaIndex);
  const payload = dataUrl.slice(commaIndex + 1);
  const parts = header.split(';').map((part) => part.trim()).filter(Boolean);
  const mimeType =
    parts.shift()?.trim() || String(audioClip?.mimeType ?? 'audio/webm');
  const isBase64 = parts.some((part) => part.toLowerCase() === 'base64');
  let content: string;

  try {
    content = isBase64
      ? payload
      : Buffer.from(decodeURIComponent(payload)).toString('base64');
  } catch {
    return null;
  }

  const normalizedMimeType = mimeType.split(';')[0].trim().toLowerCase();
  const extension = normalizedMimeType.includes('wav') || normalizedMimeType.includes('wave')
    ? 'wav'
    : normalizedMimeType.includes('mp4') || normalizedMimeType.includes('m4a')
      ? 'm4a'
      : normalizedMimeType.includes('ogg')
        ? 'ogg'
        : normalizedMimeType.includes('mpeg') || normalizedMimeType.includes('mp3')
          ? 'mp3'
          : normalizedMimeType.includes('webm')
            ? 'webm'
            : 'wav';

  return {
    filename: `seds-voice-recording.${extension}`,
    content,
    content_type: normalizedMimeType || 'audio/webm',
  };
}

interface SummaryRequestBody {
  incident?: {
    id: string;
    createdAt: string;
    scenarioTitle: string;
    silentMode: boolean;
    deliveryStatus: string;
    hopPath: string[];
    telemetry: {
      impactG: number;
      heartRateBpm: number;
      inactivitySeconds: number;
      tiltAngleDeg: number;
      locationLabel: string;
      areaNote: string;
    };
    plainRiskReason: string;
  };
  profile?: {
    displayName: string;
    subtitle: string;
    relationshipNote: string;
    helpfulNote: string;
    emergencyContact: string;
  };
  apiKey?: string;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  const serverState = loadServerState();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasServerKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/sos-email', async (req, res) => {
    const body = req.body as SosEmailRequestBody | undefined;
    const alert = body?.alert;
    const recipients = Array.isArray(body?.recipients)
      ? body.recipients
          .map((email) => (typeof email === 'string' ? email.trim() : ''))
          .filter(validEmail)
      : [];

    if (!alert || recipients.length === 0) {
      res.status(400).json({ error: 'Missing alert or valid email recipients.' });
      return;
    }

    const emailProvider =
      process.env.EMAIL_PROVIDER?.trim().toLowerCase() === 'smtp'
        ? 'gmail'
        : process.env.EMAIL_PROVIDER?.trim().toLowerCase() || 'resend';

    let apiKey = '';
    let from = '';
    let gmailUser = '';
    let gmailAppPassword = '';
    const brevoApiKey = process.env.BREVO_API_KEY?.trim() ?? '';

    if (emailProvider === 'gmail') {
      gmailUser = process.env.GMAIL_USER?.trim() ?? '';
      gmailAppPassword = process.env.GMAIL_APP_PASSWORD?.trim() ?? '';
      from =
        process.env.GMAIL_FROM?.trim() ||
        (gmailUser ? `SEDS <${gmailUser}>` : '');

      if (!gmailUser || !gmailAppPassword || !from) {
        res.status(503).json({
          error:
            'Gmail email is not configured. Set EMAIL_PROVIDER=gmail, GMAIL_USER, GMAIL_APP_PASSWORD, and GMAIL_FROM (optional). Gmail requires 2-Step Verification + App Password.',
          emailNotConfigured: true,
        });
        return;
      }
    } else if (emailProvider === 'brevo') {
      // Brevo free tier. No verified domain required; verify your sender email
      // in Brevo. SMTP login + SMTP key come from Brevo SMTP & API settings.
      gmailUser =
        process.env.BREVO_SMTP_USER?.trim() ||
        process.env.BREVO_SMTP_LOGIN?.trim() ||
        process.env.SMTP_LOGIN?.trim() ||
        '';
      gmailAppPassword =
        process.env.BREVO_SMTP_KEY?.trim() ||
        process.env.BREVO_SMTP_PASSWORD?.trim() ||
        process.env.BREVO_SMTP_API_KEY?.trim() ||
        process.env.SMTP_KEY?.trim() ||
        '';
      from = process.env.BREVO_FROM?.trim() || process.env.SMTP_FROM?.trim() || '';

      if (!from || (!brevoApiKey && (!gmailUser || !gmailAppPassword))) {
        res.status(503).json({
          error:
            'Brevo email is not configured. Set EMAIL_PROVIDER=brevo, BREVO_FROM, and BREVO_API_KEY (recommended), or BREVO_SMTP_USER + BREVO_SMTP_KEY. Verify BREVO_FROM sender in Brevo; no paid domain required.',
          emailNotConfigured: true,
        });
        return;
      }
    } else {
      apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
      from = process.env.RESEND_FROM?.trim() ?? '';
      if (!apiKey || !from) {
        res.status(503).json({
          error:
            'Automatic email is not configured. Set EMAIL_PROVIDER=gmail for free Gmail, or RESEND_API_KEY + RESEND_FROM.',
          emailNotConfigured: true,
        });
        return;
      }
    }

    const liveLocation = alert.liveLocation ?? {};
    const lat = Number(liveLocation.lat);
    const lng = Number(liveLocation.lng);
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0);
    const mapUrl = hasCoords ? `https://maps.google.com/?q=${lat},${lng}` : '';
    const profileName = String(alert.profileName ?? 'Protected person');
    const scenarioTitle = String(alert.scenarioTitle ?? 'Real-time SOS');
    const locationLabel = String(liveLocation.label ?? 'Live GPS');
    const accuracyM = Number(liveLocation.accuracyM);
    const accuracyNote = Number.isFinite(accuracyM)
      ? ` (accuracy ~${Math.round(accuracyM)}m)`
      : '';
    const whatHappened =
      typeof alert.summary?.whatHappened === 'string'
        ? alert.summary.whatHappened
        : String(alert.plainRiskReason ?? 'Real-time emergency triggered.');
    const createdAt = String(alert.createdAt ?? new Date().toISOString());
    const voice = voiceAttachment(alert.audioClip);
    const voiceNote = voice ? 'A voice recording is attached.' : 'No voice recording was captured.';
    const photo = photoAttachment(alert.photo);
    const photoNote = photo
      ? 'A camera snapshot is attached as evidence.'
      : 'No camera snapshot was captured.';

    const subject = `${alert.covert === true ? 'COVERT SOS' : 'SOS'} - ${profileName} - ${scenarioTitle}`;
    const chainHash = typeof alert.chainHash === 'string' ? alert.chainHash : '';
    const prevHash = typeof alert.prevHash === 'string' ? alert.prevHash : '';
    const covertWarning =
      alert.covert === true
        ? 'COVERT ALERT: the alarm was stopped using the duress gesture. The user may be under coercion - call them now.'
        : '';
    const text = [
      `${alert.covert === true ? 'COVERT ' : ''}SOS - ${profileName}`,
      scenarioTitle,
      covertWarning,
      `Time: ${createdAt}`,
      `What happened: ${whatHappened}`,
      `Location: ${locationLabel}${accuracyNote}`,
      hasCoords ? `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'GPS: unavailable (not captured)',
      hasCoords ? `Google Maps: ${mapUrl}` : 'Google Maps: unavailable',
      voiceNote,
      photoNote,
      chainHash ? `Evidence chain: ${chainHash}` : '',
      prevHash ? `Previous alert hash: ${prevHash}` : '',
      'Also escalated to: Emergency Services 112 (demo target - tap-to-call only).',
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <h1>${alert.covert === true ? 'COVERT ' : ''}SOS - ${escapeHtml(profileName)}</h1>
      ${covertWarning ? `<p style="padding:10px 12px;border-radius:8px;background:#fee2e2;color:#7f1d1d;font-weight:700;">${escapeHtml(covertWarning)}</p>` : ''}
      <p><strong>${escapeHtml(scenarioTitle)}</strong></p>
      <p><strong>Time:</strong> ${escapeHtml(createdAt)}</p>
      <p><strong>What happened:</strong> ${escapeHtml(whatHappened)}</p>
      <p><strong>Location:</strong> ${escapeHtml(locationLabel)}${escapeHtml(accuracyNote)}</p>
      <p><strong>GPS:</strong> ${hasCoords ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : 'Unavailable (not captured)'}</p>
      ${hasCoords ? `<p><a href="${mapUrl}">Open live GPS map</a></p>` : '<p>GPS unavailable - no fabricated coordinates.</p>'}
      <p>${escapeHtml(voiceNote)}</p>
      <p>${escapeHtml(photoNote)}</p>
      ${chainHash ? `<p><strong>Evidence chain:</strong> <code>${escapeHtml(chainHash)}</code></p>` : ''}
      ${prevHash ? `<p><strong>Previous alert:</strong> <code>${escapeHtml(prevHash)}</code></p>` : ''}
      <p><strong>Also escalated to:</strong> Emergency Services 112 (demo target - tap-to-call only).</p>
    `;

    try {
      // Brevo HTTP API works from any IP (SMTP keys are often IP-locked).
      if (emailProvider === 'brevo' && brevoApiKey) {
        const senderMatch = from.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
        const sender = senderMatch
          ? {
              email: senderMatch[2].trim(),
              name: senderMatch[1].trim() || undefined,
            }
          : { email: from.trim() };

        const brevoResponse = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': brevoApiKey,
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify({
            sender,
            to: recipients.map((email) => ({ email })),
            subject,
            htmlContent: html,
            textContent: text,
            attachment: [
              ...(voice
                ? [{ name: voice.filename, content: voice.content }]
                : []),
              ...(photo
                ? [{ name: photo.filename, content: photo.content }]
                : []),
            ],
          }),
        });

        if (!brevoResponse.ok) {
          const errorText = await brevoResponse.text();
          throw new Error(
            `Brevo API rejected request (${brevoResponse.status}): ${errorText.slice(0, 300)}`,
          );
        }

        res.json({
          ok: true,
          recipients: recipients.length,
          voiceAttached: Boolean(voice),
          provider: 'brevo-api',
        });
        return;
      }

      if (emailProvider === 'gmail' || emailProvider === 'brevo') {
        const nodemailer = await import('nodemailer');
        const isBrevo = emailProvider === 'brevo';
        const transporter = nodemailer.default.createTransport(
          isBrevo
            ? {
                host: process.env.BREVO_SMTP_HOST?.trim() || 'smtp-relay.brevo.com',
                port: Number(process.env.BREVO_SMTP_PORT ?? 587) || 587,
                secure: false,
                auth: { user: gmailUser, pass: gmailAppPassword },
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 20000,
              }
            : {
                service: 'gmail',
                auth: { user: gmailUser, pass: gmailAppPassword },
                connectionTimeout: 10000,
                greetingTimeout: 10000,
                socketTimeout: 20000,
              },
        );

        await transporter.sendMail({
          from,
          to: recipients.join(', '),
          subject,
          text,
          html,
          attachments: [
            ...(voice
              ? [
                  {
                    filename: voice.filename,
                    content: Buffer.from(voice.content, 'base64'),
                    contentType: voice.content_type,
                  },
                ]
              : []),
            ...(photo
              ? [
                  {
                    filename: photo.filename,
                    content: Buffer.from(photo.content, 'base64'),
                    contentType: photo.content_type,
                  },
                ]
              : []),
          ],
        });

        res.json({
          ok: true,
          recipients: recipients.length,
          voiceAttached: Boolean(voice),
          provider: emailProvider,
        });
        return;
      }

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: recipients,
          subject,
          text,
          html,
          attachments: [
            ...(voice ? [voice] : []),
            ...(photo ? [photo] : []),
          ],
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `Email provider rejected request (${response.status}): ${errorText.slice(0, 300)}`,
        );
      }

      res.json({
        ok: true,
        recipients: recipients.length,
        voiceAttached: Boolean(voice),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Automatic email failed';
      console.warn('SOS email failed:', message);
      res.status(502).json({ error: message });
    }
  });
  app.post('/api/incident-summary', async (req, res) => {
    const body = req.body as SummaryRequestBody | undefined;
    if (!body?.incident || !body?.profile) {
      res.status(400).json({ error: 'Missing incident or profile payload.' });
      return;
    }

    const effectiveKey = body.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
    if (!effectiveKey) {
      res.status(503).json({
        error: 'Gemini API key unavailable on server.',
        fallbackRequired: true,
      });
      return;
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: effectiveKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const { incident, profile } = body;
      const prompt = [
        'Write a calm, clear, plain-English safety alert summary for family members and local responders.',
        'Avoid technical jargon, raw sensor codes, or robotic abbreviations.',
        `Person Protected: ${profile.displayName} (${profile.subtitle})`,
        `Emergency Contact: ${profile.emergencyContact}`,
        `Helpful Personal / Access Note: ${profile.helpfulNote}`,
        `Situation Detected: ${incident.scenarioTitle}`,
        `Observed Signs: ${incident.plainRiskReason} (Impact ${incident.telemetry.impactG}G, Heart Rate ${incident.telemetry.heartRateBpm} BPM, Stillness ${incident.telemetry.inactivitySeconds}s)`,
        `Where They Are: ${incident.telemetry.locationLabel} â€” ${incident.telemetry.areaNote}`,
        `Alert Mode: ${incident.silentMode ? 'Silent Mode (discreet, no sound or flash)' : 'Standard Alert'}`,
        `Delivery Status: ${incident.deliveryStatus} via ${incident.hopPath.join(' -> ')}`,
      ].join('\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are a calm, reassuring emergency communication helper for SEDS (Silent Emergency Detection System). Write in everyday plain English so worried family members and first responders immediately understand who needs help, what happened, where they are, and what to do next.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description:
                  'Short, calm plain-English title.',
              },
              urgencyLabel: {
                type: Type.STRING,
                description:
                  'One of: Urgent Care Needed, Quick Check Needed, Discreet Safety Alert.',
              },
              whatHappened: {
                type: Type.STRING,
                description:
                  '1-2 clear, reassuring sentences in everyday language explaining what seems to have happened without technical jargon.',
              },
              whereTheyAre: {
                type: Type.STRING,
                description:
                  '1 concise sentence naming the location and helpful access or area details.',
              },
              whatToDoNext: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 simple, practical next steps for family and responders.',
              },
            },
            required: [
              'headline',
              'urgencyLabel',
              'whatHappened',
              'whereTheyAre',
              'whatToDoNext',
            ],
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Empty response from Gemini model.');
      }
      const parsed = JSON.parse(rawText);

      res.json({
        summary: {
          headline: String(parsed.headline || `${profile.displayName} may need help`),
          urgencyLabel: String(parsed.urgencyLabel || 'Urgent Care Needed'),
          whatHappened: String(parsed.whatHappened || incident.plainRiskReason),
          whereTheyAre: String(
            parsed.whereTheyAre ||
              `${incident.telemetry.locationLabel} (${incident.telemetry.areaNote})`,
          ),
          whatToDoNext: Array.isArray(parsed.whatToDoNext)
            ? parsed.whatToDoNext.map(String).slice(0, 3)
            : [],
          source: 'gemini',
          generatedAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Gemini summary generation failed';
      res.status(502).json({
        error: message,
        fallbackRequired: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    // ------------------------- Live guardian view -------------------------
  // A shareable read-only page. Sessions live in memory for the demo.
  interface GuardianLocation {
    lat: number;
    lng: number;
    accuracyM?: number;
    label?: string;
  }

  interface GuardianSession {
    token: string;
    createdAt: string;
    updatedAt: string;
    profileName: string;
    status: 'watching' | 'alert';
    location: GuardianLocation | null;
    alertTitle?: string;
  }

  const GUARDIAN_FILE = path.resolve(__dirname, '.seds-guardian.json');
  const guardianSessions = new Map<string, GuardianSession>();

  const persistGuardianSessions = () => {
    try {
      const now = Date.now();
      const entries = [...guardianSessions.values()].filter(
        (s) => now - Date.parse(s.updatedAt) < 6 * 60 * 60 * 1000,
      );
      fs.writeFileSync(GUARDIAN_FILE, JSON.stringify(entries), 'utf-8');
    } catch {
      // demo-only persistence
    }
  };

  try {
    if (fs.existsSync(GUARDIAN_FILE)) {
      const raw = JSON.parse(fs.readFileSync(GUARDIAN_FILE, 'utf-8')) as GuardianSession[];
      const now = Date.now();
      for (const s of raw || []) {
        if (s?.token && now - Date.parse(s.updatedAt) < 6 * 60 * 60 * 1000) {
          guardianSessions.set(s.token, s);
        }
      }
    }
  } catch {
    // ignore
  }

  const readGuardianLocation = (
    value: unknown,
  ): GuardianLocation | null => {
    const raw = value as Partial<GuardianLocation> | undefined;
    const lat = Number(raw?.lat);
    const lng = Number(raw?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const accuracyM = Number(raw?.accuracyM);
    return {
      lat,
      lng,
      accuracyM: Number.isFinite(accuracyM) ? accuracyM : undefined,
      label: typeof raw?.label === 'string' ? raw.label : undefined,
    };
  };

  const guardianPayload = (session: GuardianSession) => ({
    ...session,
    ageSeconds: Math.max(
      0,
      Math.round((Date.now() - Date.parse(session.updatedAt)) / 1000),
    ),
  });

  app.post('/api/guardian/start', (req, res) => {
    const body = req.body as
      | { profileName?: string; location?: unknown }
      | undefined;
    const token = randomBytes(8).toString('hex');
    const now = new Date().toISOString();
    guardianSessions.set(token, {
      token,
      createdAt: now,
      updatedAt: now,
      profileName: String(body?.profileName ?? 'Protected person'),
      status: 'watching',
      location: readGuardianLocation(body?.location),
    });
    persistGuardianSessions();
    res.json({ token, path: `/guardian/${token}` });
  });

  app.post('/api/guardian/:token/update', (req, res) => {
    const session = guardianSessions.get(req.params.token);
    if (!session) {
      res.status(404).json({ error: 'Guardian link expired.' });
      return;
    }
    const body = req.body as
      | { location?: unknown; status?: string; alertTitle?: string }
      | undefined;
    const location = readGuardianLocation(body?.location);
    if (location) session.location = location;
    if (body?.status === 'alert') session.status = 'alert';
    if (typeof body?.alertTitle === 'string') {
      session.alertTitle = body.alertTitle;
    }
    session.updatedAt = new Date().toISOString();
    persistGuardianSessions();
    res.json({ ok: true });
  });

  app.get('/api/guardian/:token', (req, res) => {
    const session = guardianSessions.get(req.params.token);
    if (!session) {
      res.status(404).json({ error: 'Guardian link expired.' });
      return;
    }
    res.json(guardianPayload(session));
  });

  app.get('/guardian/:token', (req, res) => {
    res.type('html').send(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>SEDS - Live Guardian View</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    background: radial-gradient(circle at 15% 0%, #14584f 0%, #0a2a28 45%, #050f0e 100%); color: #f8fafc;
    display: flex; justify-content: center; padding: 24px 16px; }
  .wrap { width: 100%; max-width: 560px; }
  .card { background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.18);
    border-radius: 20px; padding: 20px; backdrop-filter: blur(18px); box-shadow: 0 28px 60px -30px rgba(0,0,0,0.9); }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .dot { width: 10px; height: 10px; border-radius: 999px; background: #34d399; box-shadow: 0 0 12px #34d399; }
  .dot.alert { background: #f87171; box-shadow: 0 0 14px #f87171; }
  .brand { font-size: 11px; letter-spacing: 0.28em; text-transform: uppercase; color: rgba(248,250,252,0.55); }
  h1 { font-size: 22px; margin: 6px 0 2px; }
  .muted { color: rgba(248,250,252,0.6); font-size: 13px; }
  .status { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; }
  .coords { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 16px; margin-top: 14px; }
  .map { margin-top: 14px; border-radius: 14px; overflow: hidden; border: 1px solid rgba(255,255,255,0.16); }
  iframe { width: 100%; height: 260px; border: 0; display: block; filter: saturate(0.85); }
  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; }
  .stat { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 12px; padding: 10px 12px; }
  .stat .k { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(248,250,252,0.5); }
  .stat .v { font-size: 14px; margin-top: 3px; font-weight: 600; }
  a.btn { display: inline-flex; align-items: center; justify-content: center; width: 100%; margin-top: 14px;
    padding: 12px; border-radius: 12px; background: #0f766e; color: #fff; font-weight: 600; font-size: 14px; text-decoration: none; }
  .alertBox { display: none; margin-top: 14px; padding: 12px 14px; border-radius: 12px;
    background: rgba(248,113,113,0.14); border: 1px solid rgba(248,113,113,0.45); font-size: 13px; }
  footer { margin-top: 14px; font-size: 11px; color: rgba(248,250,252,0.4); text-align: center; line-height: 1.5; }
</style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="row">
        <div>
          <div class="brand">SEDS · Live Guardian</div>
          <h1 id="name">Loading…</h1>
          <div class="muted" id="sub">Connecting to the protected phone…</div>
        </div>
        <div class="row" style="gap:8px">
          <span class="dot" id="dot"></span>
          <span class="status" id="status">Watching</span>
        </div>
      </div>
      <div class="alertBox" id="alertBox"></div>
      <div class="coords" id="coords">Waiting for GPS…</div>
      <div class="map">
        <iframe id="map" title="Live location map" loading="lazy"></iframe>
      </div>
      <div class="stats">
        <div class="stat"><div class="k">Accuracy</div><div class="v" id="accuracy">—</div></div>
        <div class="stat"><div class="k">Last update</div><div class="v" id="updated">—</div></div>
      </div>
      <a class="btn" id="mapsLink" href="#" target="_blank" rel="noopener noreferrer">Open in Google Maps</a>
      <footer>Read-only live view shared by the protected person.<br />112 is a demo escalation contact; this page cannot dispatch services.</footer>
    </div>
  </div>
<script>
  const token = ${JSON.stringify(req.params.token)};
  let lastMapKey = '';
  async function refresh() {
    try {
      const res = await fetch('/api/guardian/' + token, { cache: 'no-store' });
      if (!res.ok) throw new Error('expired');
      const data = await res.json();
      document.getElementById('name').textContent = data.profileName || 'Protected person';
      const isAlert = data.status === 'alert';
      document.getElementById('dot').className = 'dot' + (isAlert ? ' alert' : '');
      document.getElementById('status').textContent = isAlert ? 'Emergency' : 'Watching';
      document.getElementById('sub').textContent = isAlert
        ? 'An SOS was triggered. Location keeps updating.'
        : 'Live location is being shared with you.';
      const box = document.getElementById('alertBox');
      if (data.alertTitle) {
        box.style.display = 'block';
        box.textContent = 'SOS: ' + data.alertTitle;
      } else {
        box.style.display = 'none';
      }
      const loc = data.location;
      if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) {
        document.getElementById('coords').textContent = loc.lat.toFixed(5) + ', ' + loc.lng.toFixed(5) + (loc.label ? ' · ' + loc.label : '');
        document.getElementById('accuracy').textContent = Number.isFinite(loc.accuracyM) ? ('~' + Math.round(loc.accuracyM) + ' m') : '—';
        document.getElementById('mapsLink').href = 'https://maps.google.com/?q=' + loc.lat + ',' + loc.lng;
        const key = loc.lat.toFixed(3) + ',' + loc.lng.toFixed(3);
        if (key !== lastMapKey) {
          lastMapKey = key;
          const d = 0.008;
          const bbox = [loc.lng - d, loc.lat - d, loc.lng + d, loc.lat + d].join('%2C');
          document.getElementById('map').src =
            'https://www.openstreetmap.org/export/embed.html?bbox=' + bbox +
            '&layer=mapnik&marker=' + loc.lat + '%2C' + loc.lng;
        }
      }
      document.getElementById('updated').textContent = (data.ageSeconds ?? 0) + 's ago';
    } catch (err) {
      document.getElementById('status').textContent = 'Link expired';
      document.getElementById('sub').textContent = 'Ask the protected person for a new guardian link.';
      document.getElementById('dot').className = 'dot alert';
    }
  }
  refresh();
  setInterval(refresh, 3000);
</script>
</body>
</html>`);
  });

  // ------------------------- Responder dashboard -------------------------
  app.get('/api/alerts', (_req, res) => {
    res.json({ alerts: (serverState.alerts || []).slice(0, 50) });
  });

  app.get('/dashboard', (_req, res) => {
    const html = '<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>' +
      '<title>SEDS - Responder Dashboard</title>' +
      '<style>body{margin:0;font-family:ui-sans-serif,system-ui;background:#081716;color:#f8fafc;padding:20px}.wrap{max-width:1100px;margin:0 auto}' +
      'h1{margin:0 0 4px;font-size:24px}.muted{color:#94a3b8;font-size:13px}.grid{display:grid;gap:12px;margin-top:16px}' +
      '.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:14px;padding:14px}' +
      '.row{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start}' +
      '.pill{display:inline-block;padding:3px 8px;border-radius:999px;font-size:10px;font-weight:700;background:#134e4a;color:#99f6e4}' +
      '.pill.red{background:#7f1d1d;color:#fecaca}.pill.amber{background:#78350f;color:#fde68a}a{color:#5eead4}' +
      '.meta{font-size:12px;color:#cbd5e1;margin-top:8px;line-height:1.6}code{font-size:11px;color:#99f6e4;word-break:break-all}</style></head>' +
      '<body><div class="wrap"><div class="row"><div><div style="font-size:11px;letter-spacing:.25em;color:#5eead4;text-transform:uppercase">SEDS</div>' +
      '<h1>Responder Dashboard</h1><div class="muted">Live local alert feed. Refreshes every 4 seconds. No dummy data.</div></div>' +
      '<div class="muted" id="count"></div></div><div class="grid" id="grid"></div></div>' +
      '<script>async function load(){const r=await fetch("/api/alerts",{cache:"no-store"});const data=await r.json();const alerts=data.alerts||[];' +
      'document.getElementById("count").textContent=alerts.length+" alert(s)";' +
      'document.getElementById("grid").innerHTML=alerts.map(a=>{const loc=a.liveLocation&&Number.isFinite(a.liveLocation.lat)?a.liveLocation.lat.toFixed(5)+", "+a.liveLocation.lng.toFixed(5):"No GPS";' +
      'const map=a.liveLocation&&Number.isFinite(a.liveLocation.lat)?"https://maps.google.com/?q="+a.liveLocation.lat+","+a.liveLocation.lng:"";' +
      'const pill=a.covert?"<span class=\"pill red\">COVERT DURESS</span>":(a.deliveryStatus==="DELIVERED"?"<span class=\"pill\">DELIVERED</span>":"<span class=\"pill amber\">"+(a.deliveryStatus||"SAVED")+"</span>");' +
      'return "<div class=\"card\"><div class=\"row\"><div><div style=\"font-weight:700\">"+(a.scenarioTitle||"SOS")+" "+pill+"</div><div class=\"muted\">"+(a.profileName||"")+" · "+new Date(a.createdAt).toLocaleString()+"</div></div>"+(map?"<a href=\""+map+"\" target=\"_blank\" rel=\"noopener\">Open map</a>":"")+"</div><div class=\"meta\"><div><strong>Location:</strong> "+loc+"</div><div><strong>What happened:</strong> "+(a.plainRiskReason||"")+"</div><div><strong>Evidence chain:</strong> <code>"+(a.chainHash||"n/a")+"</code></div>"+(a.prevHash?"<div><strong>Prev hash:</strong> <code>"+a.prevHash+"</code></div>":"")+"<div><strong>Contacts:</strong> "+((a.contactsNotified||[]).map(c=>c.name).join(", ")||"none")+"</div></div></div>";' +
      '}).join("") || "<div class=\"muted\">No alerts yet.</div>";} load(); setInterval(load,4000);</script></body></html>';
    res.type('html').send(html);
  });

  const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  const broadcast = (message: unknown, exclude?: WebSocket) => {
    const encoded = JSON.stringify(message);
    wss.clients.forEach((client) => {
      if (client !== exclude && client.readyState === WebSocket.OPEN) {
        client.send(encoded);
      }
    });
  };

  const broadcastPeerCount = () => {
    let activeCount = 0;
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) activeCount += 1;
    });
    broadcast({ type: 'peers:count', payload: { connectedDevices: activeCount } });
  };

  const upsertAlertInStore = (incoming: ServerAlertRecord) => {
    const existingIdx = serverState.alerts.findIndex((a) => a.id === incoming.id);
    if (existingIdx >= 0) {
      const prev = serverState.alerts[existingIdx];
      serverState.alerts[existingIdx] = {
        ...prev,
        ...incoming,
        audioClip: incoming.audioClip ?? prev.audioClip,
        summary: incoming.summary ?? prev.summary,
      };
    } else {
      serverState.alerts.unshift(incoming);
      serverState.alerts = serverState.alerts.slice(0, 40);
    }
  };

  wss.on('connection', (socket) => {
    let connectedDevices = 0;
    wss.clients.forEach((c) => {
      if (c.readyState === WebSocket.OPEN) connectedDevices += 1;
    });

    socket.send(
      JSON.stringify({
        type: 'state:init',
        payload: {
          profiles: serverState.profiles,
          contactsByProfile: serverState.contactsByProfile,
          alerts: serverState.alerts,
          connectedDevices,
        },
      }),
    );

    broadcastPeerCount();

    socket.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          payload?: unknown;
        };
        if (!msg?.type) return;

        switch (msg.type) {
          case 'profile:upsert': {
            const profile = msg.payload as ServerPersonProfile | undefined;
            if (!profile?.id) return;
            const idx = serverState.profiles.findIndex((p) => p.id === profile.id);
            if (idx >= 0) {
              serverState.profiles[idx] = profile;
            } else {
              serverState.profiles.push(profile);
            }
            if (!serverState.contactsByProfile[profile.id]) {
              serverState.contactsByProfile[profile.id] = profile.defaultContacts ?? [];
            }
            persistServerState(serverState);
            broadcast({ type: 'profile:upsert', payload: profile }, socket);
            break;
          }

          case 'profile:delete': {
            const payload = msg.payload as { profileId?: string } | undefined;
            if (!payload?.profileId) return;
            serverState.profiles = serverState.profiles.filter(
              (p) => p.id !== payload.profileId,
            );
            delete serverState.contactsByProfile[payload.profileId];
            persistServerState(serverState);
            broadcast(
              { type: 'profile:delete', payload: { profileId: payload.profileId } },
              socket,
            );
            break;
          }

          case 'contacts:update': {
            const payload = msg.payload as
              | {
                  profileId?: string;
                  contacts?: Array<{
                    id: string;
                    name: string;
                    phone: string;
                    relation: string;
                  }>;
                }
              | undefined;
            if (!payload?.profileId || !Array.isArray(payload.contacts)) return;
            serverState.contactsByProfile[payload.profileId] = payload.contacts;
            persistServerState(serverState);
            broadcast(
              {
                type: 'contacts:update',
                payload: {
                  profileId: payload.profileId,
                  contacts: payload.contacts,
                },
              },
              socket,
            );
            break;
          }

          case 'alert:upsert': {
            const alert = msg.payload as ServerAlertRecord | undefined;
            if (!alert?.id) return;
            upsertAlertInStore(alert);
            persistServerState(serverState);
            broadcast({ type: 'alert:upsert', payload: alert }, socket);
            break;
          }

          case 'alert:sync_batch': {
            const batch = msg.payload as ServerAlertRecord[] | undefined;
            if (!Array.isArray(batch)) return;
            for (const alert of batch) {
              if (!alert?.id) continue;
              upsertAlertInStore(alert);
              broadcast({ type: 'alert:upsert', payload: alert }, socket);
            }
            persistServerState(serverState);
            break;
          }

          case 'alerts:reset': {
            serverState.alerts = [];
            persistServerState(serverState);
            broadcast({ type: 'alerts:reset' }, socket);
            break;
          }

          default:
            break;
        }
      } catch {
        // Ignore malformed messages
      }
    });

    socket.on('close', () => {
      broadcastPeerCount();
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`SEDS Console server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();



