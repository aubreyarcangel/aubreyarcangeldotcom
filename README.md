# aubreyarcangel.com

My personal website: a small Windows 95 desktop with a Start menu and an About window, built with [React95](https://github.com/React95/React95).

## Stack

Vite, React 19, TypeScript, `@react95/core` and `@react95/icons`.

## Development

```bash
npm install
npm run dev      # dev server on http://localhost:5173
npm run build    # type-check and build to dist/
```

## Deployment

Pushes to `main` deploy via GitHub Actions to S3 + CloudFront.

## Credits

Began from a template by LRNZ09 (MIT).
