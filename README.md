# OnVendorsite

Nationwide multi-vendor e-commerce marketplace for Nigeria.
One Marketplace. Multiple Businesses. More Opportunities.

## Status

Phase 2 (project initialisation). No marketplace features exist yet.
See docs/development/PROGRESS.md for what has been built and tested.

## Requirements

- Node.js 24 or newer (developed on 26)
- npm
- Git

## Structure

- client/ : React + Vite frontend (storefront and agent entry pages so far)
- server/ : Node.js + Express backend (health-check route so far)
- docs/ : architecture decisions and progress records

## Running locally

Install everything once from the project root with `npm install`.

Start the server with `npm run dev --workspace server`, then open
http://localhost:4000/api/v1/health

Start the client with `npm run dev --workspace client`, then open the
address Vite prints, followed by /storefront.html or /agent.html

## Secrets

Real settings go in a `.env` file, which Git ignores. Copy `.env.example`
to `.env` to start. Never commit secrets.