

# Baonote

**A creative workspace and visual board for developers, students, and everyone who thinks better on a canvas.**

Plan projects, map out ideas, collect snippets, and keep everything in one place, on an infinite board that feels fast.



![Baonote screenshot](./public/baonote_v1.png) 

![Baonote Architecture design in Baonote itself](./public/baonotev1.png) 

</div>

---

## Why Baonote?

Most note apps are linear: pages, bullets, folders. But real projects aren't linear. You have a half-written API idea, a schema screenshot, three links you'll need later, a todo list, and a code snippet you don't want to lose. They belong next to each other, not buried in different tabs.

Baonote gives you a visual board where all of that lives together. It's built with developers and students in mind (project planning, study boards, system design notes, hackathon brainstorms), but it works just as well for writers, designers, and anyone who likes to see the whole picture.

## Features

- **Infinite canvas** with smooth pan and zoom
- **Card types** for different kinds of thoughts: notes, todos, links, images, and code
- **Nested boards**, so a card can open into a whole sub-board
- **Dark and light themes**
- **Keyboard-first tools** with shortcuts for every action
- **Clean, floating UI** that stays out of the way of your content

> Baonote is in early development. Features marked in the [roadmap](#roadmap) are planned, not finished.

## Who is it for?

- **Developers** planning a side project, mapping architecture, or collecting snippets and references
- **Students** organizing coursework, study plans, and project ideas
- **Teams and hobbyists** brainstorming, moodboarding, and sketching ideas visually
- **Anyone** who finds blank documents boring

## Tech Stack

| Area | Tools |
|---|---|
| Frontend | React, JavaScript (JSX), Vite, Tailwind CSS |
| State | Zustand |
| Backend | Node.js, Express  |
| Database  | MongoDB |
| Auth | JWT with httpOnly cookies |
| Storage (planned) | Cloudflare R2, S3, or Cloudinary |

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- npm (comes with Node)

### Installation

```bash
# Clone the repository
git clone https://github.com/Mecha-rahul/Baonote.git
cd Baonote

# Install frontend dependencies
npm install

# Install backend dependencies
cd backend && npm install && cd ..

# Configure environment
cp .env.example .env
cp backend/.env.example backend/.env
# then fill in backend/.env (MONGODB_URI, JWT secrets, MAIL_USER/MAIL_PASS, CORS_ORIGIN)

# Start the backend (terminal 1)
cd backend && npm run dev

# Start the frontend (terminal 2)
npm run dev
```

Then open the URL shown in your terminal (usually `http://localhost:5173`).

### Deploy to Cloudflare (free, always on)

Cloudflare **Pages** hosts the frontend and a **Worker + D1** runs the API with
no sleeping server and no Render/Vercel needed.

**1. Database (one-time)**

```bash
cd backend
npm install
npx wrangler login
npx wrangler d1 create baonote-db
```

Copy the `database_id` into `backend/wrangler.toml`, then create the tables:

```bash
npm run cf:db
```

**2. Worker secrets** (in `backend/`: `npx wrangler secret put <NAME>`, or set them in Cloudflare Dashboard → Workers → baonote-api → Settings → Variables)

| Secret | What to put |
|---|---|
| `CORS_ORIGIN` | Your Pages URL, exact, no trailing slash: `https://baonote-6eu.pages.dev` |
| `JWT_SECRET` | Any long random string |
| `JWT_REFRESH_SECRET` | A different long random string |
| `GMAIL_CLIENT_ID` | Google OAuth 2.0 Client ID (see below) |
| `GMAIL_CLIENT_SECRET` | Google OAuth 2.0 Client Secret |
| `GMAIL_REFRESH_TOKEN` | Refresh token for your Gmail account |
| `GMAIL_FROM` | Your Gmail address, e.g. `you@gmail.com` |

**Gmail OAuth setup (free, sends OTPs to any email address, no domain needed):**
Cloudflare Workers cannot open raw SMTP sockets (`smtp.gmail.com:465/587`), so the Worker uses Gmail's HTTPS REST API with an OAuth2 refresh token — no Gmail password or App Password required.

1. Go to [Google Cloud Console](https://console.cloud.google.com/) → create/select a project → **APIs & Services → Library → enable Gmail API**.
2. **OAuth consent screen**: User Type **External**, fill the required fields, add your own Gmail under **Test users** (during testing), then publish the app (or keep in Testing; sending from your own Gmail via OAuth works in Testing as long as the *sending* account is a test user — recipients can be any address).
3. **Credentials → Create credentials → OAuth client ID → Web application**; add `http://localhost` as an Authorized redirect URI if you use the manual flow below (any valid URI works since we exchange the code with a script, not a browser redirect).
4. Generate a refresh token with the `https://www.googleapis.com/auth/gmail.send` scope (e.g. via OAuth Playground or a small local Node script using `https://oauth2.googleapis.com/token`). Copy the `client_id`, `client_secret`, and `refresh_token`.
5. Set the four secrets:
   ```bash
   npx wrangler secret put GMAIL_CLIENT_ID
   npx wrangler secret put GMAIL_CLIENT_SECRET
   npx wrangler secret put GMAIL_REFRESH_TOKEN
   npx wrangler secret put GMAIL_FROM
   ```
   For `GMAIL_FROM`, use your Gmail address (`you@gmail.com`).

Optional:
- `JWT_EXPIRES_IN=15m`, `JWT_REFRESH_EXPIRES_IN=7d`
- `COOKIE_SAMESITE=Lax` if your API and frontend share the same domain (e.g. `api.yourdomain.com` + `yourdomain.com`). Keep the default `None` when using `*.workers.dev` + `*.pages.dev`.

For the most reliable login cookies, put both on one domain: deploy Pages to `baonote.yourdomain.com` and add a Worker route `baonote.yourdomain.com/api/*` to `baonote-api` (then `VITE_API_URL=https://baonote.yourdomain.com/api` and `COOKIE_SAMESITE=Lax`).

```bash
npm run cf:deploy
```

**3. Frontend (Cloudflare Pages)**

- Build command: `npm run build`, output directory: `dist`, root: repository root.
- Environment variable: `VITE_API_URL=https://baonote-api.<your-subdomain>.workers.dev/api` (or your custom API domain), then deploy/redeploy.
- Pages env vars are baked at build time, so redeploy after changing them.

**Note:** D1 is a fresh SQLite database, so accounts created on the old MongoDB backend don't carry over.

### Available Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Creates a production build |
| `npm run preview` | Previews the production build locally |
| `npm run lint` | Runs ESLint |

## Keyboard Shortcuts

| Key | Tool |
|---|---|
| `V` | Select |
| `N` | Note |
| `T` | Todo |
| `L` | Link |
| `I` | Image |
| `C` | Code |

More shortcuts will be added as the canvas grows.

## Project Structure

```
baonote/
├── public/            # Static assets
├── src/
│   ├── components/    # Reusable UI components
│   ├── layout/        # App shell: sidebar, top bar, toolbar
│   ├── store/         # Zustand stores
│   ├── lib/           # Helpers and utilities
│   └── main.jsx       # App entry point
├── index.html
└── package.json
```



## Roadmap

**Frontend**
- [x] App shell: sidebar, top bar, bottom toolbar, zoom control
- [x] Canvas with pan and zoom
- [x] Drag, resize, and select cards
- [x] Note, todo, link, image, and code cards
- [ ] Nested boards and breadcrumbs
- [x] Undo and redo
- [ ] Command palette
- [ ] Dark and light theme polish

**Backend**
- [x] User accounts and authentication
- [ ] Save and load boards from a database
- [ ] Image uploads
- [ ] Link previews

**Later**


## Contributing

Contributions, ideas, and bug reports are welcome. Baonote is a young project, so things will change quickly.

1. Fork the repository
2. Create a branch: `git checkout -b feature/your-feature`
3. Commit your changes: `git commit -m "Add your feature"`
4. Push to your branch: `git push origin feature/your-feature`
5. Open a pull request

## License

Distributed under the MIT License. See `LICENSE` for more information.

## Author

Built by **<rahul>**, a student developer building the tool i wished existed.


---

If you find Baonote useful, consider giving it a star. It really helps.

