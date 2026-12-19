import bcrypt from "bcryptjs";
import { connectDB, disconnectDB } from "../config/db";
import { env } from "../config/env";
import { User } from "../models/User";

async function main() {
  if (!env.SEED_ADMIN_EMAIL || !env.SEED_ADMIN_PASSWORD) {
    throw new Error("Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env");
  }
  await connectDB();
  const email = env.SEED_ADMIN_EMAIL.toLowerCase();

  if (await User.exists({ email })) {
    console.log("Admin already exists");
  } else {
    const passwordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
    await User.create({ name: "Admin", email, passwordHash, role: "admin" });
    console.log(`Admin created: ${email}`);
  }
  await disconnectDB();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});