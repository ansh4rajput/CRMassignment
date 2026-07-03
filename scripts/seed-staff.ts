// Seeds one staff account. Run with:
//   node --experimental-strip-types scripts/seed-staff.ts <email> <password> "<name>"
// No public signup exists in this app — this script is the only way to create staff accounts.
import { db } from "../src/lib/db.server.ts";
import { hashPassword, findStaffUserByEmail, createStaffUser } from "../src/lib/auth.server.ts";

async function main() {
  const [email, password, name] = process.argv.slice(2);
  if (!email || !password || !name) {
    console.error('Usage: node --experimental-strip-types scripts/seed-staff.ts <email> <password> "<name>"');
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("Password must be at least 8 characters.");
    process.exit(1);
  }

  const existing = findStaffUserByEmail(email);
  if (existing) {
    console.error(`Staff user with email "${email}" already exists (id: ${existing.id}).`);
    process.exit(1);
  }

  const passwordHash = await hashPassword(password);
  const user = createStaffUser(email, passwordHash, name);
  console.log(`Created staff user ${user.email} (id: ${user.id}).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => {
    db.close();
  });
