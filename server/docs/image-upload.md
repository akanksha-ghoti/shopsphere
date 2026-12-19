# Product image uploads

Admin product creation and updates accept an optional multipart file field named
`image` on `POST /api/products` and `PATCH /api/products/:id`. The same
Firebase-authenticated admin authorization as the existing product endpoints
is required. Other product fields may be sent as multipart text fields; the
server validates and converts numeric and boolean values.

Uploads are limited to one file and 2 MiB. Only JPEG, PNG, and WebP are
accepted. The server checks the binary signatures and basic container structure,
and requires the detected type to match the multipart MIME type before
contacting storage.

## Storage configuration

Images use Cloudinary's signed upload API, which can be used with its free
tier. Configure these server-side environment variables:

```text
CLOUDINARY_CLOUD_NAME=<cloud_name>
CLOUDINARY_API_KEY=<api_key>
CLOUDINARY_API_SECRET=<api_secret>
```

Do not expose these values to the client or commit actual credentials. Without
configuration, ordinary product CRUD remains available, while image upload
returns a service-unavailable error.

The Product document stores the returned secure URL in its existing `images`
array. On successful replacement, Cloudinary-hosted old images are deleted.
If the database write fails, the new upload is deleted and existing image
assets are retained. If old-image cleanup fails after a successful database
write, the update succeeds with an explicit cleanup warning in the response.
