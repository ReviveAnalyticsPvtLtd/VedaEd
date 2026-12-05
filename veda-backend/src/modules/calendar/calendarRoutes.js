const express = require('express');
const router = express.Router();
const calendarController = require('./calendarController');

const eventTypeController = require('./eventTypeController');
const authMiddleware = require('../../middleware/authMiddleware');
const requireSchoolContext = require('../../middleware/requireSchoolContext');
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require('../../middleware/permissionMiddleware');

// Calendar events and event types are school-owned. requireSchoolContext must
// follow authMiddleware: it rejects accounts with no resolvable school and
// strips any client-supplied schoolId before the controllers run.
router.use(authMiddleware);
router.use(requireSchoolContext);
router.use(requireModuleEntitlement('calendar'));

// Routes for Events
router.post('/events', requireModulePermission('calendar', 'create'), calendarController.createEvent);
router.get('/events', calendarController.getEvents);
// router.get('/events/:id', calendarController.getEventById); // To implement if needed
router.put('/events/:id', requireModulePermission('calendar', 'edit'), calendarController.updateEvent);
router.delete('/events/:id', requireModulePermission('calendar', 'delete'), calendarController.deleteEvent);

// Routes for Event Types
router.post('/event-types', requireModulePermission('calendar', 'create'), eventTypeController.createEventType);
router.get('/event-types', eventTypeController.getEventTypes);

// Routes for Academic Year
router.get('/academic-year', calendarController.getAcademicYear);
router.post('/academic-year', requireModulePermission('calendar', 'edit'), calendarController.saveAcademicYear);

// Seed defaults
eventTypeController.seedDefaultTypes();

module.exports = router;
