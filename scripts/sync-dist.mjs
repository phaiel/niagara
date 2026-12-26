// The hosted copy is published from dist/. That folder is the web app and the packages it imports,
// copied from the repo so the upload can build on its own.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

cpSync(join(root, 'apps/web/index.html'), join(dist, 'index.html'));
cpSync(join(root, 'apps/web/src'), join(dist, 'src'), { recursive: true });
cpSync(join(root, 'apps/web/public'), join(dist, 'public'), { recursive: true });
cpSync(join(root, 'apps/web/vite.config.ts'), join(dist, 'vite.config.ts'));

for (const name of ['house', 'physics', 'telemetry']) {
  cpSync(join(root, 'packages', name), join(dist, 'packages', name), { recursive: true });
}

writeFileSync(
  join(dist, 'packages/physics/package.json'),
  `${JSON.stringify(
    {
      name: '@niagara/physics',
      private: true,
      type: 'module',
      exports: './src/index.ts',
      dependencies: { '@niagara/house': 'file:../house' },
    },
    null,
    2,
  )}\n`,
);
writeFileSync(
  join(dist, 'packages/telemetry/package.json'),
  `${JSON.stringify(
    {
      name: '@niagara/telemetry',
      private: true,
      type: 'module',
      exports: './src/index.ts',
      dependencies: { '@niagara/house': 'file:../house', zod: '^4.6.7' },
    },
    null,
    2,
  )}\n`,
);

writeFileSync(
  join(dist, 'package.json'),
  `${JSON.stringify(
    {
      name: 'niagara-hydronics',
      private: true,
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
      dependencies: {
        '@fontsource-variable/inter': '^6.0.0',
        '@niagara/house': 'file:./packages/house',
        '@niagara/physics': 'file:./packages/physics',
        '@niagara/telemetry': 'file:./packages/telemetry',
        '@tanstack/react-query': '^5.108.10',
        react: '^19.3.1',
        'react-dom': '^19.3.1',
        wouter: '^3.13.0',
        zod: '^4.6.7',
      },
      devDependencies: {
        '@vitejs/plugin-react': '^6.4.0',
        vite: '^8.4.6',
      },
    },
    null,
    2,
  )}\n`,
);

writeFileSync(
  join(dist, 'vercel.json'),
  `${JSON.stringify(
    {
      outputDirectory: 'build',
      rewrites: [{ source: '/(.*)', destination: '/index.html' }],
    },
    null,
    2,
  )}\n`,
);
