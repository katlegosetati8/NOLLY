/* Nolly shop: customer accounts, cart, confirm order, My orders.
   Loaded by index.html after the Firebase scripts. Prices come from Firestore settings/prices (set on the admin page).
   Includes: 30-minute safety log-out, My details, email verification, cart saved to the account,
   order progress bar, Order again, Delete my account. */
(function () {
  if (typeof firebase === "undefined" || !nollyDb) return;
  const auth = firebase.auth(), db = nollyDb;
  const R = n => "R" + (Number(n) || 0).toFixed(2).replace(/\.00$/, "");
  const $ = (s, r) => (r || document).querySelector(s);
  const IDLE = 30 * 60 * 1000, STEPS = ["New", "In progress", "Ready", "Collected"];
  let prices = {}, lastType = "general", cart = [], user = null, view = "cart", msg = "";
  let profile = {}, cartSynced = false, wasIn = false, idling = false, myOrders = [];
  try { cart = JSON.parse(localStorage.getItem("nollyCart") || "[]"); } catch (e) {}
  if (!Array.isArray(cart)) cart = [];

  /* cart: kept on this device, and also in the customer's account (without the logo pictures) */
  const plain = l => ({ type: l.type, title: l.title, qty: l.qty, unit: l.unit || 0, details: l.details || {}, hadLogo: !!(l.logo || l.needLogo) });
  const pushCart = () => { if (!user || !cartSynced) return; db.collection("users").doc(user.uid).set({ cart: cart.map(plain) }, { merge: true }).catch(() => {}); };
  const save = () => { try { localStorage.setItem("nollyCart", JSON.stringify(cart)); } catch (e) {} badge(); pushCart(); };
  const pricesReady = db.collection("settings").doc("prices").get().then(d => { if (d.exists) prices = d.data(); }).catch(() => {});
  const reprice = () => cart.forEach(l => { const p = Number(prices[l.type]); if (p > 0) l.unit = p; });

  /* nav buttons + dialog */
  const nav = $(".nav-right");
  nav.insertAdjacentHTML("afterbegin", '<button class="admin-btn" id="acctBtn" type="button" style="animation:none">👤 <span class="admin-text">Log in</span></button><button class="admin-btn" id="cartBtn" type="button" style="animation:none">🛒 <span id="cartCount">0</span></button>');
  document.body.insertAdjacentHTML("beforeend", '<dialog id="shopDialog" class="login-dialog" style="width:min(520px,94vw);max-height:92vh;overflow-y:auto"><div class="login-form" id="shopBody"></div></dialog>');
  const dlg = $("#shopDialog"), body = $("#shopBody");
  dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
  const badge = () => { $("#cartCount").textContent = cart.reduce((a, l) => a + l.qty, 0); };
  const say = t => { msg = t; const m = $("#shopMsg"); if (m) m.textContent = t; };
  const open = v => { view = v; msg = ""; draw(); if (!dlg.open) dlg.showModal(); refreshUser(); };
  $("#cartBtn").onclick = () => open("cart");
  $("#acctBtn").onclick = () => open(user ? "orders" : "login");
  badge();

  /* ---------- safety log-out after 30 minutes of no activity ---------- */
  let last = Date.now();
  const lastGet = () => { try { return Number(localStorage.getItem("nollyLast")) || 0; } catch (e) { return 0; } };
  const stamp = () => { last = Date.now(); try { localStorage.setItem("nollyLast", String(last)); } catch (e) {} };
  async function idleOut() {
    if (!user || idling) return;
    idling = true;
    try { await auth.signOut(); } catch (e) {}
    stamp(); idling = false;
    open("login");
    say("You were logged out after 30 minutes of no activity, to keep your account safe. Please log in again.");
  }
  const touch = () => {
    const n = Date.now();
    if (n - last < 5000) return;
    if (user && n - Math.max(last, lastGet()) > IDLE) { idleOut(); return; }
    stamp();
  };
  ["click", "keydown", "touchstart", "scroll", "mousemove", "pointerdown"].forEach(ev => window.addEventListener(ev, touch, { capture: true, passive: true }));
  const idleCheck = () => { if (user && Date.now() - Math.max(last, lastGet()) > IDLE) idleOut(); };
  setInterval(idleCheck, 30000);

  /* ---------- email verification ---------- */
  async function refreshUser() {
    if (!user || user.emailVerified) return;
    try { await user.reload(); if (user.emailVerified) { await user.getIdToken(true); if (dlg.open) draw(); } } catch (e) {}
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { idleCheck(); refreshUser(); } });
  window.addEventListener("focus", refreshUser);
  const warn = () => user && !user.emailVerified
    ? '<div style="border:1px solid #ffcf4d;background:rgba(255,207,77,.12);border-radius:12px;padding:12px;margin:10px 0;font-size:14px;color:#ffe9a8">⚠️ Please verify your email (<b>' + esc(user.email) + '</b>). We sent you a link. You can keep shopping, but you cannot confirm an order until it is verified.<br><button type="button" class="btn btn-outline" id="resendV" style="margin-top:8px;padding:8px 16px;font-size:13px">Resend link</button> <button type="button" class="login-close" style="position:static;font-size:13px" id="checkV">I have verified</button></div>'
    : "";

  /* ---------- account state + cart saved to the account ---------- */
  async function syncIn(u) {
    cartSynced = false;
    try {
      await pricesReady;
      const s = await db.collection("users").doc(u.uid).get();
      profile = s.exists ? s.data() : {};
      const key = l => JSON.stringify([l.type, l.title, l.qty, l.details]);
      const have = new Set(cart.map(key));
      (Array.isArray(profile.cart) ? profile.cart : []).forEach(l => {
        if (l && l.type && l.details && !have.has(key(l))) cart.push({ type: l.type, title: l.title, qty: Number(l.qty) || 0, unit: Number(l.unit) || 0, details: l.details, logo: null, needLogo: !!l.hadLogo });
      });
      if (user !== u) return;
      cartSynced = true; reprice(); save();
    } catch (e) { /* stays off so an empty cart never overwrites the saved one */ }
    if (user === u && dlg.open) draw();
  }

  auth.onAuthStateChanged(u => {
    user = u;
    $("#acctBtn .admin-text").textContent = u ? (u.displayName || "My account").split(" ")[0] : "Log in";
    if (u) {
      wasIn = true;
      const l = lastGet();
      if (l && Date.now() - l > IDLE) { idleOut(); return; }
      stamp(); syncIn(u);
    } else if (wasIn) {
      wasIn = false; cartSynced = false; profile = {}; myOrders = []; cart = [];
      try { localStorage.removeItem("nollyCart"); } catch (e) {}
      badge();
    }
    if (dlg.open) draw();
  });

  /* order form: capture "Add to cart" instead of sending straight away */
  document.addEventListener("click", e => { const b = e.target.closest("[data-order]"); if (b) { lastType = b.dataset.order; setTimeout(() => { const s = $("#orderForm .login-submit"); if (s) s.textContent = "Add to cart"; if (!$("#logoFile")) $("#orderFields").insertAdjacentHTML("beforeend", '<div><label for="logoFile">Your logo or design (optional picture)</label><input type="file" id="logoFile" accept="image/*"></div>'); }, 0); } }, true);
  document.addEventListener("submit", async e => {
    if (e.target.id !== "orderForm") return;
    e.stopImmediatePropagation(); e.preventDefault();
    const st = $("#orderStatus"), f = $("#orderFields"), details = {}; let qty = 0;
    f.querySelectorAll("[data-label]").forEach(el => { const v = el.value.trim(); if (v) { details[el.dataset.label] = v; if (el.dataset.label === "Quantity") qty = Number(v); } });
    const sz = []; f.querySelectorAll("[data-size]").forEach(el => { const n = Number(el.value); if (n > 0) { sz.push(el.dataset.size + " x " + n); qty += n; } });
    if (sz.length) details.Sizes = sz.join(", ");
    if (!(qty > 0)) { st.textContent = "Please enter the quantity (or sizes)."; return; }
    let logo = null; const lf = $("#logoFile");
    if (lf && lf.files[0]) { try { logo = await shrink(lf.files[0]); } catch (x) { st.textContent = "Could not read that picture. Try a JPG or PNG."; return; } }
    cart.push({ type: lastType, title: currentItem.title, qty, unit: Number(prices[lastType]) || 0, details, logo, needLogo: false });
    save(); $("#orderDialog").close(); $("#orderForm").reset(); open("cart");
  }, true);

  /* shrink a picture to about 300 KB so it fits in the database */
  const shrink = f => new Promise((res, rej) => { const u = URL.createObjectURL(f), i = new Image(); i.onerror = rej;
    i.onload = () => { let m = 1000, q = .85; for (;;) { const k = Math.min(1, m / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
      const d = c.toDataURL("image/jpeg", q); if (d.length < 350000 || m < 300) { URL.revokeObjectURL(u); return res(d); } m -= 150; q = .8; } }; i.src = u; });
  const total = () => cart.reduce((a, l) => a + l.qty * l.unit, 0);
  const lineHtml = (l, i, ed) => '<div style="border:1px solid rgba(226,178,76,.4);border-radius:12px;padding:12px;margin:8px 0;font-size:14px"><b style="color:var(--gold)">' + esc(l.title) + '</b> &middot; ' + l.qty + ' x ' + (l.unit ? R(l.unit) : "price TBC") + ' = <b>' + R(l.qty * l.unit) + '</b><br><span style="color:#dbe3ff">' +
    Object.keys(l.details).map(k => esc(k) + ": " + esc(l.details[k])).join("<br>") + "</span>" +
    (l.logo ? "<br>🖼️ Logo attached" : l.needLogo && ed ? '<br><span style="color:#ffcf4d">🖼️ Please add your logo again:</span><input type="file" accept="image/*" data-lf="' + i + '" style="font-size:12px;max-width:100%">' : "") +
    (ed ? '<br><button type="button" class="login-close" style="position:static;font-size:13px" data-rm="' + i + '">Remove</button>' : "") + "</div>";
  const fld = (id, label, type, ac) => '<label for="' + id + '">' + label + '</label><input id="' + id + '" type="' + type + '" autocomplete="' + (ac || "off") + '">';
  const progress = st => {
    const i = STEPS.indexOf(st);
    if (i < 0) return "<br>Status: " + esc(st);
    return '<div style="display:flex;gap:4px;margin:10px 0 4px">' + STEPS.map((s, k) => '<div style="flex:1;text-align:center;font-size:11px"><div style="height:6px;border-radius:4px;background:' + (k <= i ? "var(--gold)" : "rgba(255,255,255,.18)") + '"></div><div style="margin-top:4px;color:' + (k <= i ? "var(--gold)" : "#8f9ac9") + ";font-weight:" + (k === i ? 800 : 500) + '">' + s + "</div></div>").join("") + "</div>";
  };

  function draw() {
    if ((view === "orders" || view === "details") && !user) view = "login";
    let h = '<button type="button" class="login-close" id="shopX" aria-label="Close">✕</button>';
    if (view === "login" || view === "signup") {
      const su = view === "signup";
      h += "<h2>" + (su ? "Create account" : "Log in") + "</h2>" + (su ? fld("sName", "Your name", "text", "name") + fld("sPhone", "WhatsApp number", "tel", "tel") : "") + fld("sEmail", "Email", "email", "email") + fld("sPass", "Password (6+ characters)", "password", su ? "new-password" : "current-password") +
        '<button class="btn btn-primary login-submit" id="authGo" type="button">' + (su ? "Create my account" : "Log in") + '</button><button class="login-close" style="position:static;margin-top:8px;font-size:14px" id="swap" type="button">' + (su ? "Have an account? Log in" : "New here? Create an account") + "</button>" + (su ? "" : '<button class="login-close" style="position:static;font-size:14px" id="forgot" type="button">Forgot password?</button>') + '<p style="font-size:12px;color:#dbe3ff;margin-top:10px;line-height:1.5">🔒 Your password is protected by Google Firebase and Nolly never sees it. You are logged out automatically after 30 minutes of no activity.</p>';
    } else if (view === "orders") {
      h += "<h2>My orders</h2><p style='color:#dbe3ff;font-size:14px'>" + esc(user ? user.email : "") + "</p>" + warn() + '<div id="myOrders">Loading...</div><button class="btn btn-outline login-submit" id="goDetails" type="button">⚙️ My details</button><button class="btn btn-outline login-submit" id="logout" type="button" style="margin-top:8px">Log out</button>';
    } else if (view === "details") {
      h += "<h2>My details</h2>" + warn() + fld("dName", "Your name", "text", "name") + fld("dPhone", "WhatsApp number", "tel", "tel") +
        '<button class="btn btn-primary login-submit" id="saveDet" type="button">Save my details</button>' +
        "<p style='color:#dbe3ff;font-size:13px;margin-top:14px'>Email: <b>" + esc(user.email) + '</b></p><button class="btn btn-outline login-submit" id="pwLink" type="button" style="margin-top:8px">Email me a password-change link</button>' +
        '<button class="login-close" style="position:static;margin-top:10px;font-size:14px" id="backOrders" type="button">← Back to my orders</button>' +
        '<hr style="border:0;border-top:1px solid rgba(226,178,76,.3);margin:16px 0 8px"><p style="color:#dbe3ff;font-size:13px">Deleting your account removes your login and saved details. Your past orders stay in our records.</p>' +
        '<button class="login-submit" id="delAcct" type="button" style="background:#b3261e;color:#fff;border-radius:30px;padding:11px 22px;font-weight:700;margin-top:8px">Delete my account</button>';
    } else {
      reprice();
      h += "<h2>My cart</h2>" + warn() + (cart.length ? cart.map((l, i) => lineHtml(l, i, true)).join("") + '<p style="font-size:20px;text-align:right;margin-top:10px">Total: <b style="color:var(--gold)">' + R(total()) + '</b></p><button class="btn btn-primary login-submit" id="confirm" type="button">Confirm order</button>' : "<p>Your cart is empty. Pick a product in the gallery and press its button.</p>");
    }
    body.innerHTML = h + '<p class="login-status" id="shopMsg">' + esc(msg) + "</p>";
    if (view === "details") { $("#dName").value = profile.name || user.displayName || ""; $("#dPhone").value = profile.phone || ""; }
    if (view === "orders") loadOrders();
  }

  body.addEventListener("change", async e => {
    const i = e.target.dataset && e.target.dataset.lf;
    if (i === undefined || !e.target.files[0]) return;
    try { cart[+i].logo = await shrink(e.target.files[0]); cart[+i].needLogo = false; save(); draw(); } catch (x) { say("Could not read that picture. Try a JPG or PNG."); }
  });

  body.addEventListener("click", async e => {
    const id = e.target.id;
    if (id === "shopX") dlg.close();
    else if (e.target.dataset.rm !== undefined) { cart.splice(+e.target.dataset.rm, 1); save(); draw(); }
    else if (id === "swap") { view = view === "login" ? "signup" : "login"; draw(); }
    else if (id === "logout") { await auth.signOut(); dlg.close(); }
    else if (id === "goDetails") { view = "details"; msg = ""; draw(); }
    else if (id === "backOrders") { view = "orders"; msg = ""; draw(); }
    else if (id === "resendV") { user.sendEmailVerification().then(() => say("Link sent. Check your inbox and spam folder."), err => say(err.code === "auth/too-many-requests" ? "Please wait a few minutes before asking for another link." : "Could not send the link. Please try again.")); }
    else if (id === "checkV") {
      try { await user.reload(); if (user.emailVerified) await user.getIdToken(true); } catch (x) {}
      msg = user.emailVerified ? "Email verified. Thank you!" : "Not verified yet. Open the link in your email first."; draw();
    }
    else if (id === "saveDet") {
      const name = $("#dName").value.trim(), phone = $("#dPhone").value.trim();
      if (!name) return say("Please enter your name.");
      try {
        await user.updateProfile({ displayName: name });
        await db.collection("users").doc(user.uid).set({ name, phone, email: user.email }, { merge: true });
        profile = Object.assign({}, profile, { name, phone });
        $("#acctBtn .admin-text").textContent = name.split(" ")[0];
        say("Details saved.");
      } catch (x) { say("Could not save. Please try again."); }
    }
    else if (id === "pwLink") { auth.sendPasswordResetEmail(user.email).then(() => say("We emailed you a link to change your password."), () => say("Could not send the link. Please try again.")); }
    else if (id === "delAcct") {
      if (!confirm("Delete your account? This cannot be undone. Your past orders stay in our records.")) return;
      e.target.disabled = true;
      const ref = db.collection("users").doc(user.uid); let backup = null;
      try {
        const s = await ref.get(); backup = s.exists ? s.data() : null;
        await ref.delete();
        await user.delete();
        cart = []; cartSynced = false; try { localStorage.removeItem("nollyCart"); } catch (x) {} badge();
        open("login"); say("Your account has been deleted.");
      } catch (err) {
        if (backup) await ref.set(backup).catch(() => {});
        e.target.disabled = false;
        say(err.code === "auth/requires-recent-login" ? "For your safety, please log out and log in again, then try deleting again." : "Could not delete the account. Please try again.");
      }
    }
    else if (e.target.dataset.again !== undefined) {
      const o = myOrders[+e.target.dataset.again]; if (!o || !Array.isArray(o.lines)) return;
      await pricesReady;
      o.lines.forEach(l => cart.push({ type: l.type, title: l.title, qty: Number(l.qty) || 0, unit: Number(prices[l.type]) || 0, details: Object.assign({}, l.details), logo: null, needLogo: !!l.logo }));
      save(); open("cart"); say("Items added to your cart at today's prices.");
    }
    else if (id === "forgot") { const em = $("#sEmail").value.trim(); if (!em) return say("Type your email first."); auth.sendPasswordResetEmail(em).then(() => say("Reset link sent. Check your email."), () => say("Could not send the link.")); }
    else if (id === "authGo") {
      const em = $("#sEmail").value.trim(), pw = $("#sPass").value;
      stamp();
      try {
        let fresh = false;
        if (view === "signup") {
          const name = $("#sName").value.trim(); if (!name) return say("Please enter your name.");
          const c = await auth.createUserWithEmailAndPassword(em, pw);
          await c.user.updateProfile({ displayName: name });
          await db.collection("users").doc(c.user.uid).set({ name, phone: $("#sPhone").value.trim(), email: em });
          c.user.sendEmailVerification().catch(() => {});
          fresh = true;
        } else await auth.signInWithEmailAndPassword(em, pw);
        open(cart.length ? "cart" : "orders");
        if (fresh) say("Account created. We emailed you a link to verify your email.");
      } catch (err) { say(err.code === "auth/email-already-in-use" ? "That email already has an account. Log in instead." : err.code === "auth/weak-password" ? "Password must be 6+ characters." : "Could not continue. Check your email and password."); }
    } else if (id === "confirm") {
      if (!user) { open("login"); return say("Log in or create an account to confirm your order."); }
      try { await user.reload(); if (user.emailVerified) await user.getIdToken(true); } catch (x) {}
      if (!user.emailVerified) { draw(); return say("Please verify your email first. Open the link we emailed you, then press Confirm order again."); }
      reprice();
      if (cart.some(l => !l.unit)) return say("An item has no price yet. Please WhatsApp us for it.");
      e.target.disabled = true;
      const t = total(), snap = await db.collection("users").doc(user.uid).get().catch(() => null), p = snap && snap.exists ? snap.data().phone || "" : "";
      const text = ["*New order*", "Name: " + (user.displayName || user.email), p && "Phone: " + p].filter(Boolean).concat(cart.map(l => "- " + l.title + " x " + l.qty + " = " + R(l.qty * l.unit) + " (" + Object.keys(l.details).map(k => k + ": " + l.details[k]).join("; ") + ")"), ["TOTAL: " + R(t), "", "I will send my logo or design in this chat."]).join("\n");
      try {
        const ref = await db.collection("orders").add({ uid: user.uid, name: user.displayName || "", email: user.email, phone: p, item: cart.map(l => l.title + " x" + l.qty).join(", "), details: { Order: text }, lines: cart.map(l => ({ type: l.type, title: l.title, qty: l.qty, unit: l.unit, details: l.details, logo: !!(l.logo || l.needLogo) })), total: t, paid: 0, payments: [], status: "New", createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        window.open("https://wa.me/" + WA_NUMBER + "?text=" + encodeURIComponent(text), "_blank");
        for (const l of cart) if (l.logo) await db.collection("orderLogos").add({ orderId: ref.id, uid: user.uid, name: user.displayName || user.email, item: l.title, data: l.logo, createdAt: firebase.firestore.FieldValue.serverTimestamp() }).catch(() => {});
        cart = []; save(); open("orders");
      } catch (err) { e.target.disabled = false; say("Could not save the order. Please try again."); }
    }
  });

  function loadOrders() {
    db.collection("orders").where("uid", "==", user.uid).get().then(s => {
      const box = $("#myOrders"); if (!box) return;
      myOrders = s.docs.map(d => d.data()).sort((a, b) => (b.createdAt ? b.createdAt.seconds : 0) - (a.createdAt ? a.createdAt.seconds : 0));
      const t = myOrders.reduce((a, x) => a + (x.total || 0), 0);
      box.innerHTML = myOrders.length ? "<p>Total ordered: <b style='color:var(--gold)'>" + R(t) + "</b></p>" + myOrders.map((x, i) => '<div style="border:1px solid rgba(226,178,76,.4);border-radius:12px;padding:12px;margin:8px 0;font-size:14px"><b>' + esc(x.item) + "</b><br>Total " + R(x.total) + " &middot; Paid " + R(x.paid) + " &middot; Owing <b>" + R((x.total || 0) - (x.paid || 0)) + "</b>" +
        progress(x.status || "New") + (x.createdAt ? "Ordered " + x.createdAt.toDate().toLocaleDateString() : "") +
        (Array.isArray(x.lines) && x.lines.length ? '<br><button type="button" class="btn btn-outline" data-again="' + i + '" style="margin-top:8px;padding:8px 16px;font-size:13px">🔁 Order again</button>' : "") + "</div>").join("") : "<p>No orders yet.</p>";
    }).catch(() => { const box = $("#myOrders"); if (box) box.textContent = "Could not load your orders."; });
  }
})();
