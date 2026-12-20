const mongoose = require('mongoose');

const ORDER_STATUSES = [
  'pending',
  'placed',
  'confirmed',
  'shipped',
  'delivered',
  'cancelling',
  'cancelled',
];

const deliveryAddressSchema = new mongoose.Schema(
  {
    addressId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    street: { type: String, required: true, trim: true },
    addressLine2: { type: String, trim: true, default: null },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const shipmentDetailsSchema = new mongoose.Schema(
  {
    courierName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    trackingNumber: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
  },
  { _id: false },
);

const statusHistorySchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
    },
    newStatus: {
      type: String,
      enum: ORDER_STATUSES,
      required: true,
    },
    changedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    changedBy: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { _id: false },
);

const orderVariantSchema = new mongoose.Schema(
  {
    id: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    size: { type: String, trim: true, default: null },
    color: { type: String, trim: true, default: null },
    sku: { type: String, trim: true, default: null },
  },
  { _id: false },
);

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    sku: {
      type: String,
      trim: true,
      default: null,
    },
    variant: {
      type: orderVariantSchema,
      default: null,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be an integer',
      },
    },
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      immutable: true,
      trim: true,
      match: /^SS-\d{8}-[A-F\d]{10}$/,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      immutable: true,
    },
    checkoutSession: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      immutable: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (items) => items.length > 0,
        message: 'An order must contain at least one item',
      },
    },
    deliveryAddress: {
      type: deliveryAddressSchema,
      required: true,
      immutable: true,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'pending',
    },
    shipmentDetails: {
      type: shipmentDetailsSchema,
      default: null,
    },
    statusHistory: {
      type: [statusHistorySchema],
      default: [],
    },
    cancellationPreviousStatus: {
      type: String,
      enum: ['placed', 'confirmed'],
      select: false,
    },
    coupon: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Coupon',
      default: null,
    },
  },
  { timestamps: true },
);

orderSchema.index(
  { orderNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { orderNumber: { $type: 'string' } },
    name: 'order_number_unique',
  },
);
orderSchema.index(
  { payment: 1 },
  {
    unique: true,
    partialFilterExpression: { payment: { $type: 'objectId' } },
    name: 'order_payment_unique',
  },
);

module.exports = mongoose.model('Order', orderSchema);
