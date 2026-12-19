jest.mock('../src/models/Product', () => ({
  create: jest.fn(),
  countDocuments: jest.fn(),
  find: jest.fn(),
  findOneAndUpdate: jest.fn(),
  findOne: jest.fn(),
  exists: jest.fn(),
  updateMany: jest.fn(),
}));

jest.mock('../src/models/Category', () => ({
  findById: jest.fn(),
}));

jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const categoryId = '0123456789abcdef01234567';
const productId = 'abcdef0123456789abcdef01';
const adminAuthorization = 'Bearer admin-token';
const productInput = {
  name: 'Wireless Mouse',
  description: 'Ergonomic wireless mouse',
  price: 799,
  stock: 25,
  category: categoryId,
};

function makeProduct(overrides = {}) {
  return {
    _id: productId,
    ...productInput,
    slug: 'wireless-mouse',
    isActive: true,
    save: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function mockProductList(products) {
  const limit = jest.fn().mockResolvedValue(products);
  const skip = jest.fn().mockReturnValue({ limit });
  const sort = jest.fn().mockReturnValue({ skip });
  const populate = jest.fn().mockReturnValue({ sort });
  Product.find.mockReturnValue({ populate });

  return { limit, skip, sort, populate };
}

describe('Product API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({ uid: 'admin-user', admin: true });
    Category.findById.mockResolvedValue({ _id: categoryId, isActive: true });
    Product.findOne.mockResolvedValue(null);
  });

  it('creates a product with a unique slug', async () => {
    const product = makeProduct();
    Product.create.mockResolvedValue(product);

    const response = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send({
        ...productInput,
        createdBy: 'forged-creator',
        updatedBy: 'forged-updater',
        isDeleted: true,
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data._id).toBe(productId);
    expect(response.body.data.slug).toBe('wireless-mouse');
    expect(Product.create).toHaveBeenCalledWith({
      ...productInput,
      slug: 'wireless-mouse',
      createdBy: 'admin-user',
      updatedBy: 'admin-user',
    });
  });

  it('uses a suffix when the product slug already exists', async () => {
    Product.findOne.mockResolvedValueOnce({ _id: 'existing-product' }).mockResolvedValueOnce(null);
    Product.create.mockResolvedValue(makeProduct({ slug: 'wireless-mouse-1' }));

    const response = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send(productInput);

    expect(response.status).toBe(201);
    expect(Product.create).toHaveBeenCalledWith({
      ...productInput,
      slug: 'wireless-mouse-1',
      createdBy: 'admin-user',
      updatedBy: 'admin-user',
    });
  });

  it('lists products with pagination metadata', async () => {
    const query = mockProductList([makeProduct()]);
    Product.countDocuments.mockResolvedValue(21);

    const response = await request(app).get('/api/products?page=2&limit=10');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toHaveLength(1);
    expect(response.body.pagination).toEqual({
      total: 21,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(10);
  });

  it('searches products by text', async () => {
    mockProductList([makeProduct()]);
    Product.countDocuments.mockResolvedValue(1);

    const response = await request(app).get('/api/products').query({ search: 'wireless mouse' });

    expect(response.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith({
      isActive: { $ne: false },
      isDeleted: { $ne: true },
      $text: { $search: 'wireless mouse' },
    });
    expect(response.body.success).toBe(true);
  });

  it('supports q while combining text search, category, price, and stock filters', async () => {
    const queryChain = mockProductList([makeProduct()]);
    Product.countDocuments.mockResolvedValue(1);

    const response = await request(app).get('/api/products').query({
      q: 'phone',
      category: categoryId,
      minPrice: 100,
      maxPrice: 500,
      inStock: 'true',
      sort: 'price_asc',
      page: 2,
      limit: 5,
    });

    expect(response.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith(
      expect.objectContaining({
        isActive: { $ne: false },
        isDeleted: { $ne: true },
        $text: { $search: 'phone' },
        category: categoryId,
        price: { $gte: 100, $lte: 500 },
        $or: expect.any(Array),
      }),
    );
    expect(Product.countDocuments).toHaveBeenCalledWith(Product.find.mock.calls[0][0]);
    expect(queryChain.sort).toHaveBeenCalledWith({ price: 1, _id: 1 });
    expect(queryChain.skip).toHaveBeenCalledWith(5);
    expect(queryChain.limit).toHaveBeenCalledWith(5);
  });

  it('accepts inStock=false and sorts by oldest first', async () => {
    const queryChain = mockProductList([]);
    Product.countDocuments.mockResolvedValue(0);

    const response = await request(app)
      .get('/api/products')
      .query({ inStock: 'false', sort: 'oldest' });

    expect(response.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith(
      expect.objectContaining({
        isActive: { $ne: false },
        isDeleted: { $ne: true },
        $or: expect.any(Array),
      }),
    );
    expect(queryChain.sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
  });

  it.each([
    [{ category: 'invalid' }],
    [{ minPrice: 'invalid' }],
    [{ maxPrice: 'Infinity' }],
    [{ minPrice: '200', maxPrice: '100' }],
    [{ inStock: '1' }],
    [{ sort: 'unsupported' }],
    [{ category: [categoryId, categoryId] }],
  ])('rejects invalid product listing queries: %o', async (query) => {
    const response = await request(app).get('/api/products').query(query);

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(Product.find).not.toHaveBeenCalled();
  });

  it('filters products by category', async () => {
    mockProductList([makeProduct()]);
    Product.countDocuments.mockResolvedValue(1);

    const response = await request(app).get('/api/products').query({ category: categoryId });

    expect(response.status).toBe(200);
    expect(Product.find).toHaveBeenCalledWith({
      isActive: { $ne: false },
      isDeleted: { $ne: true },
      category: categoryId,
    });
  });

  it('gets one product and populates its category', async () => {
    const product = makeProduct();
    Product.findOne.mockReturnValue({
      populate: jest.fn().mockResolvedValue(product),
    });

    const response = await request(app).get(`/api/products/${productId}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data._id).toBe(productId);
    expect(Product.findOne).toHaveBeenCalledWith({
      _id: productId,
      isActive: { $ne: false },
      isDeleted: { $ne: true },
    });
  });

  it('hides inactive and soft-deleted products from public product details', async () => {
    Product.findOne.mockReturnValue({
      populate: jest.fn().mockResolvedValue(null),
    });

    const response = await request(app).get(`/api/products/${productId}`);

    expect(response.status).toBe(404);
    expect(response.body.message).toBe('Product not found');
    expect(Product.findOne).toHaveBeenCalledWith({
      _id: productId,
      isActive: { $ne: false },
      isDeleted: { $ne: true },
    });
  });

  it('updates a product', async () => {
    const product = makeProduct();
    Product.findOne.mockResolvedValue(product);

    const response = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', adminAuthorization)
      .send({ price: 699, stock: 18, updatedBy: 'forged-updater' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(product.price).toBe(699);
    expect(product.stock).toBe(18);
    expect(product.updatedBy).toBe('admin-user');
    expect(product.save).toHaveBeenCalled();
  });

  it('soft-deletes a product without physically removing its record', async () => {
    const product = makeProduct();
    Product.findOne.mockResolvedValue(product);

    const response = await request(app)
      .delete(`/api/products/${productId}`)
      .set('Authorization', adminAuthorization);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.isDeleted).toBe(true);
    expect(response.body.data.isActive).toBe(false);
    expect(product.isDeleted).toBe(true);
    expect(product.isActive).toBe(false);
    expect(product.updatedBy).toBe('admin-user');
    expect(product.save).toHaveBeenCalled();
    expect(Product.findOne).toHaveBeenCalledWith({
      _id: productId,
      isDeleted: { $ne: true },
    });
  });

  it('rejects a negative price', async () => {
    const response = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send({ ...productInput, price: -1 });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(Product.create).not.toHaveBeenCalled();
  });

  it('rejects negative and fractional stock', async () => {
    for (const stock of [-1, 1.5]) {
      const response = await request(app)
        .post('/api/products')
        .set('Authorization', adminAuthorization)
        .send({ ...productInput, stock });

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    }

    expect(Product.create).not.toHaveBeenCalled();
  });

  it('rejects malformed or unavailable categories', async () => {
    const malformedIdResponse = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send({ ...productInput, category: 'invalid' });

    expect(malformedIdResponse.status).toBe(400);
    expect(Category.findById).not.toHaveBeenCalled();

    Category.findById.mockResolvedValueOnce(null);
    const missingCategoryResponse = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send(productInput);

    expect(missingCategoryResponse.status).toBe(400);
    expect(missingCategoryResponse.body.success).toBe(false);
    expect(Product.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid product ObjectId', async () => {
    const response = await request(app).get('/api/products/not-an-object-id');

    expect(response.status).toBe(400);
    expect(Product.findOne).not.toHaveBeenCalled();
  });

  it.each([
    ['POST', '/api/products'],
    ['PATCH', `/api/products/${productId}`],
    ['DELETE', `/api/products/${productId}`],
  ])('requires authentication for %s %s', async (method, path) => {
    const response = await request(app)[method.toLowerCase()](path);

    expect(response.status).toBe(401);
  });

  it('rejects an authenticated non-admin', async () => {
    verifyIdToken.mockResolvedValueOnce({ uid: 'customer-user' });

    const response = await request(app)
      .post('/api/products')
      .set('Authorization', 'Bearer customer-token')
      .send(productInput);

    expect(response.status).toBe(403);
    expect(response.body.success).toBe(false);
    expect(Product.create).not.toHaveBeenCalled();
  });

  it('returns a conflict if a duplicate slug is inserted concurrently', async () => {
    Product.create.mockRejectedValueOnce({ code: 11000 });

    const response = await request(app)
      .post('/api/products')
      .set('Authorization', adminAuthorization)
      .send(productInput);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
  });
});
