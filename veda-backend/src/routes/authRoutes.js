const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');

router.post('/check-user', authController.checkUser);
router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);
router.post('/change-password', authMiddleware, authController.changePassword);
router.get('/entitlements', authMiddleware, authController.getMyEntitlements);
router.get('/access-revision', authMiddleware, authController.getAccessRevision);

module.exports = router;
