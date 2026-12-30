// Ouvre ou ferme les espaces clients DANS LA BASE d'une branche d'essai.
// Usage : node scripts/neon/client-access.mjs open|closed
// Jamais sur la production : l'ouverture y sera une décision de version N.
import fs from 'node:fs';
import dotenv from 'dotenv';
import postgres from 'postgres';

const wanted = process.argv[2];
if (!['open', 'closed'].includes(wanted)) throw new Error('Usage: client-access.mjs open|closed');
const environment = dotenv.parse(fs.readFileSync(process.env.NEON_ADMIN_ENV_FILE ?? '.env.neon-admin.local'));
if (!environment.NEON_BRANCH || ['production', 'demo'].includes(environment.NEON_BRANCH)) throw new Error('Isolated Neon test branch required');
const sql = postgres(environment.DATABASE_URL_UNPOOLED, { max: 1 });
try {
  const [row] = await sql`update app_private.platform_settings set client_access_open=${wanted === 'open'}, updated_at=now() where singleton returning client_access_open`;
  if (!row) throw new Error('Platform settings row missing');
  console.log(`Client access in database: ${row.client_access_open ? 'open' : 'closed'}`);
} finally { await sql.end(); }
