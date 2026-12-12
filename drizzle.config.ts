import "dotenv/config";
import { defineConfig } from "drizzle-kit";

const url = process.env.DATABASE_URL;
const isPg = !!url && /^postgres(ql)?:\/\//.test(url);

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  ...(isPg
    ? { dbCredentials: { url: url! } }
    : { driver: "pglite", dbCredentials: { url: url ?? "./.pglite" } }),
});
