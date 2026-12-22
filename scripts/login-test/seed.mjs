// Resets the local test DB to the standard test accounts (api/_lib/mock-db.js). Test data only.
import fs from 'node:fs';
const { seedData } = await import(new URL('../../api/_lib/mock-db.js', import.meta.url).href);
fs.writeFileSync(new URL('./db.json', import.meta.url), JSON.stringify(seedData(), null, 1));
console.log('seeded test DB');
