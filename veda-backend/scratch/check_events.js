const path = require('path');
const mongoose = require('mongoose');
const CalendarEvent = require('../src/modules/calendar/calendarModel');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

async function checkEvents() {
    try {
        const dbUri = process.env.db_Connect_String || process.env.MONGODB_URI || process.env.MONGO_URI;
        if (!dbUri) {
            throw new Error('Missing db_Connect_String, MONGODB_URI, or MONGO_URI environment variable.');
        }
        await mongoose.connect(dbUri);
        const events = await CalendarEvent.find();
        console.log(JSON.stringify(events, null, 2));
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}

checkEvents();
