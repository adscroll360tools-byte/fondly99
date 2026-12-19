# Fondly Spin & Win - full project

frontend/  -> Vercel (static)     backend/ -> Render (Node + Postgres)

## 1. Database
Create a Postgres database. Easiest: Render > New > PostgreSQL, or a free Neon / Supabase project.
NOTE: Render's free Postgres expires after 30 days; use a paid plan or Neon/Supabase for a long campaign.
Copy the connection string (External URL if the DB is outside Render).

## 2. Backend on Render
Push this whole folder to GitHub. Render > New > Web Service > pick the repo.
Root Directory: backend | Build: npm install | Start: node server.js
(or use the included render.yaml as a Blueprint)
Environment variables:
  DATABASE_URL    your Postgres connection string
  JWT_SECRET      any long random string
  ADMIN_EMAIL     first admin email
  ADMIN_PASSWORD  first admin password (strong!)
  FRONTEND_URL    your site URLs, comma separated (e.g. https://yourdomain.com,https://xyz.vercel.app)
Tables, 6 sample rewards and the first admin are created automatically on first start.
Check https://YOUR-SERVICE.onrender.com/api/health

Free Render services sleep after inactivity (first request ~30-60s). Ping /api/health every 10 min with UptimeRobot, or use a paid plan.

## 3. Frontend on Vercel
Edit frontend/config.js and put your Render URL. Vercel > Add New Project > same repo >
Root Directory: frontend, Framework Preset: Other. Then add your domain in Vercel > Domains.
Add the final domain to FRONTEND_URL on Render.

## 4. Use
Customers: https://yourdomain.com  (QR code -> straight to coupon screen; ?code=XXXX prefills a code)
Admin: https://yourdomain.com/#admin  (rewards, coupons, users + CSV, pause spin, add admins)
Rules enforced on the server: one coupon = one spin, one phone number = one spin, stock and probability handled server-side.

# fondly99
