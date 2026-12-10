import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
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
  const extension = normalizedMimeType.includes('mp4')
    ? 'mp4'
    : normalizedMimeType.includes('ogg')
      ? 'ogg'
      : normalizedMimeType.includes('mpeg') || normalizedMimeType.includes('mp3')
        ? 'mp3'
        : 'webm';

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
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ error: 'Alert does not contain real GPS coordinates.' });
      return;
    }

    const mapUrl = `https://maps.google.com/?q=${lat},${lng}`;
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

    const subject = `SOS - ${profileName} - ${scenarioTitle}`;
    const text = [
      `SOS - ${profileName}`,
      scenarioTitle,
      `Time: ${createdAt}`,
      `What happened: ${whatHappened}`,
      `Location: ${locationLabel}${accuracyNote}`,
      `GPS: ${lat.toFixed(6)}, ${lng.toFixed(6)}`,
      `Google Maps: ${mapUrl}`,
      voiceNote,
      'Also escalated to: Emergency Services 112 (demo target - tap-to-call only).',
    ].join('\n');

    const html = `
      <h1>SOS - ${escapeHtml(profileName)}</h1>
      <p><strong>${escapeHtml(scenarioTitle)}</strong></p>
      <p><strong>Time:</strong> ${escapeHtml(createdAt)}</p>
      <p><strong>What happened:</strong> ${escapeHtml(whatHappened)}</p>
      <p><strong>Location:</strong> ${escapeHtml(locationLabel)}${escapeHtml(accuracyNote)}</p>
      <p><strong>GPS:</strong> ${lat.toFixed(6)}, ${lng.toFixed(6)}</p>
      <p><a href="${mapUrl}">Open live GPS map</a></p>
      <p>${escapeHtml(voiceNote)}</p>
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
            attachment: voice
              ? [{ name: voice.filename, content: voice.content }]
              : [],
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
          attachments: voice
            ? [
                {
                  filename: voice.filename,
                  content: Buffer.from(voice.content, 'base64'),
                  contentType: voice.content_type,
                },
              ]
            : [],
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
          attachments: voice ? [voice] : [],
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



