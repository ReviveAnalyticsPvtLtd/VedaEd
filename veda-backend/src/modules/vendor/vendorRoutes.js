const express = require("express");
const controller = require("./vendorController");
const { rateLimitVendor } = require("./vendorRateLimit");

const router = express.Router();

router.use(rateLimitVendor({ windowMs: 60 * 1000, max: 120 }));

router.use((req, res, next) => {
  if (req.method !== "GET") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }
  next();
});

router.get("/overview", controller.getOverview);
router.get("/schools", controller.listSchools);
router.get("/schools/:schoolId", controller.getSchoolDetail);
router.get("/usage", controller.getUsage);
router.get("/audit-logs", controller.getAuditLogs);

module.exports = router;
