import express, { type Request, type Response, type NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'node:crypto';
import { ByrummetDb, type CustomerRecord } from './db.js';
import { routeDeterministicAssist } from './assist.js';

export interface AppConfig {
  dbPath: string;
  port: number;
  gerckeOsApiKey: string;
  erikDeviceToken: string;
}

interface AuthedRequest extends Request {
  customer?: CustomerRecord;
}

function timingSafeMatch(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function extractBearer(req: Request): string {
  const auth = req.header('authorization') ?? '';
  if (auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return '';
}

export function createApp(config: AppConfig) {
  const db = new ByrummetDb(config.dbPath);
  db.seedDefaultCustomer(config.erikDeviceToken);

  const app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '256kb' }));

  function requireCustomer(req: AuthedRequest, res: Response, next: NextFunction): void {
    const token = extractBearer(req);
    if (!token) {
      res.status(401).json({ error: 'Missing customer token' });
      return;
    }
    const customer = db.getCustomerByToken(token);
    if (!customer) {
      res.status(401).json({ error: 'Invalid customer token' });
      return;
    }
    req.customer = customer;
    next();
  }

  function requireGerckeOs(req: Request, res: Response, next: NextFunction): void {
    const key = req.header('x-byrummet-key') ?? extractBearer(req);
    if (!timingSafeMatch(key, config.gerckeOsApiKey)) {
      res.status(401).json({ error: 'Unauthorized GerckeOS key' });
      return;
    }
    next();
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'byrummet-api', version: '1.0.0' });
  });

  app.get('/v1/cockpit/config', requireCustomer, (req: AuthedRequest, res) => {
    const c = req.customer!;
    res.json({
      customer: {
        id: c.id,
        slug: c.slug,
        name: c.name,
        plan: c.plan,
        activeConsent: c.activeConsent,
        consentUpdatedAt: c.consentUpdatedAt,
      },
      avatar: {
        name: c.avatarName,
        greeting: c.avatarGreeting,
        imageUrl: c.avatarImageUrl,
      },
      skin: c.skin,
      actions: c.actions,
    });
  });

  app.post('/v1/cockpit/assist', requireCustomer, (req: AuthedRequest, res) => {
    const c = req.customer!;
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    if (!prompt) {
      res.status(400).json({ error: 'prompt is required' });
      return;
    }

    const memories = db.getRecentMemories(c.id, 10);
    const { intent, card } = routeDeterministicAssist(c, prompt, memories);

    db.addMemory(c.id, 'user', prompt, intent);
    db.addMemory(c.id, 'assistant', `${card.title}: ${card.message}`, intent);

    res.json({ intent, card });
  });

  app.post('/v1/cockpit/consent', requireCustomer, (req: AuthedRequest, res) => {
    const c = req.customer!;
    const active = Boolean(req.body?.active);
    const updated = db.setConsent(c.id, active);
    res.json({
      activeConsent: updated?.activeConsent ?? active,
      consentUpdatedAt: updated?.consentUpdatedAt ?? new Date().toISOString(),
    });
  });

  app.post('/v1/cockpit/escalate', requireCustomer, (req: AuthedRequest, res) => {
    const c = req.customer!;
    const userMessage = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const recent = db.getRecentMemories(c.id, 4);
    const contextSnippet = recent.map((m) => `${m.role}: ${m.content}`).join(' | ');
    const summary = userMessage
      ? `${c.name} bad om hjælp: "${userMessage}"`
      : `${c.name} trykkede på 'Få hjælp af Rasmus' i Cockpittet.`;

    const esc = db.createEscalation(
      c.id,
      contextSnippet ? `${summary} (Seneste: ${contextSnippet.slice(0, 180)})` : summary,
      userMessage
    );

    // Når kunden trykker 'Få hjælp af Rasmus', aktiveres session-samtykke automatisk
    db.setConsent(c.id, true);

    res.status(201).json({
      escalation: esc,
      activeConsent: true,
      message: 'Rasmus har fået besked og kan nu hjælpe dig.',
    });
  });

  // GerckeOS Virksomhedsfane (read-only summary + resolve)
  app.get('/v1/gerckeos/summary', requireGerckeOs, (_req, res) => {
    res.json(db.getGerckeOsSummary());
  });

  app.post('/v1/gerckeos/escalations/:id/resolve', requireGerckeOs, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid escalation id' });
      return;
    }
    const ok = db.resolveEscalation(id);
    if (!ok) {
      res.status(404).json({ error: 'Escalation not found' });
      return;
    }
    res.json({ ok: true, id, status: 'resolved' });
  });

  return { app, db };
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const port = Number(process.env.PORT ?? 3200);
  const dbPath = process.env.DB_PATH ?? '/data/byrummet.sqlite';
  const gerckeOsApiKey = process.env.GERCKEOS_API_KEY ?? 'dev-gerckeos-key-change-me';
  const erikDeviceToken = process.env.ERIK_DEVICE_TOKEN ?? 'dev-erik-token-change-me';

  const { app } = createApp({ dbPath, port, gerckeOsApiKey, erikDeviceToken });
  app.listen(port, '0.0.0.0', () => {
    console.log(`byrummet-api listening on :${port}`);
  });
}
