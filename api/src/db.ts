import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface CockpitSkin {
  theme: 'high-contrast-warm' | 'standard-light';
  fontScale: 'large' | 'xlarge' | 'normal';
  buttonSize: 'large' | 'normal';
  confirmBeforeFileAction: boolean;
  accentColor: string;
}

export interface CockpitActionCard {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  actionType: 'open_folder' | 'open_url' | 'open_app' | 'open_template';
  target: string;
  requiresConfirm: boolean;
}

export interface CustomerRecord {
  id: string;
  slug: string;
  name: string;
  plan: string;
  deviceTokenHash: string;
  meshDeviceId: string | null;
  meshUrl: string;
  avatarName: string;
  avatarGreeting: string;
  avatarImageUrl: string;
  skin: CockpitSkin;
  actions: CockpitActionCard[];
  activeConsent: boolean;
  consentUpdatedAt: string | null;
  createdAt: string;
}

export interface EscalationRecord {
  id: number;
  customerId: string;
  summary: string;
  userMessage: string;
  status: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
  resolvedAt: string | null;
}

export interface MemoryEntry {
  id: number;
  customerId: string;
  role: 'user' | 'assistant';
  content: string;
  intent: string | null;
  createdAt: string;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export class ByrummetDb {
  readonly db: DatabaseSync;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    if (dir && dir !== '.') {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS customers (
        id TEXT PRIMARY KEY,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        plan TEXT NOT NULL DEFAULT 'tryghed',
        device_token_hash TEXT NOT NULL,
        mesh_device_id TEXT,
        mesh_url TEXT NOT NULL,
        avatar_name TEXT NOT NULL,
        avatar_greeting TEXT NOT NULL,
        avatar_image_url TEXT NOT NULL DEFAULT '',
        skin_json TEXT NOT NULL,
        actions_json TEXT NOT NULL,
        active_consent INTEGER NOT NULL DEFAULT 0,
        consent_updated_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customer_memories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
        content TEXT NOT NULL,
        intent TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_memories_customer ON customer_memories(customer_id, id DESC);

      CREATE TABLE IF NOT EXISTS escalations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
        summary TEXT NOT NULL,
        user_message TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_escalations_status ON escalations(status, created_at DESC);
    `);
  }

  seedDefaultCustomer(erikToken: string): void {
    const existing = this.db
      .prepare('SELECT id FROM customers WHERE slug = ?')
      .get('erik-thomsen') as { id: string } | undefined;

    if (existing) return;

    const skin: CockpitSkin = {
      theme: 'high-contrast-warm',
      fontScale: 'xlarge',
      buttonSize: 'large',
      confirmBeforeFileAction: true,
      accentColor: '#0F766E',
    };

    const actions: CockpitActionCard[] = [
      {
        id: 'saetlister',
        title: 'Sætlister & Sanggruppe',
        subtitle: 'Åbn dine sætlister og sangtekster',
        icon: 'music',
        actionType: 'open_folder',
        target: 'C:\\Mine Ting\\Sanggruppe',
        requiresConfirm: false,
      },
      {
        id: 'noder',
        title: 'Noder & Musik',
        subtitle: 'Find nodepapir og klaver-filer',
        icon: 'file-music',
        actionType: 'open_folder',
        target: 'C:\\Mine Ting\\Musik & Noder',
        requiresConfirm: false,
      },
      {
        id: 'tv-pauseskaerm',
        title: 'TV-Pauseskærm (Google Fotos)',
        subtitle: 'Tilføj billeder direkte til dit TV-album',
        icon: 'image',
        actionType: 'open_url',
        target: 'https://photos.google.com',
        requiresConfirm: false,
      },
      {
        id: 'skriv-tekst',
        title: 'Skriv tekst (Word)',
        subtitle: 'Åbner Word med gem i C:\\Mine Ting',
        icon: 'file-text',
        actionType: 'open_app',
        target: 'winword.exe',
        requiresConfirm: true,
      },
      {
        id: 'excel-ark',
        title: 'Regneark (Excel)',
        subtitle: 'Åbner Excel med gem i C:\\Mine Ting',
        icon: 'table',
        actionType: 'open_app',
        target: 'excel.exe',
        requiresConfirm: true,
      },
      {
        id: 'internet',
        title: 'Gå på internettet',
        subtitle: 'Åbn Google i din browser',
        icon: 'globe',
        actionType: 'open_url',
        target: 'https://www.google.dk',
        requiresConfirm: false,
      },
    ];

    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO customers (
          id, slug, name, plan, device_token_hash, mesh_device_id, mesh_url,
          avatar_name, avatar_greeting, avatar_image_url, skin_json, actions_json,
          active_consent, consent_updated_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`
      )
      .run(
        'cust_erik_thomsen',
        'erik-thomsen',
        'Erik Thomsen',
        'tryghed',
        hashToken(erikToken),
        null,
        'https://support.byrummet.dk',
        'Maja',
        'Hej Erik! Hvad vil du gerne i gang med i dag?',
        '',
        JSON.stringify(skin),
        JSON.stringify(actions),
        now
      );
  }

  getCustomerByToken(token: string): CustomerRecord | null {
    const row = this.db
      .prepare('SELECT * FROM customers WHERE device_token_hash = ?')
      .get(hashToken(token)) as Record<string, unknown> | undefined;
    return row ? this.mapCustomer(row) : null;
  }

  setConsent(customerId: string, active: boolean): CustomerRecord | null {
    const now = new Date().toISOString();
    this.db
      .prepare('UPDATE customers SET active_consent = ?, consent_updated_at = ? WHERE id = ?')
      .run(active ? 1 : 0, now, customerId);
    const row = this.db
      .prepare('SELECT * FROM customers WHERE id = ?')
      .get(customerId) as Record<string, unknown> | undefined;
    return row ? this.mapCustomer(row) : null;
  }

  addMemory(customerId: string, role: 'user' | 'assistant', content: string, intent: string | null): void {
    this.db
      .prepare('INSERT INTO customer_memories (customer_id, role, content, intent, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(customerId, role, content, intent, new Date().toISOString());
  }

  getRecentMemories(customerId: string, limit = 10): MemoryEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM customer_memories WHERE customer_id = ? ORDER BY id DESC LIMIT ?')
      .all(customerId, limit) as Record<string, unknown>[];
    return rows.reverse().map((r) => ({
      id: Number(r.id),
      customerId: String(r.customer_id),
      role: r.role as 'user' | 'assistant',
      content: String(r.content),
      intent: r.intent ? String(r.intent) : null,
      createdAt: String(r.created_at),
    }));
  }

  createEscalation(customerId: string, summary: string, userMessage: string): EscalationRecord {
    const now = new Date().toISOString();
    const res = this.db
      .prepare('INSERT INTO escalations (customer_id, summary, user_message, status, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(customerId, summary, userMessage, 'open', now);
    return {
      id: Number(res.lastInsertRowid),
      customerId,
      summary,
      userMessage,
      status: 'open',
      createdAt: now,
      resolvedAt: null,
    };
  }

  resolveEscalation(escalationId: number): boolean {
    const res = this.db
      .prepare("UPDATE escalations SET status = 'resolved', resolved_at = ? WHERE id = ?")
      .run(new Date().toISOString(), escalationId);
    return res.changes > 0;
  }

  getGerckeOsSummary(): {
    customers: Array<{
      id: string;
      slug: string;
      name: string;
      plan: string;
      activeConsent: boolean;
      consentUpdatedAt: string | null;
      meshUrl: string;
      meshDeviceId: string | null;
      openEscalations: EscalationRecord[];
    }>;
  } {
    const customerRows = this.db.prepare('SELECT * FROM customers ORDER BY name ASC').all() as Record<string, unknown>[];
    const openEscRows = this.db
      .prepare("SELECT * FROM escalations WHERE status != 'resolved' ORDER BY created_at DESC")
      .all() as Record<string, unknown>[];

    const escByCustomer = new Map<string, EscalationRecord[]>();
    for (const r of openEscRows) {
      const cid = String(r.customer_id);
      const list = escByCustomer.get(cid) ?? [];
      list.push({
        id: Number(r.id),
        customerId: cid,
        summary: String(r.summary),
        userMessage: String(r.user_message),
        status: r.status as 'open' | 'in_progress' | 'resolved',
        createdAt: String(r.created_at),
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
      });
      escByCustomer.set(cid, list);
    }

    return {
      customers: customerRows.map((row) => {
        const c = this.mapCustomer(row);
        return {
          id: c.id,
          slug: c.slug,
          name: c.name,
          plan: c.plan,
          activeConsent: c.activeConsent,
          consentUpdatedAt: c.consentUpdatedAt,
          meshUrl: c.meshUrl,
          meshDeviceId: c.meshDeviceId,
          openEscalations: escByCustomer.get(c.id) ?? [],
        };
      }),
    };
  }

  private mapCustomer(row: Record<string, unknown>): CustomerRecord {
    return {
      id: String(row.id),
      slug: String(row.slug),
      name: String(row.name),
      plan: String(row.plan),
      deviceTokenHash: String(row.device_token_hash),
      meshDeviceId: row.mesh_device_id ? String(row.mesh_device_id) : null,
      meshUrl: String(row.mesh_url),
      avatarName: String(row.avatar_name),
      avatarGreeting: String(row.avatar_greeting),
      avatarImageUrl: String(row.avatar_image_url ?? ''),
      skin: JSON.parse(String(row.skin_json)) as CockpitSkin,
      actions: JSON.parse(String(row.actions_json)) as CockpitActionCard[],
      activeConsent: Number(row.active_consent) === 1,
      consentUpdatedAt: row.consent_updated_at ? String(row.consent_updated_at) : null,
      createdAt: String(row.created_at),
    };
  }
}
