import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import mongoose from 'mongoose';
import dashboardRoutes from './dashboard.js';

test('the outages list holds only outage-watch entries, newest first, at most 20', async t => {
  const saved = process.env.MONGODB_URI;
  process.env.MONGODB_URI = 'mongodb://127.0.0.1/fixture';
  const rows = [
    { _id: 1, action: 'ops.outage', target: 'ZET vozni red: nema podataka od 2026-12-09T10:00:00.000Z. Stranica se zatvara.' },
    { _id: 2, action: 'site.auto-closed', target: 'ZET vozni red' },
    { _id: 3, action: 'rare.save', target: '10482' },
    { _id: 4, action: 'ops.outage', target: 'ZET vozni red: vraćeno.' },
    { _id: 5, action: 'site.auto-reopened', target: '' },
    ...Array.from({ length: 25 }, (_, index) => ({ _id: 6 + index, action: 'ops.outage', target: `HŽPP vozni red: ${index}` }))
  ];
  const audit = {
    find: filter => {
      let found = rows.filter(row => filter.action.$in.includes(row.action));
      const cursor = {
        sort: order => { found = found.sort((a, b) => (a._id - b._id) * order._id); return cursor; },
        limit: count => { found = found.slice(0, count); return cursor; },
        toArray: async () => found
      };
      return cursor;
    }
  };
  Object.defineProperty(mongoose.connection, 'readyState', { configurable: true, value: 1 });
  mongoose.connection.db = { collection: name => { assert.equal(name, 'dashboard_audit'); return audit; } };

  const app = express();
  app.use('/dashboard', dashboardRoutes);
  const server = await new Promise(resolve => { const started = app.listen(0, '127.0.0.1', () => resolve(started)); });
  t.after(() => {
    server.close();
    if (saved === undefined) delete process.env.MONGODB_URI; else process.env.MONGODB_URI = saved;
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/dashboard/outages`);
  assert.equal(response.status, 200);
  const list = await response.json();
  assert.equal(list.length, 20);
  assert.equal(list[0]._id, 30, 'newest first');
  assert.ok(list.every(row => row.action !== 'rare.save'), 'other admin actions stay in the audit history');
});
