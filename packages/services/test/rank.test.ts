import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CAPABILITIES } from '@ppp/registry';
import {
  type ModelHubStatus,
  type ServiceContext,
  HANDLERS,
  createContext,
  dispatch,
  type Envelope,
  modelHubFromEnv,
  modelHubFromSettings,
} from '../src/index';

const KNOWLEDGE_DIR = join(import.meta.dirname, '..', '..', '..', 'data', 'knowledge-graph');
const meta = (key: string | null = null) => ({ interface: 'test', actorId: 'tester', idempotencyKey: key });
const OFF: ModelHubStatus = { enabled: false, reason: 'model_not_configured' };
const KEY = 'mmk_test_0000000000000000000000000000000000';

interface Seen {
  authorization: string | undefined;
  body: { model?: string; stream?: boolean; temperature?: number; messages: { role: string; content: string }[] };
}

type Reply = { status?: number; text?: string; delayMs?: number };

/** A stand-in for the ModelMistress chat route. It records each request and answers as `reply` says. */
async function startStubHub(reply: (seen: Seen, ids: string[]) => Reply) {
  const seen: Seen[] = [];
  const server: Server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as Seen['body'];
    const entry: Seen = { authorization: req.headers.authorization, body };
    seen.push(entry);
    const sent = JSON.parse(body.messages[1].content) as { candidates: { id: string }[] };
    const plan = reply(entry, sent.candidates.map((c) => c.id));
    if (plan.delayMs) await new Promise((resolve) => setTimeout(resolve, plan.delayMs));
    if (plan.status && plan.status !== 200) {
      res.writeHead(plan.status, { 'content-type': 'application/json' });
      res.end('{"error":"refused"}');
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content: plan.text ?? '' } }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    seen,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function hubFor(url: string, overrides: { apiKey?: string; timeoutMs?: number } = {}): ModelHubStatus {
  return modelHubFromSettings({ baseUrl: url, apiKey: overrides.apiKey ?? KEY, model: 'qwen-test', timeoutMs: overrides.timeoutMs ?? 5_000 });
}

function expectOk(envelope: Envelope): Record<string, unknown> {
  if (!envelope.ok) throw new Error(`expected ok, got ${envelope.error.code}: ${envelope.error.message}`);
  return envelope.data;
}

let root: string;
let base: ServiceContext;
let designId = '';
let suggested: Record<string, unknown>;
const POINT = { x: 2, y: 3, limit: 4 };

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'ppp-rank-'));
  base = await createContext({ dataDir: root, knowledgeDir: KNOWLEDGE_DIR, modelHub: OFF });
  const created = expectOk(
    await dispatch(base, 'design.create', { name: 'Ranking', template: 'starter_pollinator' }, meta('rank-design')),
  );
  designId = created.designId as string;
  suggested = expectOk(await dispatch(base, 'placement.suggest', { design_id: designId, ...POINT }, meta()));
  expect((suggested.candidates as unknown[]).length).toBeGreaterThanOrEqual(2);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

const rankWith = (ctx: ServiceContext) => dispatch(ctx, 'placement.rank', { design_id: designId, ...POINT }, meta());
const names = (candidates: unknown) => (candidates as { speciesUrn: string }[]).map((c) => c.speciesUrn);

describe('placement.rank wiring', () => {
  it('is registered once, as a model-backed read', () => {
    const def = CAPABILITIES.find((c) => c.id === 'placement.rank');
    expect(def?.sideEffect).toBe('read');
    expect(def?.determinism).toBe('model-backed');
    expect(HANDLERS['placement.rank']).toBeTypeOf('function');
  });
});

describe('placement.rank without a model (I2)', () => {
  it('returns the placement.suggest order exactly, and says why', async () => {
    const env = await rankWith(base);
    const data = expectOk(env);
    expect(names(data.candidates)).toEqual(names(suggested.candidates));
    expect(data.rejected).toEqual(suggested.rejected);
    expect(data.ranking).toEqual({ source: 'rules', modelId: null, reason: 'model_not_configured' });
    expect(env.ok && env.version.modelVersion).toBe('none');
  });

  it('reads its settings from the environment, and turns off on any missing one', () => {
    expect(modelHubFromEnv({})).toEqual({ enabled: false, reason: 'model_not_configured' });
    expect(modelHubFromEnv({ PPP_MODEL_URL: 'http://127.0.0.1:4010', PPP_MODEL_NAME: 'qwen' })).toEqual({
      enabled: false,
      reason: 'model_not_configured',
    });
    const on = modelHubFromEnv({ PPP_MODEL_URL: 'http://127.0.0.1:4010', PPP_MODEL_KEY: KEY, PPP_MODEL_NAME: 'qwen' });
    expect(on.enabled).toBe(true);
  });

  it('refuses a model address that is not on this machine, so the key is never sent elsewhere', () => {
    expect(modelHubFromSettings({ baseUrl: 'http://192.168.1.20:4010', apiKey: KEY, model: 'm' })).toEqual({
      enabled: false,
      reason: 'model_url_not_loopback',
    });
    expect(modelHubFromSettings({ baseUrl: 'https://example.com', apiKey: KEY, model: 'm' })).toEqual({
      enabled: false,
      reason: 'model_url_not_loopback',
    });
    expect(modelHubFromSettings({ baseUrl: 'not a url', apiKey: KEY, model: 'm' })).toEqual({
      enabled: false,
      reason: 'model_url_invalid',
    });
    expect(modelHubFromSettings({ baseUrl: 'ftp://127.0.0.1', apiKey: KEY, model: 'm' })).toEqual({
      enabled: false,
      reason: 'model_url_invalid',
    });
    expect(modelHubFromSettings({ baseUrl: 'http://127.0.0.1:4010', apiKey: KEY, model: 'm', timeoutMs: 5 })).toEqual({
      enabled: false,
      reason: 'model_timeout_invalid',
    });
  });
});

describe('placement.rank with a model (ADR-0014)', () => {
  it('uses the order the model proposes, keeps every candidate, and records the model in the envelope', async () => {
    const stub = await startStubHub((_seen, ids) => ({ text: JSON.stringify({ order: [...ids].reverse() }) }));
    try {
      const ctx = { ...base, modelHub: hubFor(stub.url) };
      const env = await rankWith(ctx);
      const data = expectOk(env);
      const rules = names(suggested.candidates);
      expect(names(data.candidates)).toEqual([...rules].reverse());
      expect((data.candidates as { companionScore: number }[]).map((c) => c.companionScore)).toEqual(
        (suggested.candidates as { companionScore: number }[]).map((c) => c.companionScore).reverse(),
      );
      expect(data.rejected).toEqual(suggested.rejected);
      expect(data.ranking).toEqual({ source: 'model', modelId: 'qwen-test', reason: null });
      expect(env.ok && env.version.modelVersion).toBe('modelmistress:qwen-test');
    } finally {
      await stub.close();
    }
  });

  it('sends the peer key, the model name and a deterministic, non-streamed request', async () => {
    const stub = await startStubHub((_seen, ids) => ({ text: JSON.stringify({ order: ids }) }));
    try {
      await rankWith({ ...base, modelHub: hubFor(stub.url) });
      expect(stub.seen).toHaveLength(1);
      const [request] = stub.seen;
      expect(request.authorization).toBe(`Bearer ${KEY}`);
      expect(request.body.model).toBe('qwen-test');
      expect(request.body.stream).toBe(false);
      expect(request.body.temperature).toBe(0);
      expect(request.body.messages.map((m) => m.role)).toEqual(['system', 'user']);
    } finally {
      await stub.close();
    }
  });

  it('never lets the key or the model name leak into the result data', async () => {
    const stub = await startStubHub((_seen, ids) => ({ text: JSON.stringify({ order: ids }) }));
    try {
      const env = await rankWith({ ...base, modelHub: hubFor(stub.url) });
      const serialised = JSON.stringify(env);
      expect(serialised).not.toContain(KEY);
      expect(JSON.stringify(expectOk(env))).not.toContain('modelmistress:');
    } finally {
      await stub.close();
    }
  });

  it('accepts an order inside a code fence', async () => {
    const stub = await startStubHub((_seen, ids) => ({ text: '```json\n' + JSON.stringify({ order: ids }) + '\n```' }));
    try {
      const data = expectOk(await rankWith({ ...base, modelHub: hubFor(stub.url) }));
      expect((data.ranking as { source: string }).source).toBe('model');
    } finally {
      await stub.close();
    }
  });

  const fallbacks: [string, Reply, string][] = [
    ['prose instead of JSON', { text: 'I would put the first one first.' }, 'invalid_json'],
    ['an order that drops a candidate', { text: '{"order": ["c1"]}' }, 'not_a_permutation'],
    ['an empty reply', { text: '' }, 'empty_reply'],
    ['a refused key (401)', { status: 401 }, 'model_http_401'],
    ['a server error (500)', { status: 500 }, 'model_http_500'],
  ];
  for (const [label, reply, reason] of fallbacks) {
    it(`keeps the rules order when the model gives ${label}`, async () => {
      const stub = await startStubHub(() => reply);
      try {
        const env = await rankWith({ ...base, modelHub: hubFor(stub.url) });
        const data = expectOk(env);
        expect(names(data.candidates)).toEqual(names(suggested.candidates));
        expect(data.ranking).toEqual({ source: 'rules', modelId: null, reason });
        expect(env.ok && env.version.modelVersion).toBe('none');
      } finally {
        await stub.close();
      }
    });
  }

  it('keeps the rules order when the model is down', async () => {
    const stub = await startStubHub(() => ({}));
    const url = stub.url;
    await stub.close();
    const data = expectOk(await rankWith({ ...base, modelHub: hubFor(url) }));
    expect(names(data.candidates)).toEqual(names(suggested.candidates));
    expect(data.ranking).toEqual({ source: 'rules', modelId: null, reason: 'model_unreachable' });
  });

  it('keeps the rules order when the model is slower than the timeout', async () => {
    const stub = await startStubHub((_seen, ids) => ({ delayMs: 1_500, text: JSON.stringify({ order: ids }) }));
    try {
      const data = expectOk(await rankWith({ ...base, modelHub: hubFor(stub.url, { timeoutMs: 200 }) }));
      expect(names(data.candidates)).toEqual(names(suggested.candidates));
      expect(data.ranking).toEqual({ source: 'rules', modelId: null, reason: 'model_timeout' });
    } finally {
      await stub.close();
    }
  });

  it('does not call the model when there is nothing to order', async () => {
    const stub = await startStubHub((_seen, ids) => ({ text: JSON.stringify({ order: ids }) }));
    try {
      const data = expectOk(
        await dispatch(
          { ...base, modelHub: hubFor(stub.url) },
          'placement.rank',
          { design_id: designId, ...POINT, limit: 1 },
          meta(),
        ),
      );
      expect(data.ranking).toEqual({ source: 'rules', modelId: null, reason: 'fewer_than_two_candidates' });
      expect(stub.seen).toHaveLength(0);
    } finally {
      await stub.close();
    }
  });

  it('validates its input the same way as placement.suggest', async () => {
    const env = await dispatch(base, 'placement.rank', { design_id: 'not-a-design', x: 1, y: 1 }, meta());
    expect(env.ok).toBe(false);
    if (!env.ok) expect(env.error.code).toBe('validation_error');
  });
});
