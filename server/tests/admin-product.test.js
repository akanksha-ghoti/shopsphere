jest.mock('../src/models/Product', () => ({
  find: jest.fn(),
  findOneAndUpdate: jest.fn(),
  exists: jest.fn(),
  updateMany: jest.fn(),
  countDocuments: jest.fn(),
}));

jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const Product = require('../src/models/Product');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const productA = '0123456789abcdef01234567';
const productB = '1123456789abcdef01234567';
const adminAuthorization = 'Bearer verified-admin-token';

describe('Admin product API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({ uid: 'trusted-admin-uid', admin: true });
    Product.exists.mockResolvedValue({ _id: productA });
  });

  it.each([
    ['GET', '/api/admin/products'],
    ['PATCH', '/api/admin/products/bulk-status'],
    ['PATCH', `/api/admin/products/${productA}/status`],
    ['DELETE', `/api/admin/products/${productA}`],
  ])('requires authentication for %s %s', async (method, path) => {
    const response = await request(app)[method.toLowerCase()](path);

    expect(response.status).toBe(401);
  });

  it('rejects authenticated non-admins on every admin endpoint', async () => {
    verifyIdToken.mockResolvedValue({ uid: 'customer-uid' });
    const endpoints = [
      request(app).get('/api/admin/products'),
      request(app)
        .patch('/api/admin/products/bulk-status')
        .send({
          productIds: [productA],
          isActive: false,
        }),
      request(app).patch(`/api/admin/products/${productA}/status`).send({
        isActive: false,
      }),
      request(app).delete(`/api/admin/products/${productA}`),
    ];

    const responses = await Promise.all(
      endpoints.map((endpoint) => endpoint.set('Authorization', 'Bearer customer-token')),
    );

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
  });

  it('activates or deactivates an individual non-deleted product with server-derived audit data', async () => {
    const product = { _id: productA, isActive: false };
    Product.findOneAndUpdate.mockResolvedValue(product);

    const response = await request(app)
      .patch(`/api/admin/products/${productA}/status`)
      .set('Authorization', adminAuthorization)
      .send({ isActive: false, updatedBy: 'attacker' });

    expect(response.status).toBe(400);

    const validResponse = await request(app)
      .patch(`/api/admin/products/${productA}/status`)
      .set('Authorization', adminAuthorization)
      .send({ isActive: false });

    expect(validResponse.status).toBe(200);
    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: productA, isDeleted: { $ne: true } },
      { $set: { isActive: false, updatedBy: 'trusted-admin-uid' } },
      { new: true, runValidators: true },
    );
    expect(validResponse.body.data.isActive).toBe(false);
  });

  it('validates product IDs and rejects status changes to deleted products', async () => {
    const invalid = await request(app)
      .patch('/api/admin/products/not-an-id/status')
      .set('Authorization', adminAuthorization)
      .send({ isActive: true });
    expect(invalid.status).toBe(400);

    Product.findOneAndUpdate.mockResolvedValueOnce(null);
    Product.exists.mockResolvedValueOnce({ _id: productA, isDeleted: true });
    const deleted = await request(app)
      .patch(`/api/admin/products/${productA}/status`)
      .set('Authorization', adminAuthorization)
      .send({ isActive: true });

    expect(deleted.status).toBe(409);
    expect(deleted.body.message).toMatch(/deleted products/i);
  });

  it('bulk-updates only non-deleted products and records the verified admin', async () => {
    Product.find.mockReturnValue({
      select: jest.fn().mockResolvedValue([
        { _id: productA, isDeleted: false },
        { _id: productB, isDeleted: true },
      ]),
    });
    Product.updateMany.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });

    const response = await request(app)
      .patch('/api/admin/products/bulk-status')
      .set('Authorization', adminAuthorization)
      .send({
        productIds: [productA, productB, '2123456789abcdef01234567'],
        isActive: false,
      });

    expect(response.status).toBe(200);
    expect(Product.updateMany).toHaveBeenCalledWith(
      {
        _id: { $in: [productA] },
        isDeleted: { $ne: true },
      },
      { $set: { isActive: false, updatedBy: 'trusted-admin-uid' } },
    );
    expect(response.body.data).toMatchObject({
      requestedCount: 3,
      matchedCount: 1,
      modifiedCount: 1,
      skippedProductIds: [productB, '2123456789abcdef01234567'],
    });
  });

  it('rejects malformed or duplicate bulk product IDs', async () => {
    const malformed = await request(app)
      .patch('/api/admin/products/bulk-status')
      .set('Authorization', adminAuthorization)
      .send({ productIds: ['invalid'], isActive: true });
    const duplicate = await request(app)
      .patch('/api/admin/products/bulk-status')
      .set('Authorization', adminAuthorization)
      .send({ productIds: [productA, productA], isActive: true });

    expect(malformed.status).toBe(400);
    expect(duplicate.status).toBe(400);
    expect(Product.updateMany).not.toHaveBeenCalled();
  });

  it('soft-deletes without removing the record and stores the verified admin UID', async () => {
    const product = { _id: productA, isActive: false, isDeleted: true };
    Product.findOneAndUpdate.mockResolvedValue(product);

    const response = await request(app)
      .delete(`/api/admin/products/${productA}`)
      .set('Authorization', adminAuthorization);

    expect(response.status).toBe(200);
    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: productA, isDeleted: { $ne: true } },
      {
        $set: {
          isActive: false,
          isDeleted: true,
          updatedBy: 'trusted-admin-uid',
        },
      },
      { new: true, runValidators: true },
    );
    expect(response.body.data.isDeleted).toBe(true);
  });

  it('excludes deleted products from the admin list by default', async () => {
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([]),
    };
    Product.find.mockReturnValue(query);
    Product.countDocuments.mockResolvedValue(0);

    const response = await request(app)
      .get('/api/admin/products?page=2&limit=5&isActive=false')
      .set('Authorization', adminAuthorization);

    expect(response.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith({
      isDeleted: { $ne: true },
      isActive: false,
    });
    expect(response.body.pagination).toEqual({
      total: 0,
      page: 2,
      limit: 5,
      totalPages: 0,
    });
  });
});
