const express = require('express');
const { z } = require('zod');

const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { createPayment } = require('../controllers/payment.controller');

const createPaymentSchema = z.object({
  body: z
    .object({
      checkoutSessionId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid checkout session ID'),
    })
    .strict(),
});

const router = express.Router();

router.use(auth);
router.post('/create', validate(createPaymentSchema), createPayment);

module.exports = router;
