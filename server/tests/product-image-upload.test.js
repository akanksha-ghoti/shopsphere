jest.mock('../src/models/Product', () => ({
  create: jest.fn(),
  findOne: jest.fn(),
}));

jest.mock('../src/models/Category', () => ({
  findById: jest.fn(),
}));

jest.mock('../src/config/firebaseAdmin', () => ({
  verifyIdToken: jest.fn(),
}));

jest.mock('../src/services/image.service', () => ({
  uploadImage: jest.fn(),
  deleteImage: jest.fn(),
  deleteImageByPublicId: jest.fn(),
}));

const request = require('supertest');
const app = require('../src/app');
const Product = require('../src/models/Product');
const Category = require('../src/models/Category');
const imageService = require('../src/services/image.service');
const { verifyIdToken } = require('../src/config/firebaseAdmin');

const productId = '0123456789abcdef01234567';
const categoryId = '1123456789abcdef01234567';
const authorization = 'Bearer verified-admin-token';
const productFields = {
  name: 'Test Product',
  description: 'A product for image upload tests',
  price: '25.5',
  stock: '4',
  category: categoryId,
};
const fixtures = {
  'image/jpeg': Buffer.from(
    '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIQAxAAAAF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABBQJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAGPwJ//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPyF//9oADAMBAAIAAwAAABAf/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB//9oADAMBAAIAAwAAABAf/9k=',
    'base64',
  ),
  'image/png': Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/G+8AAAAASUVORK5CYII=',
    'base64',
  ),
  'image/webp': Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
    'base64',
  ),
};

function attachProductFields(builder) {
  for (const [field, value] of Object.entries(productFields)) {
    builder.field(field, value);
  }
  return builder;
}

describe('Admin product image uploads', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    verifyIdToken.mockResolvedValue({ uid: 'trusted-admin', admin: true });
    Category.findById.mockResolvedValue({ _id: categoryId, isActive: true });
    Product.findOne.mockResolvedValue(null);
    Product.create.mockResolvedValue({ _id: productId, images: [] });
    imageService.uploadImage.mockResolvedValue({
      url: 'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/new.png',
      publicId: 'shopsphere/products/new',
    });
    imageService.deleteImage.mockResolvedValue(true);
    imageService.deleteImageByPublicId.mockResolvedValue(true);
  });

  it.each(Object.entries(fixtures))(
    'accepts content-verified %s and stores the public URL',
    async (mimeType, buffer) => {
      const response = await attachProductFields(
        request(app)
          .post('/api/products')
          .set('Authorization', authorization)
          .attach('image', buffer, {
            filename: `product.${mimeType.split('/')[1]}`,
            contentType: mimeType,
          }),
      );

      expect(response.status).toBe(201);
      expect(imageService.uploadImage).toHaveBeenCalledWith(
        expect.objectContaining({ detectedMimeType: mimeType }),
      );
      expect(Product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          images: [
            'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/new.png',
          ],
          createdBy: 'trusted-admin',
          updatedBy: 'trusted-admin',
          price: Number(productFields.price),
          stock: Number(productFields.stock),
        }),
      );
    },
  );

  it('rejects files larger than 2 MB before sending them to storage', async () => {
    const oversizedImage = Buffer.concat([fixtures['image/png'], Buffer.alloc(2 * 1024 * 1024)]);
    const response = await attachProductFields(
      request(app)
        .post('/api/products')
        .set('Authorization', authorization)
        .attach('image', oversizedImage, {
          filename: 'large.png',
          contentType: 'image/png',
        }),
    );

    expect(response.status).toBe(413);
    expect(response.body.message).toMatch(/2 MB/);
    expect(imageService.uploadImage).not.toHaveBeenCalled();
  });

  it('rejects unsupported MIME types and files whose bytes contradict their MIME', async () => {
    const unsupported = await attachProductFields(
      request(app)
        .post('/api/products')
        .set('Authorization', authorization)
        .attach('image', Buffer.from('not an image'), {
          filename: 'product.gif',
          contentType: 'image/gif',
        }),
    );
    const spoofed = await attachProductFields(
      request(app)
        .post('/api/products')
        .set('Authorization', authorization)
        .attach('image', fixtures['image/png'], {
          filename: 'product.jpg',
          contentType: 'image/jpeg',
        }),
    );

    expect(unsupported.status).toBe(400);
    expect(spoofed.status).toBe(400);
    expect(imageService.uploadImage).not.toHaveBeenCalled();
  });

  it('requires an authenticated administrator before accepting a file', async () => {
    const response = await request(app)
      .post('/api/products')
      .attach('image', fixtures['image/png'], {
        filename: 'product.png',
        contentType: 'image/png',
      });

    expect(response.status).toBe(401);
    expect(imageService.uploadImage).not.toHaveBeenCalled();
  });

  it('replaces product images and deletes the old asset only after saving', async () => {
    const product = {
      _id: productId,
      images: [
        'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/old.png',
      ],
      save: jest.fn().mockResolvedValue(undefined),
    };
    Product.findOne.mockResolvedValue(product);

    const response = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', authorization)
      .attach('image', fixtures['image/png'], {
        filename: 'replacement.png',
        contentType: 'image/png',
      });

    expect(response.status).toBe(200);
    expect(product.images).toEqual([
      'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/new.png',
    ]);
    expect(product.save).toHaveBeenCalled();
    expect(imageService.deleteImage).toHaveBeenCalledWith(
      'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/old.png',
    );
    expect(product.save.mock.invocationCallOrder[0]).toBeLessThan(
      imageService.deleteImage.mock.invocationCallOrder[0],
    );
    expect(imageService.deleteImageByPublicId).not.toHaveBeenCalled();
  });

  it('keeps the existing image and skips the database write when upload fails', async () => {
    const oldImage =
      'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/old.png';
    const product = {
      _id: productId,
      images: [oldImage],
      save: jest.fn(),
    };
    Product.findOne.mockResolvedValue(product);
    imageService.uploadImage.mockRejectedValue(
      Object.assign(new Error('storage upload failed'), { statusCode: 502 }),
    );

    const response = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', authorization)
      .attach('image', fixtures['image/png'], {
        filename: 'replacement.png',
        contentType: 'image/png',
      });

    expect(response.status).toBe(502);
    expect(product.images).toEqual([oldImage]);
    expect(product.save).not.toHaveBeenCalled();
    expect(imageService.deleteImage).not.toHaveBeenCalled();
  });

  it('cleans up the new upload and preserves the old image when saving fails', async () => {
    const oldImage =
      'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/old.png';
    const product = {
      _id: productId,
      images: [oldImage],
      save: jest.fn().mockRejectedValue(new Error('database write failed')),
    };
    Product.findOne.mockResolvedValue(product);

    const response = await request(app)
      .patch(`/api/products/${productId}`)
      .set('Authorization', authorization)
      .attach('image', fixtures['image/png'], {
        filename: 'replacement.png',
        contentType: 'image/png',
      });

    expect(response.status).toBe(500);
    expect(product.images).toEqual([oldImage]);
    expect(imageService.deleteImageByPublicId).toHaveBeenCalledWith('shopsphere/products/new');
    expect(imageService.deleteImage).not.toHaveBeenCalled();
  });

  it('cleans up an uploaded image when product creation fails', async () => {
    Product.create.mockRejectedValue(new Error('database write failed'));
    const response = await attachProductFields(
      request(app)
        .post('/api/products')
        .set('Authorization', authorization)
        .attach('image', fixtures['image/png'], {
          filename: 'product.png',
          contentType: 'image/png',
        }),
    );

    expect(response.status).toBe(500);
    expect(imageService.deleteImageByPublicId).toHaveBeenCalledWith('shopsphere/products/new');
  });
});
