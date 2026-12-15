jest.mock('../src/models/Order', () => {
  const Order = jest.fn().mockImplementation(function Order(data) {
    Object.assign(this, data);
    this._id = 'fedcba9876543210fedcba98';
    this.save = jest.fn().mockResolvedValue(this);
  });
  Order.findOne = jest.fn();
  return Order;
});

jest.mock('../src/models/Payment', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/models/CheckoutSession', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/models/Cart', () => ({
  updateOne: jest.fn(),
}));

jest.mock('../src/services/inventory.service', () => ({
  deductItems: jest.fn().mockResolvedValue(undefined),
  restoreItems: jest.fn().mockResolvedValue(undefined),
}));

const mongoose = require('mongoose');
const Order = require('../src/models/Order');
const Payment = require('../src/models/Payment');
const CheckoutSession = require('../src/models/CheckoutSession');
const Cart = require('../src/models/Cart');
const inventoryService = require('../src/services/inventory.service');
const orderService = require('../src/services/order.service');

const paymentId = '0123456789abcdef01234567';
const userId = '1123456789abcdef01234567';
const sessionId = '2123456789abcdef01234567';
const productId = '3123456789abcdef01234567';
const addressId = '4123456789abcdef01234567';

function makeCheckout() {
  return {
    _id: sessionId,
    snapshot: {
      address: {
        id: addressId,
        name: 'Test Recipient',
        phone: '9876543210',
        street: '1 Market Road',
        addressLine2: 'Apartment 4',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      items: [
        {
          product: { id: productId, name: 'Everyday Jacket' },
          variant: {
            id: '5123456789abcdef01234567',
            size: 'M',
            color: 'Navy',
            sku: 'JACKET-M-NAVY',
          },
          unitPrice: 1250,
          quantity: 2,
        },
      ],
      grandTotal: 3095,
      currency: 'INR',
    },
  };
}

function makePayment(overrides = {}) {
  return {
    _id: paymentId,
    user: userId,
    checkoutSession: sessionId,
    provider: 'razorpay',
    providerPaymentReference: 'pay_verified123',
    amount: 3095,
    currency: 'INR',
    status: 'success',
    ...overrides,
  };
}

describe('Order service', () => {
  let databaseSession;

  beforeEach(() => {
    jest.clearAllMocks();
    databaseSession = {
      withTransaction: jest.fn(async (callback) => callback()),
      endSession: jest.fn().mockResolvedValue(undefined),
    };
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(databaseSession);
    Order.findOne.mockResolvedValue(null);
    Payment.findOne.mockResolvedValue(makePayment());
    CheckoutSession.findOne.mockResolvedValue(makeCheckout());
    Cart.updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a confirmed order from a verified payment and signed-session snapshot', async () => {
    const result = await orderService.createOrderForPayment(paymentId);
    const createdOrder = Order.mock.instances[0];

    expect(Payment.findOne).toHaveBeenCalledWith({ _id: paymentId });
    expect(CheckoutSession.findOne).toHaveBeenCalledWith({
      _id: sessionId,
      user: userId,
    });
    expect(createdOrder).toMatchObject({
      orderNumber: expect.stringMatching(/^SS-\d{8}-[A-F\d]{10}$/),
      user: userId,
      payment: paymentId,
      checkoutSession: sessionId,
      items: [
        {
          product: productId,
          name: 'Everyday Jacket',
          price: 1250,
          sku: 'JACKET-M-NAVY',
          variant: {
            id: '5123456789abcdef01234567',
            size: 'M',
            color: 'Navy',
            sku: 'JACKET-M-NAVY',
          },
          quantity: 2,
        },
      ],
      deliveryAddress: {
        addressId,
        name: 'Test Recipient',
        phone: '9876543210',
        street: '1 Market Road',
        addressLine2: 'Apartment 4',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411001',
      },
      totalAmount: 3095,
      status: 'confirmed',
    });
    expect(createdOrder.save).toHaveBeenCalledWith({ session: databaseSession });
    expect(inventoryService.deductItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          product: productId,
          variant: expect.objectContaining({ id: '5123456789abcdef01234567' }),
          quantity: 2,
        }),
      ]),
      { session: databaseSession },
    );
    expect(Cart.updateOne).toHaveBeenCalledWith(
      { user: userId },
      { $set: { items: [] } },
      { session: databaseSession },
    );
    expect(result).toBe(createdOrder);
    expect(databaseSession.endSession).toHaveBeenCalled();
  });

  it('rejects missing and unverified payments before creating an order', async () => {
    Payment.findOne.mockResolvedValueOnce(null);
    await expect(orderService.createOrderForPayment(paymentId)).rejects.toMatchObject({
      statusCode: 404,
      code: 'PAYMENT_NOT_FOUND',
    });

    Payment.findOne.mockResolvedValueOnce(makePayment({ status: 'pending' }));
    await expect(orderService.createOrderForPayment(paymentId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'PAYMENT_NOT_VERIFIED',
    });
    expect(Order).not.toHaveBeenCalled();
  });

  it('returns the existing order for a payment without creating a duplicate', async () => {
    const existingOrder = { _id: 'existing-order', payment: paymentId };
    Order.findOne.mockResolvedValue(existingOrder);

    await expect(orderService.createOrderForPayment(paymentId)).resolves.toBe(existingOrder);
    expect(mongoose.startSession).not.toHaveBeenCalled();
    expect(Payment.findOne).not.toHaveBeenCalled();
    expect(Order).not.toHaveBeenCalled();
    expect(Cart.updateOne).toHaveBeenCalledWith(
      { user: existingOrder.user },
      { $set: { items: [] } },
      undefined,
    );
  });

  it('recovers concurrent duplicate-payment inserts through the unique payment index', async () => {
    const existingOrder = { _id: 'concurrent-order', payment: paymentId };
    Order.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingOrder);
    Order.mockImplementationOnce(function DuplicateOrder(data) {
      Object.assign(this, data);
      this.save = jest.fn().mockRejectedValue(
        Object.assign(new Error('duplicate key'), {
          code: 11000,
          keyPattern: { payment: 1 },
        }),
      );
    });

    await expect(orderService.createOrderForPayment(paymentId)).resolves.toBe(existingOrder);
    expect(Order).toHaveBeenCalledTimes(1);
  });

  it('falls back to a safe non-transactional insert on standalone MongoDB', async () => {
    databaseSession.withTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Transaction numbers are only allowed on a replica set member'), {
        code: 20,
        codeName: 'IllegalOperation',
      }),
    );

    const result = await orderService.createOrderForPayment(paymentId);

    expect(result).toBe(Order.mock.instances[0]);
    expect(result.save).toHaveBeenCalledWith(undefined);
    expect(databaseSession.endSession).toHaveBeenCalled();
    expect(Order.findOne).toHaveBeenCalledTimes(2);
  });

  it('restores reserved stock if order persistence fails without transactions', async () => {
    databaseSession.withTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Transaction numbers are only allowed on a replica set member'), {
        code: 20,
        codeName: 'IllegalOperation',
      }),
    );
    Order.mockImplementationOnce(function FailedOrder(data) {
      Object.assign(this, data);
      this._id = 'fedcba9876543210fedcba98';
      this.save = jest.fn().mockRejectedValue(new Error('Order write failed'));
    });
    Order.findOne.mockResolvedValue(null);

    await expect(orderService.createOrderForPayment(paymentId)).rejects.toThrow(
      'Order write failed',
    );
    expect(inventoryService.deductItems).toHaveBeenCalledWith(expect.any(Array), {
      session: undefined,
    });
    expect(inventoryService.restoreItems).toHaveBeenCalledWith(expect.any(Array));
    expect(Cart.updateOne).not.toHaveBeenCalled();
  });

  it('keeps a completed order and stock reservation if cart clearing fails, then retries clearing idempotently', async () => {
    databaseSession.withTransaction.mockRejectedValueOnce(
      Object.assign(new Error('Transaction numbers are only allowed on a replica set member'), {
        code: 20,
        codeName: 'IllegalOperation',
      }),
    );
    const savedOrder = {
      _id: 'fedcba9876543210fedcba98',
      payment: paymentId,
      user: userId,
    };
    Order.mockImplementationOnce(function SavedOrder(data) {
      Object.assign(this, data);
      this._id = savedOrder._id;
      this.save = jest.fn().mockResolvedValue(this);
    });
    Order.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(savedOrder);
    Cart.updateOne
      .mockRejectedValueOnce(new Error('Cart write unavailable'))
      .mockResolvedValueOnce({ modifiedCount: 1 });

    await expect(orderService.createOrderForPayment(paymentId)).rejects.toThrow(
      'Cart write unavailable',
    );
    await expect(orderService.createOrderForPayment(paymentId)).resolves.toBe(savedOrder);

    expect(inventoryService.deductItems).toHaveBeenCalledTimes(1);
    expect(inventoryService.restoreItems).not.toHaveBeenCalled();
    expect(Cart.updateOne).toHaveBeenCalledTimes(2);
  });

  it('rejects a checkout/payment amount mismatch and invalid payment IDs', async () => {
    CheckoutSession.findOne.mockResolvedValueOnce({
      ...makeCheckout(),
      snapshot: { ...makeCheckout().snapshot, grandTotal: 10 },
    });
    await expect(orderService.createOrderForPayment(paymentId)).rejects.toMatchObject({
      statusCode: 409,
      code: 'PAYMENT_AMOUNT_MISMATCH',
    });

    await expect(orderService.createOrderForPayment('not-an-id')).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_ID',
    });
  });

  it('generates readable date-prefixed order numbers', () => {
    expect(orderService.generateOrderNumber(new Date('2026-12-15T10:00:00.000Z'))).toMatch(
      /^SS-20261215-[A-F\d]{10}$/,
    );
  });
});
