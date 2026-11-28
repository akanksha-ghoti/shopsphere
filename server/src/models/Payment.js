const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    checkoutSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      unique: true,
    },
    provider: {
      type: String,
      enum: ['razorpay'],
      required: true,
    },
    providerReference: {
      type: String,
      trim: true,
      default: undefined,
    },
    providerPaymentReference: {
      type: String,
      trim: true,
      default: undefined,
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01,
      validate: {
        validator: (amount) =>
          Number.isFinite(amount) && Math.abs(amount * 100 - Math.round(amount * 100)) < 1e-7,
        message: 'Payment amount must have at most two decimal places',
      },
    },
    currency: {
      type: String,
      enum: ['INR'],
      required: true,
      default: 'INR',
    },
    status: {
      type: String,
      enum: ['creating', 'pending', 'success', 'failed', 'refunded'],
      required: true,
      default: 'creating',
    },
    failureCode: {
      type: String,
      enum: ['PROVIDER_ERROR', 'INVALID_PROVIDER_RESPONSE'],
      default: undefined,
      select: false,
    },
    processedWebhookEvents: {
      type: [String],
      default: [],
      select: false,
    },
  },
  { timestamps: true },
);

paymentSchema.index(
  { providerReference: 1 },
  { unique: true, partialFilterExpression: { providerReference: { $type: 'string' } } },
);
paymentSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Payment', paymentSchema);
