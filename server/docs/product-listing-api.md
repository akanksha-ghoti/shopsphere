# Product listing filters and sorting

`GET /api/products` supports these query parameters:

| Parameter              | Values                                                                 | Behavior                                                                                   |
| ---------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `q`                    | Non-empty text, up to 200 characters                                   | MongoDB text search by product name and description                                        |
| `search`               | Non-empty text, up to 200 characters                                   | Backward-compatible alias for `q`; do not send both                                        |
| `category`             | MongoDB ObjectId                                                       | Exact category filter                                                                      |
| `minPrice`, `maxPrice` | Finite non-negative decimal numbers                                    | Inclusive range on the parent product `price`                                              |
| `inStock`              | `true` or `false`                                                      | Variant stock is authoritative when variants exist; otherwise parent product stock is used |
| `sort`                 | `price_asc`, `price_desc`, `newest`, `oldest`, `name_asc`, `name_desc` | Server-side sort with `_id` as a stable tie-breaker                                        |
| `page`                 | Positive integer; defaults to `1`                                      | One-based page number                                                                      |
| `limit`                | Integer from `1` to `100`; defaults to `10`                            | Page size                                                                                  |

Filters combine with text search. Price filters and price sorting use the
parent product price; they do not represent a variant price override. A
variant-bearing product is in stock if at least one variant has positive stock.
Products without variants use their parent stock; a missing stock value is
treated as out of stock.

Examples:

```text
/api/products?q=phone&category=<categoryId>&minPrice=100&maxPrice=500
/api/products?inStock=true&sort=price_asc&page=2&limit=20
/api/products?search=wireless&inStock=false&sort=newest
```

Invalid, repeated, unknown, or unsupported query values return HTTP 400.
Inactive and soft-deleted products are excluded from public listing, search,
category-filtered results, and product detail lookups. Older product records
without status fields remain visible; new records default to active and not
deleted.

Indexes retain the existing text and unique variant-SKU indexes. Listing
indexes put `category` before price or creation time for category-scoped range
and chronological queries; standalone price, creation-time, and name indexes
support their corresponding unfiltered sort choices. Separate stock indexes
support parent-stock and variant-stock branches of the in-stock filter.

## Admin product status and deletion

The following routes require a Firebase-authenticated administrator. Admin role
is derived from verified Firebase claims, never from request data.

| Method   | Path                              | Behavior                                                                                                                                          |
| -------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/admin/products`             | Paginated admin listing; excludes deleted products, includes inactive products by default. `isActive=true` or `isActive=false` can filter status. |
| `PATCH`  | `/api/admin/products/:id/status`  | Sets `{ "isActive": true }` or `{ "isActive": false }`.                                                                                           |
| `PATCH`  | `/api/admin/products/bulk-status` | Sets status for `{ "productIds": ["<id>"], "isActive": false }`; accepts up to 100 unique IDs and skips deleted/missing products.                 |
| `DELETE` | `/api/admin/products/:id`         | Soft-deletes the product (`isDeleted=true`, `isActive=false`); preserves the document and historical order snapshots.                             |

Product creation and modifications record the verified Firebase UID in
`createdBy` and `updatedBy`. Client-supplied audit values are ignored.
