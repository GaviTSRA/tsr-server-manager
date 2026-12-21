import "dotenv/config";
import { exit } from "node:process";
import { defineConfig } from "drizzle-kit";

const DATABASE_URL_DRIZZLE = process.env.DATABASE_URL_DRIZZLE;
if (!DATABASE_URL_DRIZZLE) {
  console.error("DATABASE_URL_DRIZZLE not set");
  exit();
}

export default defineConfig({
  out: "./drizzle",
  schema: "./src/schema.ts",
  dialect: "postgresql",
  dbCredentials: {
    url: DATABASE_URL_DRIZZLE,
  },
});
