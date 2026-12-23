process.env.NODE_ENV = process.env.NODE_ENV || 'production';
if (!process.argv.includes('--prod')) {
  process.argv.push('--prod');
}

const { register } = await import('tsx/esm/api');
register();
await import('./index.ts');
