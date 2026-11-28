# Nolly Printing & Embroidery website

Files:
- `index.html` – the public website (gallery, cart, accounts, safety banner)
- `admin.html` + `admin-money.js` – your admin page (orders, gallery, site details, Money, Logos, Customers, Messages)
- `shop.js` – customer accounts, cart, orders
- `firebase-config.js` – your Firebase project settings
- `firestore.rules` – database security rules (copy into Firebase, see step 3)
- `*.jpeg` – pictures and logo

## 1. Firebase (once)
1. console.firebase.google.com → your project `nolly-f5bf1`.
2. **Authentication → Sign-in method**: Email/Password must be ON.
3. **Authentication → Users**: make sure your admin user exists. Copy its **User UID**.
4. **Firestore Database**: create it if you have not (production mode).

## 2. Firestore rules (important – this is what protects everyone)
1. Open `firestore.rules` and replace `PASTE_YOUR_ADMIN_UID` with your admin User UID from step 1.3 (keep the quotes).
2. Firebase → **Firestore Database → Rules** → paste the whole file → **Publish**.

## 3. Upload to GitHub
1. github.com → **New repository** (name e.g. `nolly-website`, Public).
2. **Add file → Upload files** → drag in everything from this folder (not the zip itself) → **Commit changes**.
3. **Settings → Pages** → Source: *Deploy from a branch* → Branch `main`, folder `/ (root)` → Save.
4. After about a minute your site is at `https://YOURNAME.github.io/nolly-website/` and the admin page at `.../admin.html`.

## 4. Let Firebase trust your new address (login will fail without this)
Firebase → **Authentication → Settings → Authorized domains → Add domain** → `YOURNAME.github.io`.
(Add your own domain here later too, if you buy one.)

## 5. Test everything
1. Open the website, create a test account, open the verification email, click the link.
2. Add an item to the cart, confirm the order (WhatsApp opens).
3. Open `/admin.html`, log in, check the order, Customers and Messages tabs.
4. Set your prices: Admin → Money → Prices (items with no price cannot be ordered).

## Safety notes
- The values in `firebase-config.js` are meant to be public. The rules in step 2 are what keep data safe, so do not skip them.
- Never put passwords or private keys in the repository.
- The admin page is protected by your admin login and the rules, not by hiding the page.
- Do not claim to customers that the site is "100% hack-proof". The banner only states what is actually true.
