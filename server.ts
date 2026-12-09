import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasServerKey: Boolean(process.env.GEMINI_API_KEY) });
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
        `Where They Are: ${incident.telemetry.locationLabel} — ${incident.telemetry.areaNote}`,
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
                description: 'Short, calm plain-English title (e.g. "Grandpa slipped in the hallway — help requested").',
              },
              urgencyLabel: {
                type: Type.STRING,
                description: 'One of: Urgent Care Needed, Quick Check Needed, Discreet Safety Alert.',
              },
              whatHappened: {
                type: Type.STRING,
                description: '1-2 clear, reassuring sentences in everyday language explaining what seems to have happened without technical jargon.',
              },
              whereTheyAre: {
                type: Type.STRING,
                description: '1 concise sentence naming the location and helpful access or area details.',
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
      const message = error instanceof Error ? error.message : 'Gemini summary generation failed';
      res.status(502).json({
        error: message,
        fallbackRequired: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SEDS Console server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
