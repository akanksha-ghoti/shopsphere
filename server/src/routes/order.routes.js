const express = require('express');
const { z } = require('zod');

const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { cancelOrder, getOrder, getOrderHistory } = require('../controllers/order.controller');

const orderStatuses = ['pending', 'placed', 'confirmed', 'shipped', 'delivered', 'cancelled'];

const orderHistoryQuerySchema = z.object({
  query: z
    .object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(10),
      status: z.enum(orderStatuses).optional(),
    })
    .strict(),
});

const orderParamsSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid order ID'),
  }),
});

const router = express.Router();

router.get('/', auth, validate(orderHistoryQuerySchema), getOrderHistory);
router.post('/:id/cancel', auth, validate(orderParamsSchema), cancelOrder);
router.get('/:id', auth, validate(orderParamsSchema), getOrder);

module.exports = router;
