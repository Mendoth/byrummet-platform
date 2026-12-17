import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/server.js';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'byrummet-api-test-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const { app, db } = createApp({
    dbPath,
    port: 0,
    gerckeOsApiKey: 'test-gerckeos-key',
    erikDeviceToken: 'test-erik-token',
  });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind test server');
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    baseUrl,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

test('health endpoint returns ok', async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { ok: boolean; service: string };
    assert.equal(body.ok, true);
    assert.equal(body.service, 'byrummet-api');
  } finally {
    await srv.cleanup();
  }
});

test('cockpit config, assist, consent, escalation and gerckeos summary flow', async () => {
  const srv = await startTestServer();
  try {
    // Unauthorized without token
    const unauth = await fetch(`${srv.baseUrl}/v1/cockpit/config`);
    assert.equal(unauth.status, 401);

    // Fetch Erik config
    const cfgRes = await fetch(`${srv.baseUrl}/v1/cockpit/config`, {
      headers: { Authorization: 'Bearer test-erik-token' },
    });
    assert.equal(cfgRes.status, 200);
    const cfg = (await cfgRes.json()) as {
      customer: { name: string; activeConsent: boolean };
      skin: { theme: string; fontScale: string };
      actions: unknown[];
    };
    assert.equal(cfg.customer.name, 'Erik Thomsen');
    assert.equal(cfg.customer.activeConsent, false);
    assert.equal(cfg.skin.theme, 'high-contrast-warm');
    assert.ok(cfg.actions.length >= 5);

    // Assist intent routing for sætliste
    const assistRes = await fetch(`${srv.baseUrl}/v1/cockpit/assist`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-erik-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'Jeg skal lave sætliste til sanggruppen' }),
    });
    assert.equal(assistRes.status, 200);
    const assist = (await assistRes.json()) as { intent: string; card: { buttons: unknown[] } };
    assert.equal(assist.intent, 'saetliste');
    assert.ok(assist.card.buttons.length >= 1);

    // Escalation sets consent=true and shows up in GerckeOS summary
    const escRes = await fetch(`${srv.baseUrl}/v1/cockpit/escalate`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-erik-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ message: 'Kan ikke finde mine noder' }),
    });
    assert.equal(escRes.status, 201);

    // GerckeOS summary requires key
    const sumUnauth = await fetch(`${srv.baseUrl}/v1/gerckeos/summary`);
    assert.equal(sumUnauth.status, 401);

    const sumRes = await fetch(`${srv.baseUrl}/v1/gerckeos/summary`, {
      headers: { 'X-Byrummet-Key': 'test-gerckeos-key' },
    });
    assert.equal(sumRes.status, 200);
    const sum = (await sumRes.json()) as {
      customers: Array<{ name: string; activeConsent: boolean; openEscalations: Array<{ id: number }> }>;
    };
    assert.equal(sum.customers.length, 1);
    assert.equal(sum.customers[0].name, 'Erik Thomsen');
    assert.equal(sum.customers[0].activeConsent, true);
    assert.equal(sum.customers[0].openEscalations.length, 1);

    // Resolve escalation
    const escId = sum.customers[0].openEscalations[0].id;
    const resRes = await fetch(`${srv.baseUrl}/v1/gerckeos/escalations/${escId}/resolve`, {
      method: 'POST',
      headers: { 'X-Byrummet-Key': 'test-gerckeos-key' },
    });
    assert.equal(resRes.status, 200);
  } finally {
    await srv.cleanup();
  }
});
