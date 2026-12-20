jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/Order', () => ({
  find: jest.fn(),
  countDocuments: jest.fn(),
  findById: jest.fn(),
  findOneAndUpdate: jest.fn(),
  exists: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const Order = require('../src/models/Order');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const orderId = '0123456789abcdef01234567';
const adminAuthorization = 'Bearer verified-admin-token';

describe('Admin order status API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({ uid: 'trusted-admin-uid', admin: true });
    Order.findById.mockResolvedValue({
      _id: orderId,
      orderNumber: 'SS-20261220-A1B2C3D4E5',
      status: 'placed',
    });
    Order.findOneAndUpdate.mockImplementation((_filter, update) =>
      Promise.resolve({
        _id: orderId,
        orderNumber: 'SS-20261220-A1B2C3D4E5',
        status: update.$set.status,
        shipmentDetails: update.$set.shipmentDetails ?? null,
        statusHistory: [update.$push.statusHistory],
      }),
    );
    Order.exists.mockResolvedValue({ _id: orderId });
  });

  it('updates a valid status transition and records admin history', async () => {
    const response = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'confirmed' });

    expect(response.status).toBe(200);
    expect(Order.findById).toHaveBeenCalledWith(orderId);
    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: orderId, status: 'placed' },
      {
        $set: { status: 'confirmed' },
        $push: {
          statusHistory: expect.objectContaining({
            previousStatus: 'placed',
            newStatus: 'confirmed',
            changedBy: 'trusted-admin-uid',
            changedAt: expect.any(Date),
          }),
        },
      },
      { new: true, runValidators: true },
    );
    expect(response.body.data).toMatchObject({
      orderId,
      orderNumber: 'SS-20261220-A1B2C3D4E5',
      status: 'confirmed',
      statusHistory: [
        {
          previousStatus: 'placed',
          newStatus: 'confirmed',
          changedBy: 'trusted-admin-uid',
        },
      ],
    });
    expect(response.body.data).not.toHaveProperty('payment');
  });

  it('requires courier and tracking details for shipment and saves them with history', async () => {
    Order.findById.mockResolvedValueOnce({
      _id: orderId,
      status: 'confirmed',
    });
    const missingShipment = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'shipped' });

    expect(missingShipment.status).toBe(400);
    expect(Order.findById).not.toHaveBeenCalled();

    Order.findById.mockResolvedValue({
      _id: orderId,
      orderNumber: 'SS-20261220-A1B2C3D4E5',
      status: 'confirmed',
    });
    const response = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({
        status: 'shipped',
        courierName: '  Parcel Service ',
        trackingNumber: ' TRACK-123 ',
      });

    expect(response.status).toBe(200);
    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: orderId, status: 'confirmed' },
      {
        $set: {
          status: 'shipped',
          shipmentDetails: {
            courierName: 'Parcel Service',
            trackingNumber: 'TRACK-123',
          },
        },
        $push: {
          statusHistory: expect.objectContaining({
            previousStatus: 'confirmed',
            newStatus: 'shipped',
            changedBy: 'trusted-admin-uid',
          }),
        },
      },
      { new: true, runValidators: true },
    );
    expect(response.body.data.shipmentDetails).toEqual({
      courierName: 'Parcel Service',
      trackingNumber: 'TRACK-123',
    });
  });

  it('rejects invalid transitions and preserves the cancellation inventory flow', async () => {
    Order.findById.mockResolvedValueOnce({ _id: orderId, status: 'delivered' });
    const invalidTransition = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'confirmed' });

    Order.findById.mockResolvedValueOnce({ _id: orderId, status: 'placed' });
    const directCancellation = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'cancelled' });

    expect(invalidTransition.status).toBe(409);
    expect(directCancellation.status).toBe(409);
    expect(Order.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('returns not found, validates order IDs, and handles concurrent status changes', async () => {
    const invalidId = await request(app)
      .patch('/api/admin/orders/not-an-id/status')
      .set('Authorization', adminAuthorization)
      .send({ status: 'confirmed' });
    Order.findById.mockResolvedValueOnce(null);
    const missing = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'confirmed' });

    Order.findById.mockResolvedValueOnce({ _id: orderId, status: 'placed' });
    Order.findOneAndUpdate.mockResolvedValueOnce(null);
    Order.exists.mockResolvedValueOnce({ _id: orderId });
    const concurrent = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', adminAuthorization)
      .send({ status: 'confirmed' });

    expect(invalidId.status).toBe(400);
    expect(missing.status).toBe(404);
    expect(concurrent.status).toBe(409);
  });

  it('requires an authenticated administrator', async () => {
    const unauthenticated = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .send({ status: 'confirmed' });
    verifyIdToken.mockResolvedValue({ uid: 'customer-user' });
    const customer = await request(app)
      .patch(`/api/admin/orders/${orderId}/status`)
      .set('Authorization', 'Bearer verified-customer-token')
      .send({ status: 'confirmed' });

    expect(unauthenticated.status).toBe(401);
    expect(customer.status).toBe(403);
    expect(Order.findById).not.toHaveBeenCalled();
  });
});
