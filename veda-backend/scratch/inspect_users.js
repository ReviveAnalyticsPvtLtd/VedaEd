const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const User = require('../src/models/User');
const Role = require('../src/models/Role');
const PlatformAdmin = require('../src/models/PlatformAdmin');

async function checkAnjali() {
  const dbUri = process.env.db_Connect_String || process.env.MONGODB_URI || process.env.MONGO_URI;
  if (!dbUri) {
    throw new Error('Missing db_Connect_String, MONGODB_URI, or MONGO_URI environment variable.');
  }
  await mongoose.connect(dbUri);
  console.log('Connected to MongoDB.');

  const users = await User.find({ name: { $regex: /anjali/i } }).populate('roleId');
  console.log('Users matching "anjali":', JSON.stringify(users, null, 2));

  const superadmins = await User.find({}).populate('roleId');
  const filtered = superadmins.filter(u => u.roleId?.name === 'superadmin');
  console.log('All Superadmin users in DB:');
  filtered.forEach(u => {
    console.log({
      _id: u._id,
      name: u.name,
      email: u.email,
      role: u.roleId?.name,
      activeSession: u.activeSession,
      lastLogin: u.lastLogin
    });
  });

  await mongoose.disconnect();
}

checkAnjali().catch(console.error);
