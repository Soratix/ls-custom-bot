import { defineConfig } from 'drizzle-kit';

// Uniquement en développement : `npm run db:generate` après une modification de src/db/schema.ts.
export default defineConfig({ dialect: 'sqlite', schema: './src/db/schema.ts', out: './drizzle' });
