// Checks that MONGODB_URI from .env.local works, without ever printing
// the password. Run: npm run check:db
import { readFileSync, existsSync } from 'fs';
import mongoose from 'mongoose';

function readUri() {
  if (process.env.MONGODB_URI) return process.env.MONGODB_URI;
  if (!existsSync('.env.local')) return '';
  const line = readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith('MONGODB_URI='));
  return line ? line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') : '';
}

function redact(uri) {
  return uri.replace(/\/\/([^:@/]+):([^@/]+)@/, '//$1:****@');
}

function hint(err) {
  const msg = String(err?.message ?? err);
  if (/bad auth|Authentication failed/i.test(msg))
    return 'Wrong database username or password. In Atlas: Database Access → edit the user → reset the password, then update .env.local. If the password has special characters (@ : / ? # %), URL-encode them or pick a password without them.';
  if (/querySrv (EBADRESP|ESERVFAIL|ECONNREFUSED|ETIMEOUT)/i.test(msg))
    return 'Your network\'s DNS server can\'t answer the SRV lookup that mongodb+srv:// needs (common on phone hotspots and some routers). Use Atlas\'s standard mongodb:// connection string instead, or switch your DNS to 1.1.1.1 / 8.8.8.8.';
  if (/querySrv|ENOTFOUND|EAI_AGAIN/i.test(msg))
    return 'The cluster hostname could not be found. Re-copy the connection string from Atlas → Connect → Drivers.';
  if (/Server selection timed out|ETIMEDOUT|ECONNREFUSED|whitelist|IP/i.test(msg))
    return 'Atlas is refusing the connection — usually Network Access. In Atlas: Network Access → Add IP Address → allow your current IP (or 0.0.0.0/0 for hosted deploys).';
  return 'See the error above.';
}

const uri = readUri();
if (!uri) {
  console.error('MONGODB_URI is empty — put your Atlas connection string in .env.local.');
  process.exit(1);
}
if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
  console.error('MONGODB_URI must start with mongodb+srv:// or mongodb://');
  process.exit(1);
}

console.log(`Connecting to ${redact(uri)} …`);
try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  await mongoose.connection.db.admin().ping();
  const dbName = mongoose.connection.db.databaseName;
  console.log(`OK — connected. Database: "${dbName}"`);
  if (dbName === 'test') {
    console.warn('Note: no database name in the URI, so data goes to "test". Add /pisign before the "?" in MONGODB_URI.');
  }
  await mongoose.disconnect();
} catch (err) {
  console.error('FAILED:', err?.message ?? err);
  console.error('Hint:', hint(err));
  process.exit(1);
}
