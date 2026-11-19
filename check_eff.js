// check_eff.js - verificar effects efficiency/focus no banco
const fs = require('fs');
const p = 'C:/Users/maria/AppData/Local/Temp/opencode/db-chars.json';
if (!fs.existsSync(p)) { console.log('DB snapshot not found'); process.exit(0); }
const arr = JSON.parse(fs.readFileSync(p, 'utf8'));
let count = 0;
for (const ch of arr) {
  for (const s of (ch.skills || [])) {
    for (const e of (s.effects || [])) {
      if (e.type === 'efficiency' || e.type === 'focus') {
        console.log(ch.name, '::', s.name, '->', JSON.stringify(e));
        count++;
      }
    }
  }
}
console.log('total efficiency/focus effects in DB:', count);