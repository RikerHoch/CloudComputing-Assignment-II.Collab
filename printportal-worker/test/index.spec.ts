import { env, SELF } from 'cloudflare:test';
import { describe, it, expect, beforeAll } from 'vitest';
import schema from '../schema.sql?raw';

beforeAll(async () => {
  const statements = schema.replace(/^\s*--[^\r\n]*$/gm, '').split(';').map(x => x.trim()).filter(Boolean);
  await env.DB.batch(statements.map(x => env.DB.prepare(x)));
});
const root = 'https://example.com/api';
const jsonHeaders = { 'Content-Type': 'application/json', Origin: 'https://cloudcomputing-printportal.pages.dev' };
const submit = (body: unknown) => SELF.fetch(`${root}/requests`, {
  method: 'POST', headers: jsonHeaders, body: JSON.stringify(body)
});

describe('lecturer API contract on Cloudflare D1', () => {
  it('health returns same response as Express', async () => {
    const r = await SELF.fetch(`${root}/health`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({status: 'ok'});
  });
  it('CORS permits Pages and refuses arbitrary origins', async () => {
    const a = await SELF.fetch(`${root}/requests`, { method: 'OPTIONS', headers: { Origin: jsonHeaders.Origin } });
    expect(a.status).toBe(204);
    expect(a.headers.get('Access-Control-Allow-Origin')).toBe(jsonHeaders.Origin);
    const b = await SELF.fetch(`${root}/requests`, { method: 'OPTIONS', headers: { Origin: 'https://untrusted.example' } });
    expect(b.status).toBe(403);
  });
  it('creates, lists, and completes UUID requests', async () => {
    const response = await submit({ description: 'A4 Wellington posters', quantity: 50 });
    expect(response.status).toBe(201);
    const item = await response.json() as {id: string; description: string; quantity: number; status: string; createdAt: string};
    expect(item).toMatchObject({description: 'A4 Wellington posters', quantity: 50, status: 'Pending'});
    expect(item.id).toMatch(/^[0-9a-f-]{36}$/);
    const listed = await SELF.fetch(`${root}/requests`);
    expect((await listed.json() as {items: unknown[]}).items).toContainEqual(item);
    const completed = await SELF.fetch(`${root}/requests/${item.id}/status`, {
      method: 'PATCH', headers: jsonHeaders, body: JSON.stringify({status: 'Completed'})
    });
    expect(completed.status).toBe(200);
    expect((await completed.json() as {status: string}).status).toBe('Completed');
  });
  it('deletes a database record permanently and returns 404 when repeated', async () => {
    const created = await submit({description:'Delete me',quantity:3});
    const {id} = await created.json() as {id:string};
    const response = await SELF.fetch(`${root}/requests/${id}`, {method:'DELETE', headers:{Origin: jsonHeaders.Origin}});
    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect((await SELF.fetch(`${root}/requests/${id}`, {method:'DELETE'})).status).toBe(404);
    expect((await SELF.fetch(`${root}/requests/not-a-uuid`, {method:'DELETE'})).status).toBe(422);
    const list = await SELF.fetch(`${root}/requests`);
    expect((await list.json() as {items:{id:string}[]}).items.some(item => item.id === id)).toBe(false);
  });
  it('rejects priority and invalid quantities rather than silently accepting', async () => {
    expect((await submit({description: 'test', quantity: 2, priority: 'High'})).status).toBe(422);
    for (const qty of [0, -2, 1.5, '50', null]) {
      const response = await submit({ description: 'test', quantity: qty });
      expect(response.status).toBe(422);
    }
  });
});
