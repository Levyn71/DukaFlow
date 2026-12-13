import { execSync } from 'node:child_process';

import { config } from 'dotenv';

// Refuse to run unless DATABASE_URL_TEST targets dukaflow_test.
export default function globalSetup(): void {
  config();

  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error('DATABASE_URL_TEST is not set. Run scripts/setup-db.ps1 first.');
  }
  if (!testUrl.includes('dukaflow_test')) {
    throw new Error(
      'Refusing to run tests: DATABASE_URL_TEST does not reference the dukaflow_test database.',
    );
  }

  execSync('npx prisma migrate deploy', {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: 'inherit',
    shell: true,
  });
}
