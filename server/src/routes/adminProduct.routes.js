const express = require('express');

const auth = require('../middleware/auth');
const requireRole = require('../middleware/requireRole');
const validate = require('../middleware/validate');
const {
  bulkUpdateProductStatus,
  getAdminProducts,
  softDeleteProduct,
  updateProductStatus,
} = require('../controllers/adminProduct.controller');
const {
  adminProductListSchema,
  bulkProductStatusSchema,
  productParamsSchema,
  productStatusSchema,
} = require('../validators/adminProduct.validator');

const router = express.Router();

router.use(auth, requireRole('admin'));

router.get('/', validate(adminProductListSchema), getAdminProducts);
router.patch('/bulk-status', validate(bulkProductStatusSchema), bulkUpdateProductStatus);
router.patch('/:id/status', validate(productStatusSchema), updateProductStatus);
router.delete('/:id', validate(productParamsSchema), softDeleteProduct);

module.exports = router;
