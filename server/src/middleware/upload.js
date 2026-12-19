const multer = require('multer');
const AppError = require('../utils/AppError');

const MAX_IMAGE_SIZE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
  fileFilter(_req, file, callback) {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      callback(new AppError('Only JPEG, PNG, and WebP images are allowed', 400));
      return;
    }
    callback(null, true);
  },
});

function detectImageType(buffer) {
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff &&
    buffer.lastIndexOf(Buffer.from([0xff, 0xd9])) >= 2
  ) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  if (
    buffer.length >= 33 &&
    buffer.subarray(0, 8).equals(PNG_SIGNATURE) &&
    buffer.readUInt32BE(8) === 13 &&
    buffer.toString('ascii', 12, 16) === 'IHDR' &&
    buffer.toString('ascii', buffer.length - 8, buffer.length - 4) === 'IEND'
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  if (
    buffer.length >= 16 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP' &&
    buffer.readUInt32LE(4) + 8 <= buffer.length &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(buffer.toString('ascii', 12, 16))
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

function mapUploadError(error) {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new AppError('Image must not exceed 2 MB', 413);
    }
    return new AppError('Invalid image upload request', 400);
  }
  return error;
}

function uploadProductImage(req, res, next) {
  parser.single('image')(req, res, (parseError) => {
    if (parseError) {
      next(mapUploadError(parseError));
      return;
    }
    if (!req.file) {
      next();
      return;
    }

    const fileType = detectImageType(req.file.buffer);
    if (
      !fileType ||
      !ALLOWED_IMAGE_MIME_TYPES.has(fileType.mime) ||
      fileType.mime !== req.file.mimetype
    ) {
      next(new AppError('Uploaded file content is not a valid matching image', 400));
      return;
    }

    req.file.detectedMimeType = fileType.mime;
    req.file.detectedExtension = fileType.ext;
    next();
  });
}

module.exports = {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  detectImageType,
  uploadProductImage,
};
