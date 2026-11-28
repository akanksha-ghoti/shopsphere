const mongoose = require('mongoose');
const Payment = require('../src/models/Payment');

describe('Payment model', () => {
  it('validates a sandbox payment linked to a user and checkout session', async () => {
    const payment = new Payment({
      user: new mongoose.Types.ObjectId(),
      checkoutSession: new mongoose.Types.ObjectId(),
      provider: 'razorpay',
      providerReference: 'order_test123',
      amount: 123.45,
      currency: 'INR',
      status: 'pending',
    });

    await expect(payment.validate()).resolves.toBeUndefined();
  });

  it('requires user, checkout session, provider and amount', async () => {
    const payment = new Payment({});

    await expect(payment.validate()).rejects.toMatchObject({
      errors: expect.objectContaining({
        user: expect.anything(),
        checkoutSession: expect.anything(),
        provider: expect.anything(),
        amount: expect.anything(),
      }),
    });
  });

  it('enforces one payment per checkout session and a unique provider reference', () => {
    const indexes = Payment.schema.indexes();

    expect(indexes).toContainEqual([{ checkoutSession: 1 }, { unique: true }]);
    expect(indexes).toContainEqual([
      { providerReference: 1 },
      expect.objectContaining({
        unique: true,
        partialFilterExpression: { providerReference: { $type: 'string' } },
      }),
    ]);
  });
});
