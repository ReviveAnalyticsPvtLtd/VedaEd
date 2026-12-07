const path = require("path");
const dns = require("dns");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const User = require("../src/models/User");
const Role = require("../src/models/Role");
const { recoverSuperAdminAccount } = require("../src/modules/superadminIdentity/superadminRecoveryService");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      args[key] = true;
    } else {
      args[key] = next;
      i++;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const email = args.email || null;
  const userId = args["user-id"] || null;
  const reason = args.reason || "";
  const actorEmail = args["actor-email"] || null;
  const actorPassword = args["actor-password"] || null;
  const recoveryKey = args["recovery-key"] || process.env.RECOVERY_KEY_INPUT || null;

  if (!email && !userId) {
    console.error("Usage: node scripts/recoverSuperAdmin.js --email <email>|--user-id <id> --reason <reason> [--actor-email <email> --actor-password <pwd> | --recovery-key <key>]");
    process.exit(1);
  }

  dns.setServers(["8.8.8.8", "1.1.1.1"]);
  await mongoose.connect(process.env.db_Connect_String);

  try {
    let actorUserId = null;
    if (actorEmail) {
      if (!actorPassword) {
        throw new Error("--actor-password is required when --actor-email is provided.");
      }
      const superRole = await Role.findOne({ name: "superadmin" }).lean();
      const actor = await User.findOne({ email: String(actorEmail).trim().toLowerCase() });
      if (!actor || !superRole || String(actor.roleId) !== String(superRole._id)) {
        throw new Error("Authorizing actor is not a valid Super Admin.");
      }
      const validPassword = await bcrypt.compare(actorPassword, actor.password);
      if (!validPassword) {
        throw new Error("Authorizing actor credentials are invalid.");
      }
      actorUserId = actor._id;
    }

    const result = await recoverSuperAdminAccount({
      targetUserId: userId,
      email,
      actorUserId,
      recoveryKey,
      reason,
      source: "cli",
    });

    console.log(
      JSON.stringify(
        {
          success: true,
          userId: result.user._id,
          email: result.user.email,
          status: result.user.status,
          platformAdminId: result.platformAdmin?._id || null,
          platformAdminStatus: result.platformAdmin?.status || null,
          auditLogId: result.auditLog._id,
          timestamp: result.auditLog.timestamp,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  console.error("Super Admin recovery failed:", err.message);
  process.exit(1);
});
