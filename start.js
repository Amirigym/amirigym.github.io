// Starts the PocketBase server (database, logins, files, chat) and serves the app from ./public
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const bin = path.join(__dirname, 'server', 'pocketbase');
try { fs.chmodSync(bin, 0o755); } catch (e) { console.error('chmod failed', e); }
const dataDir = path.join(__dirname, 'pb_data');
try { fs.mkdirSync(dataDir, { recursive: true }); } catch (e) {}
const port = process.env.PORT || 3000;
const pb = spawn(bin, [
  'serve',
  '--http=0.0.0.0:' + port,
  '--dir=' + dataDir,
  '--migrationsDir=' + path.join(__dirname, 'server', 'pb_migrations'),
  '--hooksDir=' + path.join(__dirname, 'server', 'pb_hooks'),
  '--publicDir=' + path.join(__dirname, 'public'),
], { stdio: 'inherit', env: process.env });
pb.on('exit', (code) => process.exit(code || 0));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => pb.kill(s));
