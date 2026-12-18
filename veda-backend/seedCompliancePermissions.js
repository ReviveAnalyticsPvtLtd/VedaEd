require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("./src/config/db");
const {
  seedCompliancePermissions,
} = require("./src/modules/compliance/compliancePermissionSeed");

async function run() {
  await connectDB();
  const summary = await seedCompliancePermissions();
  console.log("Compliance permissions seeded:", summary);
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error("Compliance permission seed failed:", error);
  try {
    await mongoose.disconnect();
  } catch (_) {
    // Ignore disconnect failures while reporting the original error.
  }
  process.exitCode = 1;
});
