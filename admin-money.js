/* Admin "Money" tab: prices, payments, expenses, totals. Loaded at the end of admin.html. */
(function () {
  if (typeof auth === "undefined" || !auth) return;
  const R = n => "R" + (Number(n) || 0).toFixed(2).replace(/\.00$/, "");
  const $ = id => document.getElementById(id);
  const TYPES = { golf: "Golf T-shirt", caps: "Cap", shawls: "Wedding shawl", bridal: "Bridal gown/robe", general: "Other / custom item" };
  const fv = firebase.firestore.FieldValue;
  let ords = [], exps = [], started = false;

  document.querySelector(".tabs").insertAdjacentHTML("beforeend", '<button class="tab" data-tab="money" type="button">💰 Money</button>');
  document.querySelector("main").insertAdjacentHTML("beforeend", '<section class="panel" id="tab-money" hidden><h2>Money</h2><p class="hint">Set your prices, record payments and expenses, and see what you have earned.</p>' +
    '<div class="card" id="mTotals"></div>' +
    '<div class="card"><h3 style="color:var(--gold)">Prices (per item)</h3><div class="grid2" id="priceBox"></div><button class="btn small" id="priceSave" type="button" style="margin-top:12px">Save prices</button><p class="msg" id="priceMsg"></p></div>' +
    '<div class="card"><h3 style="color:var(--gold)">Record a payment</h3><label for="payOrder">Order</label><select id="payOrder"></select><div class="grid2"><div><label for="payAmt">Amount (R)</label><input id="payAmt" type="number" min="1"></div><div><label for="payMethod">Method</label><select id="payMethod"><option>Cash</option><option>EFT</option><option>Card</option></select></div></div><button class="btn small" id="payBtn" type="button" style="margin-top:12px">Save payment</button><p class="msg" id="payMsg"></p></div>' +
    '<div class="card"><h3 style="color:var(--gold)">Add an expense</h3><div class="grid2"><div><label for="expWhat">What for</label><input id="expWhat" placeholder="e.g. Thread, shirts"></div><div><label for="expAmt">Amount (R)</label><input id="expAmt" type="number" min="1"></div></div><button class="btn small" id="expBtn" type="button" style="margin-top:12px">Save expense</button><p class="msg" id="expMsg"></p><div id="expList"></div></div>' +
    '<div class="card"><h3 style="color:var(--gold)">Who still owes you</h3><div id="owing"></div></div></section>');
  $("priceBox").innerHTML = Object.keys(TYPES).map(k => '<div><label for="pr_' + k + '">' + TYPES[k] + ' (R)</label><input id="pr_' + k + '" type="number" min="0"></div>').join("");

  document.addEventListener("click", e => {
    const t = e.target.closest(".tab"); if (!t) return;
    document.querySelectorAll(".panel").forEach(p => p.hidden = p.id !== "tab-" + t.dataset.tab);
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === t));
  });

  auth.onAuthStateChanged(u => {
    if (!u || started) return; started = true;
    db.collection("settings").doc("prices").get().then(d => { if (d.exists) Object.keys(TYPES).forEach(k => { $("pr_" + k).value = d.data()[k] || ""; }); }).catch(() => {});
    db.collection("orders").onSnapshot(s => { ords = s.docs.map(d => Object.assign({ id: d.id }, d.data())); draw(); });
    db.collection("expenses").orderBy("at", "desc").onSnapshot(s => { exps = s.docs.map(d => Object.assign({ id: d.id }, d.data())); draw(); });
  });

  function draw() {
    const live = ords.filter(o => o.status !== "Cancelled"), pays = [].concat(...ords.map(o => o.payments || []));
    const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
    const got = ords.reduce((a, o) => a + (o.paid || 0), 0), month = pays.filter(p => p.date >= m0.getTime()).reduce((a, p) => a + p.amount, 0);
    const owed = live.reduce((a, o) => a + Math.max(0, (o.total || 0) - (o.paid || 0)), 0), ex = exps.reduce((a, x) => a + x.amount, 0);
    const box = (l, v, c) => '<div style="flex:1;min-width:140px"><div style="font-size:12px;color:var(--muted)">' + l + '</div><div style="font-size:24px;font-weight:800;color:' + (c || "var(--gold)") + '">' + R(v) + "</div></div>";
    $("mTotals").innerHTML = '<div style="display:flex;gap:16px;flex-wrap:wrap">' + box("Money received (all time)", got) + box("Received this month", month) + box("Still owed to you", owed, "#ffb86b") + box("Expenses", ex, "#ff9b94") + box("Profit (received − expenses)", got - ex, got - ex >= 0 ? "#7be495" : "#ff9b94") + "</div>";
    const open = live.filter(o => (o.total || 0) > (o.paid || 0));
    $("payOrder").innerHTML = open.map(o => '<option value="' + o.id + '">' + esc((o.name || o.email || "Customer") + " - " + (o.item || "")) + " (owes " + R(o.total - (o.paid || 0)) + ")</option>").join("") || "<option value=''>No unpaid orders</option>";
    $("owing").innerHTML = open.map(o => "<p>" + esc(o.name || o.email) + ": <b>" + R(o.total - (o.paid || 0)) + "</b> of " + R(o.total) + "</p>").join("") || "<p>Nobody owes you anything.</p>";
    $("expList").innerHTML = exps.slice(0, 15).map(x => "<p>" + new Date(x.at).toLocaleDateString() + " · " + esc(x.what) + " · <b>" + R(x.amount) + '</b> <button class="link" type="button" data-delexp="' + x.id + '">delete</button></p>').join("");
  }

  $("priceSave").onclick = () => { const d = {}; Object.keys(TYPES).forEach(k => d[k] = Number($("pr_" + k).value) || 0); db.collection("settings").doc("prices").set(d).then(() => setMsg($("priceMsg"), "Prices saved."), () => setMsg($("priceMsg"), "Could not save.", true)); };
  $("payBtn").onclick = () => { const id = $("payOrder").value, a = Number($("payAmt").value); if (!id || !(a > 0)) return setMsg($("payMsg"), "Choose an order and an amount.", true);
    db.collection("orders").doc(id).update({ paid: fv.increment(a), payments: fv.arrayUnion({ amount: a, method: $("payMethod").value, date: Date.now() }) }).then(() => { $("payAmt").value = ""; setMsg($("payMsg"), "Payment saved."); }, () => setMsg($("payMsg"), "Could not save.", true)); };
  $("expBtn").onclick = () => { const w = $("expWhat").value.trim(), a = Number($("expAmt").value); if (!w || !(a > 0)) return setMsg($("expMsg"), "Enter what for and the amount.", true);
    db.collection("expenses").add({ what: w, amount: a, at: Date.now() }).then(() => { $("expWhat").value = $("expAmt").value = ""; setMsg($("expMsg"), "Saved."); }, () => setMsg($("expMsg"), "Could not save.", true)); };
  $("expList").addEventListener("click", e => { const id = e.target.dataset.delexp; if (id && confirm("Delete this expense?")) db.collection("expenses").doc(id).delete(); });
})();

/* Admin "Logos" tab: pictures customers uploaded with their orders. */
(function () {
  if (typeof auth === "undefined" || !auth) return;
  document.querySelector(".tabs").insertAdjacentHTML("beforeend", '<button class="tab" data-tab="logos" type="button">🖼️ Logos</button>');
  document.querySelector("main").insertAdjacentHTML("beforeend", '<section class="panel" id="tab-logos" hidden><h2>Customer logos</h2><p class="hint">Pictures customers attached to their orders. Press Download to save one for printing.</p><div id="logoList"></div></section>');
  let started = false;
  auth.onAuthStateChanged(u => {
    if (!u || started) return; started = true;
    db.collection("orderLogos").orderBy("createdAt", "desc").onSnapshot(s => {
      document.getElementById("logoList").innerHTML = s.docs.map(d => { const x = d.data(); return '<div class="card" style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><img src="' + x.data + '" alt="" style="height:90px;border-radius:8px;background:#fff"><div><b>' + esc(x.name) + "</b><br>" + esc(x.item) + (x.createdAt ? "<br>" + x.createdAt.toDate().toLocaleDateString() : "") + '<br><a class="btn ghost small" download="logo-' + esc((x.name || "customer").replace(/\W+/g, "-")) + '.jpg" href="' + x.data + '">Download</a></div></div>'; }).join("") || "<p>No logos yet.</p>";
    });
  });
})();

/* Admin "Customers" tab (best customers first) and "Messages" tab (ready-made WhatsApp messages). */
(function () {
  if (typeof auth === "undefined" || !auth) return;
  const R = n => "R" + (Number(n) || 0).toFixed(2).replace(/\.00$/, "");
  const $ = id => document.getElementById(id);
  let ords = [], started = false, edited = false;

  document.querySelector(".tabs").insertAdjacentHTML("beforeend", '<button class="tab" data-tab="customers" type="button">👥 Customers</button><button class="tab" data-tab="messages" type="button">💬 Messages</button>');
  document.querySelector("main").insertAdjacentHTML("beforeend",
    '<section class="panel" id="tab-customers" hidden><h2>Customers</h2><p class="hint">Everyone who has ordered, best customers first. Cancelled orders are not counted.</p><div id="custList"></div></section>' +
    '<section class="panel" id="tab-messages" hidden><h2>WhatsApp messages</h2><p class="hint">Pick an order, choose a message, and WhatsApp opens with it already written. Nothing is sent until you press send in WhatsApp. The order must have a phone number saved.</p>' +
    '<div class="card"><label for="msgOrder">Order</label><select id="msgOrder"></select>' +
    '<label for="msgType">Message</label><select id="msgType"><option value="ready">Order is ready</option><option value="reminder">Payment reminder</option><option value="thanks">Thank you</option></select>' +
    '<label for="msgText">Message (you can change the words)</label><textarea id="msgText" style="min-height:130px"></textarea>' +
    '<button class="btn wa" id="msgGo" type="button" style="margin-top:12px">Open WhatsApp</button><p class="msg" id="msgNote"></p></div></section>');

  auth.onAuthStateChanged(u => {
    if (!u || started) return; started = true;
    db.collection("orders").orderBy("createdAt", "desc").onSnapshot(s => { ords = s.docs.map(d => Object.assign({ id: d.id }, d.data())); drawCust(); drawMsgOrders(); });
  });

  function drawCust() {
    const by = {};
    ords.forEach(o => {
      const k = o.uid || (o.email || "").toLowerCase() || o.name || o.id;
      const c = by[k] || (by[k] = { name: "", email: "", phone: "", n: 0, total: 0, paid: 0, owed: 0 });
      c.name = c.name || o.name || ""; c.email = c.email || o.email || ""; c.phone = c.phone || o.phone || "";
      c.paid += o.paid || 0;
      if (o.status !== "Cancelled") { c.n++; c.total += o.total || 0; c.owed += Math.max(0, (o.total || 0) - (o.paid || 0)); }
    });
    const list = Object.values(by).sort((a, b) => b.total - a.total);
    const stat = (l, v, c) => '<div style="flex:1;min-width:90px"><div style="font-size:11px;color:var(--muted)">' + l + '</div><div style="font-size:17px;font-weight:800;color:' + (c || "var(--gold)") + '">' + v + "</div></div>";
    $("custList").innerHTML = list.map((c, i) => {
      const intl = toIntl(c.phone);
      return '<div class="card"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><b style="font-size:17px">' + (i === 0 ? "⭐ " : "#" + (i + 1) + " ") + esc(c.name || c.email || "Customer") + "</b><br><span style=\"color:var(--muted);font-size:13px\">" + esc(c.email) + (c.phone ? " &middot; " + esc(c.phone) : "") + "</span></div>" +
        (intl ? '<a class="btn wa small" target="_blank" rel="noopener noreferrer" href="https://wa.me/' + intl + '">WhatsApp</a>' : "") + "</div>" +
        '<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:12px">' + stat("Orders", c.n) + stat("Total ordered", R(c.total)) + stat("Total paid", R(c.paid), "#7be495") + stat("Owes", R(c.owed), c.owed > 0 ? "#ffb86b" : "#7be495") + "</div></div>";
    }).join("") || '<div class="card">No customers yet.</div>';
  }

  function build(o, type) {
    const first = String(o.name || "").trim().split(/\s+/)[0] || "there", owe = Math.max(0, (o.total || 0) - (o.paid || 0)), item = o.item || "order";
    if (type === "ready") return "Hi " + first + ", your order (" + item + ") from Nolly Printing & Embroidery is ready for collection. " + (owe > 0 ? "The balance of " + R(owe) + " is payable when you collect. " : "") + "Thank you!";
    if (type === "reminder") return "Hi " + first + ", a friendly reminder from Nolly Printing & Embroidery: " + (owe > 0 ? R(owe) + " is still outstanding on your order (" + item + "). Total " + R(o.total) + ", paid " + R(o.paid || 0) + ". Thank you!" : "your order (" + item + ") is fully paid. Thank you!");
    return "Hi " + first + ", thank you for your order from Nolly Printing & Embroidery! We really appreciate your support. 💛";
  }
  const cur = () => ords.find(o => o.id === $("msgOrder").value);
  function fillText() { const o = cur(); $("msgText").value = o ? build(o, $("msgType").value) : ""; edited = false; }
  function drawMsgOrders() {
    const keep = $("msgOrder").value, live = ords.filter(o => o.status !== "Cancelled");
    $("msgOrder").innerHTML = live.map(o => '<option value="' + esc(o.id) + '">' + esc((o.name || o.email || "Customer") + " - " + (o.item || "")) + " (" + esc(o.status || "New") + ")" + (o.phone ? "" : " - no phone") + "</option>").join("") || "<option value=''>No orders yet</option>";
    if (keep && live.some(o => o.id === keep)) $("msgOrder").value = keep;
    if (!edited) fillText();
  }
  $("msgOrder").addEventListener("change", fillText);
  $("msgType").addEventListener("change", fillText);
  $("msgText").addEventListener("input", () => { edited = true; });
  $("msgGo").onclick = () => {
    const o = cur(); if (!o) return setMsg($("msgNote"), "Choose an order first.", true);
    const intl = toIntl(o.phone); if (!intl) return setMsg($("msgNote"), "This order has no phone number saved, so WhatsApp cannot open.", true);
    setMsg($("msgNote"), "");
    window.open("https://wa.me/" + intl + "?text=" + encodeURIComponent($("msgText").value), "_blank", "noopener");
  };
})();
