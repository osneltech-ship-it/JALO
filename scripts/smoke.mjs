import { spawn } from 'node:child_process';

const port = process.env.JALO_SMOKE_PORT || '5193';
const server = spawn(process.execPath, ['scripts/dev.mjs'], {
  env: {
    ...process.env,
    PORT: port,
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    SUPABASE_SERVICE_ROLE_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});

try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('El servidor no inició')), 5000);
    server.stdout.on('data', chunk => {
      if (chunk.toString().includes('JALO:')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.on('error', reject);
    server.on('exit', code => reject(new Error('El servidor terminó ' + code)));
  });
  const paths = ['/', '/logo-jalo.png', '/cloud.js', '/client.js', '/client.css',
    '/jalo-design.css', '/booking-slots.js', '/preview.html', '/sw.js', '/api/index?action=config'];
  for (const path of paths) {
    const response = await fetch('http://127.0.0.1:' + port + path);
    if (!response.ok) throw new Error('HTTP ' + response.status + ' ' + path);
    if (path.endsWith('config') && (await response.json()).mode !== 'setup')
      throw new Error('Modo inicial incorrecto');
    console.log('PASS HTTP', path);
  }
} finally {
  server.kill();
}
