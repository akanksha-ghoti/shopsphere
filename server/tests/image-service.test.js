const imageService = require('../src/services/image.service');

const storageEnv = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];

describe('Image storage service', () => {
  let originalEnv;
  let originalFetch;

  beforeEach(() => {
    originalEnv = Object.fromEntries(storageEnv.map((key) => [key, process.env[key]]));
    process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud';
    process.env.CLOUDINARY_API_KEY = 'test-api-key';
    process.env.CLOUDINARY_API_SECRET = 'test-api-secret';
    originalFetch = global.fetch;
  });

  afterEach(() => {
    for (const key of storageEnv) {
      if (originalEnv[key] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[key];
    }
    global.fetch = originalFetch;
  });

  it('uploads to Cloudinary using signed environment credentials and returns a public URL', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        secure_url:
          'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/new.png',
        public_id: 'shopsphere/products/new',
      }),
    });

    const result = await imageService.uploadImage({
      buffer: Buffer.from('validated-image'),
      detectedMimeType: 'image/png',
      detectedExtension: 'png',
    });

    expect(result).toEqual({
      url: 'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/new.png',
      publicId: 'shopsphere/products/new',
    });
    const requestBody = global.fetch.mock.calls[0][1].body;
    expect(requestBody.get('api_key')).toBe('test-api-key');
    expect(requestBody.get('timestamp')).toBeTruthy();
    expect(requestBody.get('folder')).toBe('shopsphere/products');
    expect(requestBody.get('signature')).not.toContain('test-api-secret');
    expect(JSON.stringify(result)).not.toContain('test-api-secret');
  });

  it('deletes a replaced Cloudinary image by its public ID', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ result: 'ok' }),
    });

    await expect(
      imageService.deleteImage(
        'https://res.cloudinary.com/test-cloud/image/upload/v123/shopsphere/products/old.png',
      ),
    ).resolves.toBe(true);

    const requestBody = global.fetch.mock.calls[0][1].body;
    expect(requestBody.get('public_id')).toBe('shopsphere/products/old');
    expect(requestBody.get('api_key')).toBe('test-api-key');
  });

  it('does not request deletion for URLs outside the configured Cloudinary account', async () => {
    global.fetch = jest.fn();

    await expect(imageService.deleteImage('https://images.example.test/product.png')).resolves.toBe(
      false,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails clearly when upload credentials are not configured', async () => {
    delete process.env.CLOUDINARY_API_SECRET;

    await expect(
      imageService.uploadImage({
        buffer: Buffer.from('validated-image'),
        detectedMimeType: 'image/png',
        detectedExtension: 'png',
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      message: 'Image storage is not configured',
    });
  });

  it('returns a safe error when storage refuses an upload', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      json: async () => ({ error: { message: 'private provider detail' } }),
    });

    await expect(
      imageService.uploadImage({
        buffer: Buffer.from('validated-image'),
        detectedMimeType: 'image/png',
        detectedExtension: 'png',
      }),
    ).rejects.toMatchObject({
      statusCode: 502,
      message: 'Image storage upload failed',
    });
  });

  it('rejects upload URLs that are not served from the configured Cloudinary host', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        secure_url: 'https://attacker.example.test/image.png',
        public_id: 'shopsphere/products/new',
      }),
    });

    await expect(
      imageService.uploadImage({
        buffer: Buffer.from('validated-image'),
        detectedMimeType: 'image/png',
        detectedExtension: 'png',
      }),
    ).rejects.toMatchObject({
      statusCode: 502,
      message: 'Image storage returned an invalid upload URL',
    });
  });
});
