const express = require('express');
const { z } = require('zod');

const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { getOrder } = require('../controllers/order.controller');

const orderParamsSchema = z.object({
  params: z.object({
    id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid order ID'),
  }),
});

const router = express.Router();

router.get('/:id', auth, validate(orderParamsSchema), getOrder);

module.exports = router;
