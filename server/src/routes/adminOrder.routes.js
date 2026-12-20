const express = require('express');

const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const { getAdminOrders, updateAdminOrderStatus } = require('../controllers/adminOrder.controller');
const { adminOrderListSchema } = require('../validators/adminOrder.validator');
const { adminOrderStatusSchema } = require('../validators/adminOrderStatus.validator');

const router = express.Router();

router.use(auth, requireRole('admin'));
router.get('/', validate(adminOrderListSchema), getAdminOrders);
router.patch('/:id/status', validate(adminOrderStatusSchema), updateAdminOrderStatus);

module.exports = router;
