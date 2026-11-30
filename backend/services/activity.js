import { createHmac } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';
import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import User from '../models/User.js';

const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zagreb', dateStyle: 'short' });
const dayMs = 24 * 60 * 60 * 1000;
const schema = new mongoose.Schema({
  _id: String,
  day: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 }
}, { versionKey: false });
const DailyIpActivity = mongoose.model('DailyIpActivity', schema);

export function recentZagrebDays(now, count) {
  const today = Date.parse(`${localDate.format(now)}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(today - i * dayMs).toISOString().slice(0, 10));
}

// Jedan korisnik obično ima cijeli /64, pa se IPv6 adrese broje po prefiksu. Inače bi rotiranje adresa unutar
// vlastitog /64 stvaralo neograničen broj dokumenata (po jedan na adresu i dan).
function ipv6Prefix64(address) {
  const [head, tail = ''] = address.split('::');
  const first = head ? head.split(':') : [];
  const last = tail ? tail.split(':') : [];
  const groups = address.includes('::') ? [...first, ...Array(Math.max(0, 8 - first.length - last.length)).fill('0'), ...last] : first;
  return `${groups.slice(0, 4).map(group => (parseInt(group, 16) || 0).toString(16)).join(':')}::/64`;
}

export function dailyIpKey(day, ip, secret) {
  const normalized = isIP(ip) === 6 ? SocketAddress.parse(`[${ip}]:0`)?.address : ip;
  let address = normalized?.replace(/^::ffff:/, '');
  if (!isIP(address || '')) return null;
  if (isIP(address) === 6) address = ipv6Prefix64(address);
  const hash = createHmac('sha256', secret).update(`transitly-activity:${day}:${address}`).digest('hex');
  return `${day}:ip:${hash}`;
}

export async function recordActivity(ip, session, now = new Date()) {
  const secret = process.env.SESSION_SECRET;
  const day = localDate.format(now);
  const ipKey = secret && dailyIpKey(day, ip, secret);
  if (!process.env.MONGODB_URI || !ipKey) return;
  await connectDatabase();
  const expiresAt = new Date(Date.parse(`${day}T00:00:00Z`) + 30 * dayMs);
  await DailyIpActivity.updateOne({ _id: ipKey }, { $setOnInsert: { day, expiresAt } }, { upsert: true }).catch(error => {
    if (error.code !== 11000) throw error;
  });
  if (mongoose.isObjectIdOrHexString(session?.userId)) {
    const version = session.sessionVersion || 0;
    await User.updateOne({
      _id: session.userId,
      emailVerified: true,
      sessionVersion: version || { $in: [0, null] },
      activeDays: { $ne: day }
    }, { $push: { activeDays: { $each: [day], $sort: -1, $slice: 7 } } }, { timestamps: false });
  }
}

export async function usageSummary(now = new Date()) {
  const days = recentZagrebDays(now, 7);
  const [ips, activeUsers, firstActivity] = await Promise.all([
    DailyIpActivity.aggregate([
      { $match: { day: { $in: days } } },
      { $group: { _id: '$day', count: { $sum: 1 } } }
    ]),
    User.find({ activeDays: { $in: days } }).select('email activeDays -_id').sort('email').lean(),
    DailyIpActivity.findOne().sort('day').select('day -_id').lean()
  ]);
  const firstObservedDay = firstActivity?.day || days[0];
  const totals = new Map(days.map(day => [day, 0]));
  const recentAccounts = activeUsers.map(({ email, activeDays }) => {
    const measuredDays = activeDays.filter(day => totals.has(day));
    for (const day of measuredDays) totals.set(day, totals.get(day) + 1);
    return { email, days: measuredDays.length, activeToday: measuredDays.includes(days[0]) };
  }).sort((a, b) => b.days - a.days);
  return {
    days: days.filter(day => day >= firstObservedDay).map(day => ({
      day,
      uniqueIps: ips.find(row => row._id === day)?.count || 0,
      activeAccounts: totals.get(day)
    })),
    recentAccounts
  };
}
