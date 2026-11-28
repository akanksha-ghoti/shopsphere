const express = require('express');
const { z } = require('zod');

const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const {
  createPayment,
  handleWebhook,
  verifyPayment,
} = require('../controllers/payment.controller');

const createPaymentSchema = z.object({
  body: z
    .object({
      checkoutSessionId: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid checkout session ID'),
    })
    .strict(),
});

const verifyPaymentSchema = z.object({
  body: z
    .object({
      razorpay_order_id: z.string().regex(/^order_[A-Za-z0-9]+$/, 'Invalid Razorpay order ID'),
      razorpay_payment_id: z.string().regex(/^pay_[A-Za-z0-9]+$/, 'Invalid Razorpay payment ID'),
      razorpay_signature: z.string().regex(/^[a-fA-F0-9]{64}$/, 'Invalid payment signature'),
    })
    .strict(),
});

const router = express.Router();

router.post('/webhook', handleWebhook);
router.post('/create', auth, validate(createPaymentSchema), createPayment);
router.post('/verify', auth, validate(verifyPaymentSchema), verifyPayment);

module.exports = router;
