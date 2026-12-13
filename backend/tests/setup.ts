import { config } from 'dotenv';

// Runs in every worker before the app imports env.ts.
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

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = testUrl;
process.env.LOG_LEVEL = 'silent';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-only-secret-at-least-32-characters-long';
