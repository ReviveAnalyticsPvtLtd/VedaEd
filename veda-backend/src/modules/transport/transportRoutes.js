const express = require('express');
const router = express.Router();
const transportController = require('./transportControllers');
const imageUpload = require('../../middleware/imageUpload');
const authMiddleware = require('../../middleware/authMiddleware');
const {
  requireModuleEntitlement,
  requireModulePermission,
} = require('../../middleware/permissionMiddleware');

// Vehicles, routes, pickup points, drivers and fee data are all tenant-owned.
router.use(authMiddleware);
router.use(requireModuleEntitlement('transport'));

const canView = requireModulePermission('transport', 'view');
const canCreate = requireModulePermission('transport', 'create');
const canEdit = requireModulePermission('transport', 'edit');
const canDelete = requireModulePermission('transport', 'delete');

// Drivers
router.get('/drivers', canView, transportController.getDrivers);
router.post('/drivers', canCreate, transportController.createDriver);
router.put('/drivers/:id', canEdit, transportController.updateDriver);
router.delete('/drivers/:id', canDelete, transportController.deleteDriver);
router.post('/drivers/upload', canEdit, imageUpload.single('file'), transportController.uploadDriverDocuments);


// Vehicles
router.get('/vehicles', canView, transportController.getVehicles);
router.post('/vehicles', canCreate, transportController.createVehicle);
router.put('/vehicles/:id', canEdit, transportController.updateVehicle);
router.delete('/vehicles/:id', canDelete, transportController.deleteVehicle);

// Routes
router.get('/routes', canView, transportController.getRoutes);
router.post('/routes', canCreate, transportController.createRoute);
router.put('/routes/:id', canEdit, transportController.updateRoute);
router.delete('/routes/:id', canDelete, transportController.deleteRoute);

// Pickup Points
router.get('/pickup-points', canView, transportController.getPickupPoints);
router.post('/pickup-points', canCreate, transportController.createPickupPoint);
router.put('/pickup-points/:id', canEdit, transportController.updatePickupPoint);
router.delete('/pickup-points/:id', canDelete, transportController.deletePickupPoint);

// Assignments
router.get('/assignments', canView, transportController.getAssignments);
router.post('/assignments', canCreate, transportController.createAssignment);
router.put('/assignments/:id', canEdit, transportController.updateAssignment);
router.delete('/assignments/:id', canDelete, transportController.deleteAssignment);

// Route Stops
router.get('/route-stops', canView, transportController.getRouteStops);
router.post('/route-stops', canCreate, transportController.createRouteStop);
router.delete('/route-stops/:id', canDelete, transportController.deleteRouteStop);

// Fleet Management (Dashboard, Maintenance, Documents)
router.get('/maintenance', canView, transportController.getMaintenance);
router.post('/maintenance', canCreate, transportController.createMaintenance);
router.get('/maintenance/:id', canView, transportController.getMaintenanceById);
router.put('/maintenance/:id', canEdit, transportController.updateMaintenance);

router.get('/documents', canView, transportController.getDocuments);
router.post('/documents', canCreate, transportController.createDocument);
router.delete('/documents/:id', canDelete, transportController.deleteDocument);

router.get('/fueling', canView, transportController.getFueling);
router.post('/fueling', canCreate, transportController.createFueling);
router.delete('/fueling/:id', canDelete, transportController.deleteFueling);

router.get('/expenses', canView, transportController.getExpenses);
router.post('/expenses', canCreate, transportController.createExpense);
router.put('/expenses/:id', canEdit, transportController.updateExpense);
router.delete('/expenses/:id', canDelete, transportController.deleteExpense);

router.get('/allocations', canView, transportController.getAllocations);
router.post('/allocations', canCreate, transportController.createAllocation);
router.put('/allocations/:id', canEdit, transportController.updateAllocation);
router.delete('/allocations/:id', canDelete, transportController.deleteAllocation);

router.get('/fleet-stats', canView, transportController.getFleetStats);

// Student Transport (allocation + fees)
router.get('/student-transports', canView, transportController.getAllTransportStudents);
router.post('/student-transports/pay', canEdit, transportController.payStudentTransportFees);

module.exports = router;
