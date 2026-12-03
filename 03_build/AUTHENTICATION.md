# Authentication and session setup

## Local environment

The client project requires these environment variables in `03_build/client/.env.local`:

- `MONGODB_URI`: MongoDB connection string
- `JWT_SECRET`: a private random secret used to sign session tokens

A strong JWT secret has at least 32 random bytes. Do not commit `.env.local` or share its contents.

## Session behavior

- Successful registration and login create a signed JWT session.
- The token is stored in an HttpOnly, SameSite=Lax cookie named `session`.
- The cookie expires after seven days.
- Logout clears the cookie.
- API routes derive the user ID from the verified session; they do not trust a user ID supplied by the browser.
- Production deployment must define its own `MONGODB_URI` and `JWT_SECRET` environment variables and use HTTPS.

## API endpoints

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`

Protected finance endpoints return HTTP 401 when the request has no valid session.
