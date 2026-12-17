const mongoose = require("mongoose");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const MONGO_URI = process.env.db_Connect_String || process.env.MONGODB_URI || process.env.MONGO_URI;

const AdmissionApplication = require(path.join(__dirname, "../src/modules/admission/admissionApplicationModel"));
const { generateNextStudentId } = require(path.join(__dirname, "../src/utils/studentIdGenerator"));
const { generateNextParentId } = require(path.join(__dirname, "../src/utils/parentIdGenerator"));

async function fixMissingIds() {
    try {
        if (!MONGO_URI) {
            throw new Error("Missing db_Connect_String, MONGODB_URI, or MONGO_URI environment variable.");
        }
        await mongoose.connect(MONGO_URI);
        console.log("Connected to MongoDB Atlas");

        const applications = await AdmissionApplication.find({ 
            "personalInfo.fees": "Paid", 
            $or: [
                { "personalInfo.stdId": "" },
                { "personalInfo.stdId": { $exists: false } },
                { "personalInfo.stdId": "MISSING" }
            ]
        });

        console.log(`Found ${applications.length} applications with missing IDs but marked as Paid.`);

        for (const app of applications) {
            console.log(`Fixing: ${app.personalInfo.name} (${app.applicationId})`);
            
            if (!app.personalInfo.stdId || app.personalInfo.stdId === "MISSING") {
                app.personalInfo.stdId = await generateNextStudentId();
            }
            
            if (!app.parents.parentId) {
                app.parents.parentId = await generateNextParentId();
            }

            await app.save();
            console.log(`- Generated StdID: ${app.personalInfo.stdId}, ParentID: ${app.parents.parentId}`);
        }

        console.log("\nFix completed.");
        process.exit(0);
    } catch (err) {
        console.error(err);
        process.exit(1);
    }
}

fixMissingIds();
