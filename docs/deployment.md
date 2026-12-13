# Deploying Inkwell to Pi Testnet

Goal: a hosted HTTPS URL that opens inside the Pi Browser, signs Pioneers in,
gives 2 free completions, then takes a (Test-Pi) payment of 5 Pi per document.

Portal and host UIs change; if a label below doesn't match exactly, look for
the closest equivalent. Pi's own docs: https://developers.minepi.com/docs

---

## 0. What you'll end up with

| Piece | Choice used here | Why |
|---|---|---|
| Host | **Render** (or Railway / Fly.io) running the `Dockerfile` | Needs a real server: LibreOffice for DOCX, and uploads up to 25 MB. Vercel's ~4.5 MB request limit would break bigger uploads. |
| Database | **MongoDB Atlas** free M0 cluster | Stores identity, usage, payments, and audit rows only. No documents. |
| Pi app | A **Testnet** app in the Pi Developer Portal | Test-Pi payments; Mainnet is a separate app later. |

## 1. Put the code on GitHub

Hosts deploy from a Git repo. The project isn't one yet:

```powershell
cd D:\programming_files\pisign
git init
git add .
git commit -m "Inkwell MVP"
```

Create an empty **private** repo on GitHub, then push it (`git remote add origin …` and `git push -u origin main`).
`.env*` files are gitignored, so secrets don't leave your machine.

## 2. Create the database (MongoDB Atlas)

1. Create a free **M0** cluster.
2. **Database Access** → add a user with a generated password.
3. **Network Access** → allow `0.0.0.0/0`. PaaS hosts don't have fixed outbound IPs; the password is what protects the cluster.
4. **Connect → Drivers** → copy the URI and add a database name:
   `mongodb+srv://USER:PASS@cluster0.xxxxx.mongodb.net/pisign?retryWrites=true&w=majority`

## 3. Generate the session secret

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Use a different secret for each environment (local, Testnet, Mainnet).

## 4. Deploy the container (Render)

**Quickest: the Blueprint.** `render.yaml` in the repo describes the service.
Render → **New → Blueprint** → pick the repo. It asks only for the secrets
(`MONGODB_URI`, `PI_NETWORK_API_KEY`, `PI_VALIDATION_KEY`, `NEXT_PUBLIC_SUPPORT_EMAIL`),
generates `SESSION_JWT_SECRET` itself, and uses the service's own
`onrender.com` URL as `APP_BASE_URL`. Leave `PI_VALIDATION_KEY` blank on the
first deploy and add it in step 5. Then skip to item 5 below.

**Manually:**

1. **New → Web Service** → connect the GitHub repo. Render detects the `Dockerfile`.
2. Instance: a paid **Starter** instance is worth it for a demo. Free instances sleep, and the first request after sleeping is slow enough to time out a Pi payment callback.
3. **Health check path:** `/api/health`
4. **Environment variables:**

   | Key | Value |
   |---|---|
   | `APP_ENV` | `sandbox` |
   | `APP_BASE_URL` | `https://<your-service>.onrender.com` (optional on Render: defaults to the service URL) |
   | `MONGODB_URI` | from step 2 |
   | `SESSION_JWT_SECRET` | from step 3 |
   | `PI_NETWORK_API_KEY` | from step 5 (put a placeholder first, update after) |
   | `PI_VALIDATION_KEY` | from step 5 (add after) |
   | `NEXT_PUBLIC_PI_SANDBOX` | `false`: this deploy is opened in the real Pi Browser |
   | `PI_SANDBOX` | `false` |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | optional contact address for /privacy and /terms |
   | `FREE_COMPLETIONS_LIMIT` / `COMPLETION_PRICE_PI` | optional, defaults `2` / `5` |

   `NEXT_PUBLIC_*` values are compiled into the browser bundle, so they must be
   present at **build** time. The Dockerfile declares them as `ARG`s; Render and
   Railway pass service env vars to matching build args. On any other host, pass
   `--build-arg NEXT_PUBLIC_PI_SANDBOX=false`. Changing one requires a **rebuild**,
   not just a restart.

5. Deploy, then open `https://<your-service>.onrender.com/api/health`. You should get
   `{"ok":true,"sandbox":false}`. A `503` means a missing env var or Mongo can't be
   reached: the service log says which.

## 5. Point the Testnet app at the deploy (Pi Developer Portal)

Do this **inside the Pi Browser** on your phone: open the Developer Portal
(`pi://develop.pinet.com`, also reachable as `develop.pi`).

If you already have the Testnet app (for Inkwell: `esigning-srmt`), **edit it — don't
create a new one**: its API key and app wallet are what the Sandbox payment test used.
Otherwise: **New App** → **Pi Testnet** (the network can't be changed later).

1. **App URL:** your Render URL from step 4.
2. **Development URL:** keep `http://localhost:3000` so the desktop Sandbox (section 7) keeps working.
3. **API Key:** reuse the existing one; paste the same value into Render as `PI_NETWORK_API_KEY`.
   (Generating a new key invalidates the one in your `.env.local`.)
4. **App Wallet** → already set up if the Sandbox payment worked; otherwise create it and **store the passphrase offline**. It cannot be recovered.
5. **Verify domain** → the Portal shows a validation key. Paste it into Render as
   `PI_VALIDATION_KEY` and redeploy, then check that
   `https://<your-service>.onrender.com/validation-key.txt` shows exactly that key.
   Then press **Verify** in the Portal.
6. Fill in the listing: name, description, icon, **Privacy Policy URL**
   `https://<your-service>.onrender.com/privacy`, and **Terms URL** `…/terms`.

## 6. End-to-end test in the Pi Browser

Open the app from the Portal (or its App URL) **in the Pi Browser** and check:

- [ ] "Sign in with Pi" asks for username + payments, then shows your username
- [ ] Upload a PDF, then a JPG/PNG, then a DOCX (proves LibreOffice works in the container)
- [ ] Add text, date, checkbox, and signature fields; drag and resize; draw a signature
- [ ] Finish → "2 free completions remaining" → Download works **inside the Pi Browser**.
      If nothing downloads, try "Open the PDF"; note which works.
- [ ] Second completion is free; the third shows "Pay 5 Pi & download"
- [ ] Pay with Test-Pi → approve → the PDF downloads; the home page counter updates
- [ ] Cancel a payment mid-way → you get a clear message and can retry
- [ ] Close the Pi Browser during a payment, reopen, sign in → next payment still works
      (this is the incomplete-payment recovery path)
- [ ] Generated PDF: fields are where you placed them; the signature fills its box

Server logs on Render show each step (`payment.approved`, `payment.completed`, …).
They never include tokens, signatures, or document bytes.

## 7. Local desktop testing (optional, faster iteration)

1. `.env.local` with `NEXT_PUBLIC_PI_SANDBOX=true`, `PI_SANDBOX=true`, the same Testnet API key, and a local or Atlas `MONGODB_URI`.
2. `npm run dev`
3. In the Portal, open the app's **Sandbox** link (a `sandbox.minepi.com/...` URL) in desktop Chrome.
   Authorize the sandbox from the Pi Browser when prompted. The sandbox wraps your
   `localhost:3000` in a cross-site iframe, which is why the session is a Bearer token rather than a cookie (third-party cookies are often blocked there).

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| "Pi SDK not found" | Opened in a normal browser instead of the Pi Browser / sandbox |
| Sign-in works, then every action says "Authentication required" | The session token isn't reaching the server: check that the request has an `Authorization: Bearer` header (DevTools → Network). Signing in again issues a new one. |
| Payment dialog never appears | `NEXT_PUBLIC_PI_SANDBOX` is wrong for where the app is opened. Rebuild with the right value. |
| "A previous Pi payment could not be resolved" | Check the logs for `/api/payments/pi/incomplete`. Usually a wrong `PI_NETWORK_API_KEY` (a Mainnet key on a Testnet app, or the reverse). |
| `/api/health` returns 503 | Missing or invalid env var, or Atlas network access not open |
| `querySrv EBADRESP` locally (`npm run check:db`) | Your DNS (often a phone hotspot) breaks SRV lookups. Use Atlas's standard `mongodb://host1,host2,host3/...` string, or set DNS to 1.1.1.1. Hosted servers are unaffected. |
| DOCX upload fails, PDF/images work | LibreOffice missing; you're not running the Docker image |
| Domain verification fails | `/validation-key.txt` must return exactly the key; redeploy after setting it |

## Later: Mainnet

Create a **second** app in the Portal on Pi Mainnet. It gets its own API key,
wallet, and validation key. Deploy a separate service (or switch the env vars)
pointing at it, with its own `SESSION_JWT_SECRET` and ideally its own database.
