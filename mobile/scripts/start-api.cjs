const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const project = path.resolve(__dirname, '..');
const envFile = path.join(project, '.env');
const envValue = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8').match(/^EXPO_PUBLIC_API_URL\s*=\s*["']?([^\r\n"']+)/m)?.[1]?.trim() : undefined;
const url = new URL(process.env.EXPO_PUBLIC_API_URL || envValue || 'http://10.0.2.2:8000');
const localHost = /^(localhost|127\.0\.0\.1|10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
if (url.protocol === 'https:') { console.log('A deployed HTTPS API is configured; no local server is needed.'); process.exit(0); }
if (url.protocol !== 'http:' || !localHost.test(url.hostname) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Use a private development API origin or your deployed HTTPS API.');
const host = url.hostname === '10.0.2.2' ? '127.0.0.1' : url.hostname;
const port = url.port || '8000';
if (Number(port) < 1024 || Number(port) > 65535) throw new Error('Choose a development port between 1024 and 65535.');

(async () => {
  try {
    const response = await fetch(`http://${host}:${port}/api/appearance`, { signal: AbortSignal.timeout(1500) });
    const data = await response.json();
    if (response.ok && data.palette) { console.log(`Hanaply API is already available at http://${host}:${port}`); return; }
  } catch { /* Start Laravel when the configured local listener is unavailable. */ }
  const server = spawn('php', ['artisan', 'serve', '--host=' + host, '--port=' + port, '--no-reload'], {
    cwd: path.resolve(project, '../backend'), stdio: 'inherit', windowsHide: true,
    env: { ...process.env, APP_DEBUG: 'false' },
  });
  server.on('error', error => { console.error('Unable to start Laravel:', error.message); process.exitCode = 1; });
  server.on('exit', code => { process.exitCode = code || 0; });
  process.on('SIGINT', () => server.kill());
  process.on('SIGTERM', () => server.kill());
})();
