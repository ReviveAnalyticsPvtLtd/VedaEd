const mongoose = require("mongoose");
const { Schema } = mongoose;

const StudentSchema = new Schema(
  {
    // Tenant ownership. The authoritative value is assigned server-side from the
    // authenticated user; it is never accepted from the client.
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: true,
      index: true
    },
    personalInfo: {
      name: {
        type: String,
        required: true,
        trim: true,
      },
      stdId: {
        type: String,
        required: true
      },
      username: {
        type: String,
        trim: true,
      },
      DOB: {
        type: String,
      },
      gender: {
        type: String,
        // required: true,
      },
      bloodGroup: {
        type: String
      },
      nationality: {
        type: String,
        default: "",
      },
      religion: {
        type: String,
        default: "",
      },
      age: {
        type: String,
      },
      class: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Class",
        required: true,
      },
      section: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Section",
        required: true,
      },
      rollNo: {
        type: String,
        required: true
      },
      admissionDate: {
        type: Date,
        default: Date.now,
      },
      status: {
        type: String,
        enum: ["Active", "Inactive"],
        default: "Active",
      },
      contactDetails: {
        mobileNumber: {
          type: String,
          // required: true,
        },
        countryCode: { type: String, default: "" },
        alternatePhone: { type: String, default: "" },
        email: String,
      },
      address: {
        type: String
      },
      image: {
        type: String,
        url: String,
      },
      password: {
        type: String,
        required: true,
      },
      fees: {
        required: true,
        type: String,
        enum: ["Paid", "Due"],
        default: "Paid"
      }
    },
    parent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Parent"
    },

    /** Admin SIS / StudentProfile — used for teacher health & emergency display */
    emergencyContact: {
      name: { type: String, default: "" },
      relation: { type: String, default: "" },
      phone: { type: String, default: "" },
    },

    /** Admin SIS / StudentProfile — Earlier Academic Information card */
    earlierAcademic: {
      schoolName: { type: String, default: "" },
      board: { type: String, default: "" },
      lastClass: { type: String, default: "" },
      academicYear: { type: String, default: "" },
    },

    /** Admin SIS / StudentProfile — Contact Information address parts */
    contactInfo: {
      street: { type: String, default: "" },
      city: { type: String, default: "" },
      state: { type: String, default: "" },
      zipCode: { type: String, default: "" },
    },

    //Curriculum
    curriculum: {
      academicYear: {
        type: String
      },
      admissionType: {
        type: String
      }
    },
    // curriculum: { // future 
    //   type: mongoose.Schema.Types.ObjectId,
    //   ref: "Curriculum",
    // },
    //Assignments
    assignments: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Assignment",
    },
    //exams & reports
    exams: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Exam",
    },
    reports: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Exam",
    },
    health: {
      height: Number,
      weight: Number,
      bloodGroup: String, // Overrides personalInfo if needed, or syncs
      allergies: { type: String, default: "None" },
      chronic: { type: String, default: "None" },
      medication: { type: String, default: "None" },
      vaccination: { type: String, default: "Up to Date" },
      notes: { type: String, default: "" },
      lastReportDate: { type: String, default: "" },
      parentVisible: {
        type: String,
        enum: ["Yes", "No"],
        default: "Yes",
      },
      teacherGeneralHealth: { type: String, default: "" },
      teacherFollowUp: { type: String, default: "" },
      history: [
        {
          date: String,
          issue: String,
          action: String,
          updateType: { type: String, default: "" },
          updatedBy: { type: String, default: "" },
        },
      ],
      campReport: {
        bp: { type: String, default: "" },
        hb: { type: String, default: "" },
        eye: { type: String, default: "" },
        dental: { type: String, default: "" },
        notes: { type: String, default: "" },
      },
    },
    documents: [
      {
        name: String,
        path: String,
        size: Number,
        uploadedAt: { type: Date, default: Date.now }
      }
    ],
    /** Reference to the admission application this student was created from */
    admissionApplicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AdmissionApplication",
      index: true,
    },
  },
  { timestamps: true }
);

// Compound unique index ensuring roll number uniqueness within a specific Class + Section per school
StudentSchema.index(
  {
    schoolId: 1,
    "personalInfo.class": 1,
    "personalInfo.section": 1,
    "personalInfo.rollNo": 1,
  },
  {
    unique: true,
    background: true,
  }
);

StudentSchema.index(
  { schoolId: 1, "personalInfo.username": 1 },
  { unique: true, sparse: true, background: true }
);

StudentSchema.index(
  { schoolId: 1, "personalInfo.stdId": 1 },
  { unique: true, sparse: true, background: true }
);

// A compound sparse index still indexes { schoolId, admissionApplicationId: null } whenever schoolId is present,
// which blocks creating more than one SIS student per school. Use a partial filter on ObjectId instead.
StudentSchema.index(
  { schoolId: 1, admissionApplicationId: 1 },
  {
    unique: true,
    partialFilterExpression: { admissionApplicationId: { $type: "objectId" } },
    background: true,
  }
);

const Student = mongoose.model("Student", StudentSchema);

let indexRepairPromise = null;
Student.ensurePartialAdmissionIndex = async () => {
  if (mongoose.connection.readyState !== 1) return;
  if (!indexRepairPromise) {
    indexRepairPromise = (async () => {
      try {
        const indexes = await Student.collection.indexes();
        const badCompound = indexes.find(
          (idx) => idx.name === "schoolId_1_admissionApplicationId_1" && !idx.partialFilterExpression
        );
        const badSingle = indexes.find(
          (idx) => idx.name === "admissionApplicationId_1" && idx.unique
        );
        if (badCompound) {
          await Student.collection.dropIndex("schoolId_1_admissionApplicationId_1").catch(() => {});
        }
        if (badSingle) {
          await Student.collection.dropIndex("admissionApplicationId_1").catch(() => {});
        }
        if (badCompound || badSingle) {
          await Student.syncIndexes();
        }
      } catch (_) {
        // Collection may not exist yet; Mongoose will create the new partial index on first write.
      }
    })();
  }
  return indexRepairPromise;
};

if (mongoose.connection.readyState === 1) {
  Student.ensurePartialAdmissionIndex().catch(() => {});
} else {
  mongoose.connection.once("open", () => {
    Student.ensurePartialAdmissionIndex().catch(() => {});
  });
}

module.exports = Student;


