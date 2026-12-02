# Connect your Lost & Found system to Cloudflare D1

A browser page can't talk to D1 directly, so a small Cloudflare Worker (`worker.js`) sits in between:

    index.html + app.js  →  Worker API  →  D1 database

## 1. Create the database
```
npm install -g wrangler
wrangler login
wrangler d1 create lost-and-found
```
Copy the `database_id` it prints into `wrangler.toml`.

## 2. Create the tables
```
wrangler d1 execute lost-and-found --remote --file=schema.sql
```

## 3. Deploy the API
```
wrangler deploy
```
Copy the URL it prints (e.g. `https://krissel-lost-and-found-api.xxx.workers.dev`).

## 4. Update the frontend
1. Put that URL in `API_URL` at the top of `app.js`.
2. In `index.html`, delete everything between `<script>` and `</script>` and replace it with:
   ```html
   <script src="app.js"></script>
   ```
3. Push `index.html` and `app.js` to GitHub Pages.

## 5. Lock down CORS (recommended)
In `wrangler.toml`, change `ALLOWED_ORIGIN` from `"*"` to your Pages site, e.g. `"https://yourname.github.io"`, then run `wrangler deploy` again.

## Notes
- Passwords are hashed with PBKDF2 + a random salt inside the Worker.
- Logins use a session token (valid 7 days) stored in `sessionStorage`.
- Old localStorage data is not migrated; accounts must be re-created.
