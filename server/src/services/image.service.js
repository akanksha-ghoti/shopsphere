const { createHash, randomUUID } = require('crypto');
const AppError = require('../utils/AppError');

const IMAGE_FOLDER = 'shopsphere/products';

function getCloudinaryConfig() {
  const config = {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
    apiKey: process.env.CLOUDINARY_API_KEY?.trim(),
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim(),
  };
  if (!config.cloudName || !config.apiKey || !config.apiSecret) {
    throw new AppError('Image storage is not configured', 503);
  }
  return config;
}

function createSignature(params, apiSecret) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(`${payload}${apiSecret}`).digest('hex');
}

function createSignedForm(params, config) {
  const form = new FormData();
  for (const [key, value] of Object.entries(params)) {
    form.append(key, String(value));
  }
  form.append('api_key', config.apiKey);
  form.append('signature', createSignature(params, config.apiSecret));
  return form;
}

async function readProviderResponse(response, operation) {
  let result;
  try {
    result = await response.json();
  } catch {
    throw new AppError(`Image storage ${operation} failed`, 502);
  }
  if (!response.ok) {
    throw new AppError(`Image storage ${operation} failed`, 502);
  }
  return result;
}

async function uploadImage(file) {
  if (!file?.buffer || !file.detectedMimeType || !file.detectedExtension) {
    throw new AppError('A validated image file is required', 400);
  }

  const config = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { folder: IMAGE_FOLDER, timestamp };
  const form = createSignedForm(params, config);
  const filename = `${randomUUID()}.${file.detectedExtension}`;
  form.append('file', new Blob([file.buffer], { type: file.detectedMimeType }), filename);

  let response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
      { method: 'POST', body: form },
    );
  } catch {
    throw new AppError('Image storage upload failed', 502);
  }

  const result = await readProviderResponse(response, 'upload');
  if (typeof result.secure_url !== 'string' || typeof result.public_id !== 'string') {
    throw new AppError('Image storage returned an invalid upload response', 502);
  }
  let uploadedUrl;
  try {
    uploadedUrl = new URL(result.secure_url);
  } catch {
    throw new AppError('Image storage returned an invalid upload URL', 502);
  }
  if (
    uploadedUrl.protocol !== 'https:' ||
    uploadedUrl.hostname !== 'res.cloudinary.com' ||
    !uploadedUrl.pathname.startsWith(`/${config.cloudName}/image/upload/`)
  ) {
    throw new AppError('Image storage returned an invalid upload URL', 502);
  }
  return { url: uploadedUrl.toString(), publicId: result.public_id };
}

function getCloudinaryPublicId(imageUrl, cloudName) {
  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return null;
  }
  if (parsedUrl.hostname !== 'res.cloudinary.com') return null;

  const marker = `/${cloudName}/image/upload/`;
  const markerIndex = parsedUrl.pathname.indexOf(marker);
  if (markerIndex === -1) return null;

  const path = parsedUrl.pathname.slice(markerIndex + marker.length);
  const segments = path.split('/');
  if (/^v\d+$/.test(segments[0])) segments.shift();
  if (segments.length === 0 || !segments[segments.length - 1]) return null;

  segments[segments.length - 1] = segments[segments.length - 1].replace(/\.[^.]+$/, '');
  try {
    return decodeURIComponent(segments.join('/'));
  } catch {
    return null;
  }
}

async function deleteImageByPublicId(publicId) {
  if (typeof publicId !== 'string' || !publicId.trim()) {
    throw new AppError('A valid stored image reference is required', 400);
  }
  const config = getCloudinaryConfig();
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: publicId, timestamp };
  const form = createSignedForm(params, config);

  let response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/destroy`,
      { method: 'POST', body: form },
    );
  } catch {
    throw new AppError('Image storage deletion failed', 502);
  }

  const result = await readProviderResponse(response, 'deletion');
  if (result.result !== 'ok' && result.result !== 'not found') {
    throw new AppError('Image storage deletion failed', 502);
  }
  return true;
}

async function deleteImage(imageUrl) {
  if (typeof imageUrl !== 'string') return false;
  let parsedUrl;
  try {
    parsedUrl = new URL(imageUrl);
  } catch {
    return false;
  }
  if (parsedUrl.hostname !== 'res.cloudinary.com') return false;
  const config = getCloudinaryConfig();
  const publicId = getCloudinaryPublicId(imageUrl, config.cloudName);
  if (!publicId) return false;
  return deleteImageByPublicId(publicId);
}

module.exports = {
  deleteImage,
  deleteImageByPublicId,
  uploadImage,
};
