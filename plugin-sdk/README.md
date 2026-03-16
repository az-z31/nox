# Nox Plugin SDK

This SDK enables third-party book plugins compatible with the Nox platform.

## Manifest

Host a `manifest.json` with this shape:

- `id`: unique plugin ID
- `name`: display name
- `version`: semver
- `description`: plugin description
- `resources`: any of `catalog`, `meta`, `sources`, `recommendations`
- `types`: include `book`
- `idPrefixes`: optional supported ID prefixes

See `manifest.schema.json` for validation rules.

## Required Endpoints

Your plugin should expose HTTP endpoints:

- `POST /catalog`
  - Input: `{ "type": "book", "id": "..." }` or query payload
  - Output: `{ "metas": [...] }`

- `POST /meta`
  - Input: `{ "type": "book", "id": "..." }`
  - Output: `{ "meta": { ... } }`

- `POST /sources`
  - Input: `{ "type": "book", "id": "..." }`
  - Output: `{ "sources": [{ "name": "...", "format": "epub|pdf|txt", "url": "...", "readable": true, "downloadable": true }] }`

## Sample Plugin

A runnable example is provided in `sample-plugin`.

Run it:

1. `cd plugin-sdk/sample-plugin`
2. `pip install -r requirements.txt`
3. `uvicorn main:app --reload --port 9001`

Install into platform:

`POST /api/v1/plugins/install`

```json
{
  "manifest_url": "http://localhost:9001/manifest.json"
}
```

## Security Expectations

- Serve only expected fields and valid JSON.
- Do not return oversized payloads.
- Use HTTPS in production.
- Keep response times under plugin timeout limits.
