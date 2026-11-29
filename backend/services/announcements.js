import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { connectDatabase } from '../config/database.js';

const schema = new mongoose.Schema({
  _id: String,
  subject: String,
  text: String,
  recipients: Number,
  state: { type: String, enum: ['sending', 'done'], default: 'sending' },
  sent: { type: Number, default: 0 },
  failed: { type: Number, default: 0 },
  uncertain: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now, index: true },
  afterId: mongoose.Schema.Types.ObjectId,
  inFlight: { type: Number, default: 0 },
  leaseToken: String,
  leaseUntil: Date,
  expiresAt: { type: Date, expires: 0 }
}, { versionKey: false });
schema.index({ state: 1 }, { unique: true, partialFilterExpression: { state: 'sending' } });
const Announcement = mongoose.model('Announcement', schema);
const audience = { emailVerified: true };
const campaignFields = 'subject recipients state sent failed uncertain createdAt';
const leaseMs = 2 * 60 * 1000;

function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.ANNOUNCEMENT_EMAIL_FROM);
}

export async function announcementStatus() {
  const [recipients, campaign] = await Promise.all([
    User.countDocuments(audience),
    Announcement.findOne().sort({ createdAt: -1 }).select(campaignFields).lean()
  ]);
  return { emailConfigured: emailConfigured(), recipients, campaign };
}

export async function queueAnnouncement({ id, subject, text, recipients }) {
  const existing = await Announcement.findById(id).select(campaignFields).lean();
  if (existing) return existing;
  if (!emailConfigured()) throw Object.assign(new Error('Slanje emaila nije konfigurirano.'), { status: 503 });
  if (await User.countDocuments(audience) !== recipients) {
    throw Object.assign(new Error('Broj primatelja se promijenio. Osvježi popis i potvrdi ponovno.'), { status: 409 });
  }
  await Announcement.init();
  try {
    await Announcement.create({ _id: id, subject, text, recipients });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const sameRequest = await Announcement.findById(id).select(campaignFields).lean();
    if (sameRequest) return sameRequest;
    throw Object.assign(new Error('Slanje prethodne obavijesti još je u tijeku.'), { status: 409 });
  }
  void processAnnouncements();
  return Announcement.findById(id).select(campaignFields).lean();
}

async function sendBatch(campaign, users) {
  const messages = users.map(({ email }) => ({
    from: process.env.ANNOUNCEMENT_EMAIL_FROM,
    to: [email],
    subject: campaign.subject,
    text: campaign.text
  }));
  const headers = {
    Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    'Content-Type': 'application/json',
    'Idempotency-Key': `${campaign._id}/${users[0]._id}`
  };
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST', headers, body: JSON.stringify(messages), signal: AbortSignal.timeout(10000)
      });
      if (response.status === 429 && attempt === 0) {
        const seconds = Number(response.headers.get('retry-after')) || 1;
        await delay(Math.min(10, Math.max(1, seconds)) * 1000);
        continue;
      }
      if (!response.ok) {
        console.error('Admin announcement email API:', response.status);
        return response.status >= 500 ? { uncertain: users.length } : { failed: users.length };
      }
      const result = await response.json();
      const accepted = Array.isArray(result.data) ? result.data.filter(item => item?.id).length : 0;
      return { sent: accepted, uncertain: users.length - accepted };
    }
  } catch {
    return { uncertain: users.length };
  }
}

let running = false;
async function processAnnouncements() {
  if (running || !process.env.MONGODB_URI || !emailConfigured()) return;
  running = true;
  try {
    await connectDatabase();
    const leaseToken = randomUUID();
    const newLease = () => new Date(Date.now() + leaseMs);
    const campaign = await Announcement.findOneAndUpdate({
      state: 'sending',
      $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: new Date() } }]
    }, [{ $set: {
      uncertain: { $add: ['$uncertain', '$inFlight'] },
      inFlight: 0, leaseToken, leaseUntil: newLease()
    } }], { returnDocument: 'after', updatePipeline: true }).lean();
    if (!campaign) return;
    const owned = { _id: campaign._id, leaseToken };
    let afterId = campaign.afterId;
    let remaining = campaign.recipients - campaign.sent - campaign.failed - campaign.uncertain;
    while (remaining > 0) {
      const recipients = await User.find({
        ...audience, createdAt: { $lte: campaign.createdAt },
        ...(afterId ? { _id: { $gt: afterId } } : {})
      }).select('email').sort('_id').limit(Math.min(50, remaining)).lean();
      if (!recipients.length) break;
      afterId = recipients.at(-1)._id;
      // Save the cursor before sending so an interrupted batch won't be repeated automatically.
      const claim = await Announcement.updateOne(owned, { $set: { afterId, inFlight: recipients.length, leaseUntil: newLease() } });
      if (!claim.matchedCount) return;
      const outcome = await sendBatch(campaign, recipients);
      const result = await Announcement.updateOne(owned, {
        $inc: outcome, $set: { inFlight: 0, leaseUntil: newLease() }
      });
      if (!result.matchedCount) return;
      remaining -= recipients.length;
      if (remaining > 0) await delay(550);
    }
    await Announcement.updateOne(owned, {
      $set: { state: 'done', expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
      $unset: { leaseToken: 1, leaseUntil: 1, text: 1, afterId: 1, inFlight: 1 }
    });
  } catch (error) {
    console.error('Admin announcement processing failed:', error.name);
  } finally {
    running = false;
  }
}

export function startAnnouncementWorker() {
  if (!process.env.MONGODB_URI || !emailConfigured()) return;
  void processAnnouncements();
  setInterval(() => { void processAnnouncements(); }, 15000).unref();
}
