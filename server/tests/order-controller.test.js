jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/models/User', () => ({
  findOne: jest.fn(),
}));

jest.mock('../src/models/Order', () => ({
  findById: jest.fn(),
}));

jest.mock('../src/services/order.service', () => ({
  cancelOrder: jest.fn(),
  getOrderHistory: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const User = require('../src/models/User');
const Order = require('../src/models/Order');
const orderService = require('../src/services/order.service');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const ownerId = '0123456789abcdef01234567';
const anotherUserId = '1123456789abcdef01234567';
const orderId = '2123456789abcdef01234567';
const authorization = 'Bearer order-test-token';

function makeOrder(user = ownerId) {
  return {
    orderNumber: 'SS-20261215-A1B2C3D4E5',
    user,
    items: [
      {
        product: '3123456789abcdef01234567',
        name: 'Everyday Jacket',
        price: 1250,
        sku: 'JACKET-M-NAVY',
        quantity: 2,
      },
    ],
    deliveryAddress: {
      name: 'Test Recipient',
      phone: '9876543210',
      street: '1 Market Road',
      city: 'Pune',
      state: 'Maharashtra',
      pincode: '411001',
    },
    totalAmount: 2500,
    status: 'confirmed',
    createdAt: new Date('2026-12-15T00:00:00.000Z'),
    payment: 'secret-payment-reference',
  };
}

describe('Order detail API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({
      uid: 'order-test-user',
      email: 'customer@example.com',
    });
    User.findOne.mockResolvedValue({ _id: ownerId });
    Order.findById.mockImplementation(() => ({
      select: jest.fn().mockResolvedValue(makeOrder()),
    }));
  });

  it('returns order snapshots only to the authenticated owner and omits payment data', async () => {
    const response = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', authorization);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        orderNumber: 'SS-20261215-A1B2C3D4E5',
        items: [{ name: 'Everyday Jacket', price: 1250, sku: 'JACKET-M-NAVY', quantity: 2 }],
        deliveryAddress: { name: 'Test Recipient', pincode: '411001' },
        totalAmount: 2500,
        status: 'confirmed',
      },
    });
    expect(response.body.data).not.toHaveProperty('payment');
    expect(Order.findById).toHaveBeenCalledWith(orderId);
    expect(User.findOne).toHaveBeenCalledWith({ email: 'customer@example.com' });
  });

  it('returns 404 when the requested order does not exist', async () => {
    Order.findById.mockImplementation(() => ({
      select: jest.fn().mockResolvedValue(null),
    }));

    const response = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', authorization);

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ success: false, message: 'Order not found' });
  });

  it('returns 403 when a different authenticated user requests the order', async () => {
    Order.findById.mockImplementation(() => ({
      select: jest.fn().mockResolvedValue(makeOrder(anotherUserId)),
    }));

    const response = await request(app)
      .get(`/api/orders/${orderId}`)
      .set('Authorization', authorization);

    expect(response.status).toBe(403);
    expect(response.body).toMatchObject({
      success: false,
      message: 'You are not allowed to access this order',
    });
  });

  it('requires authentication and rejects malformed order IDs', async () => {
    const unauthorized = await request(app).get(`/api/orders/${orderId}`);
    const invalid = await request(app)
      .get('/api/orders/not-an-id')
      .set('Authorization', authorization);

    expect(unauthorized.status).toBe(401);
    expect(invalid.status).toBe(400);
    expect(Order.findById).not.toHaveBeenCalled();
  });

  it('cancels an order using the authenticated profile and returns safe order details', async () => {
    orderService.cancelOrder.mockResolvedValue({
      _id: orderId,
      orderNumber: 'SS-20261215-A1B2C3D4E5',
      status: 'cancelled',
    });

    const response = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', authorization)
      .send({ userId: anotherUserId });

    expect(response.status).toBe(200);
    expect(orderService.cancelOrder).toHaveBeenCalledWith(ownerId, orderId);
    expect(response.body).toMatchObject({
      success: true,
      data: {
        orderId,
        orderNumber: 'SS-20261215-A1B2C3D4E5',
        status: 'cancelled',
      },
    });
    expect(response.body.data).not.toHaveProperty('payment');
  });

  it('requires authentication before accepting cancellation requests', async () => {
    const response = await request(app).post(`/api/orders/${orderId}/cancel`);

    expect(response.status).toBe(401);
    expect(orderService.cancelOrder).not.toHaveBeenCalled();
  });
});
