/* Hiring Dashboard — client. Self-contained: data comes from and is saved to this app. */
const FILLED = new Set(["joined", "offer accepted", "joining completed"]);
const DEAD   = new Set(["closed", "position no longer required"]);
const FUNNEL = ["Sourcing", "Interviewing", "Offer", "Joined"];
const RAG_META = {
  g: {label: "On track", sub: "Active & progressing", color: "var(--g)"},
  a: {label: "Attention", sub: "On hold / pending", color: "var(--a)"},
  r: {label: "Closed", sub: "Filled won or dropped", color: "var(--r)"},
};
const REQUESTERS = ["Nitin", "Kam", "Zee", "Nitheesh", "Shailen", "Gabe", "Tanmay",
  "Penelope Evans", "Victoria Arnison", "Lauren Bullock", "Sara Diaz", "Annie Poole",
  "Ilona Derzhynska", "Helen Bowen", "Mark Seagrave"];
const APPROVERS = ["Nitin", "Kam", "Zee", "Nitheesh"];
const BASE_BRANDS = ["Missguided", "Missguided x Playboy", "Sumwon Women", "Sumwon Men",
  "Sumwon Men x Playboy", "Sumwon Kids", "Aiirz", "Baby Phat", "KIZN", "KSTM",
  "11SKNDS", "BALR.", "Everlast", "Central", "TBC"];
const BASE_FUNCS = ["Design", "Buying", "Merch", "Marketing", "Digital Trade",
  "Operations", "Finance", "IT", "Tech", "Studio", "Pricing", "HR", "People", "Legal", "C-suite"];

let state = {roles: [], fx: 4.7};
let filterStatus = "all", searchTerm = "", editingRef = null;

const initials = n => (n || "").split(/[\s×x]+/).filter(Boolean).slice(0, 2).map(w => w[0]).join("").toUpperCase();
const esc = s => (s || "").replace(/[&<>"]/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c]));
const uniq = a => [...new Set(a.filter(Boolean))];
const isActive = r => !FILLED.has((r.status || "").toLowerCase()) && !DEAD.has((r.status || "").toLowerCase());

/* ---------------- data ---------------- */
async function fetchData() {
  try {
    const data = await (await fetch("/api/roles")).json();
    state.roles = data.roles || [];
    state.fx = data.fx_gbp_aed || 4.7;
    document.getElementById("sync-text").textContent =
      state.roles.length ? "Saved · " + state.roles.length + " roles" : "No roles yet";
    populateForm();
    renderSummary();
    renderTable();
  } catch (e) {
    document.getElementById("summary-body").innerHTML =
      '<div class="loading">Could not reach the server. ' + esc(e.message) + '</div>';
  }
}

/* ---------------- nav ---------------- */
function go(view) {
  document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
  document.getElementById("view-" + view).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(n => n.classList.toggle("active", n.dataset.view === view));
  const t = {summary: ["Hiring", "Summary"], requisitions: ["Live", "Requisitions"],
             add: ["New", "Requisition"], backups: ["Data", "Backups"]}[view];
  document.getElementById("mh-title").innerHTML = t[0] + ' <i>' + t[1] + '</i>';
  if (view === "backups") loadBackups();
  window.scrollTo({top: 0, behavior: "smooth"});
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-view]");
  if (!el) return;
  if (el.dataset.view === "add") startAdd();
  else go(el.dataset.view);
});

/* ---------------- summary ---------------- */
function renderSummary() {
  const roles = state.roles;
  const active = roles.filter(isActive);
  const pipeline = roles.filter(r => ["Sourcing", "Interviewing", "Offer"].includes(r.stage));
  const onHold = roles.filter(r => r.stage === "Holding");
  const joined = roles.filter(r => FILLED.has((r.status || "").toLowerCase()));
  const awaiting = roles.filter(r => !r.approvedBy && isActive(r));
  const budgetAED = active.reduce((s, r) => s + (r.budgetAED || 0), 0);

  const kpis = [
    {n: active.length, l: "Open roles", s: budgetAED ? "≈ AED " + (budgetAED / 1e6).toFixed(2) + "M budget*" : (active.length ? "across " + uniq(active.map(r => r.brand)).length + " brands" : "none yet")},
    {n: pipeline.length, l: "In pipeline", s: "sourcing → offer"},
    {n: onHold.length, l: "On hold", s: "paused reqs", c: "warn"},
    {n: joined.length, l: "Joined / offered", s: "<b>closed won</b>"},
    {n: awaiting.length, l: "Awaiting approval", s: awaiting.length ? "needs sign-off" : "all cleared", c: awaiting.length ? "warn" : ""},
  ];

  const counts = FUNNEL.map(s => roles.filter(r => r.stage === s).length);
  const fmax = Math.max(...counts, 1);
  const rc = {g: active.filter(r => r.rag === "g").length, a: active.filter(r => r.rag === "a").length, r: roles.filter(r => r.rag === "r").length};
  const donutTot = active.length || 1;
  const gP = rc.g / donutTot * 100, aP = rc.a / donutTot * 100;

  document.getElementById("summary-body").innerHTML = `
    <div class="section-label">Headline metrics</div>
    <div class="kpis">${kpis.map(k => `
      <div class="kpi ${k.c || ''}"><div class="k-label">${k.l}</div>
        <div class="k-num">${k.n}</div><div class="k-sub">${k.s}</div></div>`).join("")}</div>

    <div class="section-label">Pipeline &amp; status</div>
    <div class="grid-2">
      <div class="panel"><h3>Recruitment funnel</h3><div class="p-sub">Roles by live stage</div>
        <div class="funnel">${FUNNEL.map((s, i) => `
          <div class="fn-row"><div class="fn-name">${s}</div>
            <div class="fn-bar"><div class="fn-fill" style="width:${Math.max(counts[i] / fmax * 100, 4)}%"></div></div>
            <div class="fn-val">${counts[i]}</div></div>`).join("")}</div></div>
      <div class="panel"><h3>Status health</h3><div class="p-sub">RAG across active roles</div>
        <div class="donut-wrap">
          <div class="donut" style="background:conic-gradient(var(--g) 0 ${gP}%, var(--a) ${gP}% ${gP + aP}%, var(--r) ${gP + aP}% 100%)">
            <div class="d-center"><b>${active.length}</b><span>Active</span></div></div>
          <div class="legend">${["g", "a", "r"].map(k => `
            <div class="lg"><span class="sw" style="background:${RAG_META[k].color}"></span>
              <div><div>${RAG_META[k].label}</div><small>${RAG_META[k].sub}</small></div>
              <span class="lg-n">${rc[k]}</span></div>`).join("")}</div></div></div>
    </div>

    <div class="section-label">Distribution</div>
    <div class="grid-2b">
      <div class="panel"><h3>Roles by brand</h3><div class="p-sub">Active roles</div>
        <div class="bars">${barsHtml(active, "brand")}</div></div>
      <div class="panel"><h3>Roles by function</h3><div class="p-sub">Active roles</div>
        <div class="bars">${barsHtml(active, "func")}</div></div>
    </div>

    <div class="section-label">Recent activity</div>
    <div class="panel"><div class="feed">${feedHtml(roles)}</div></div>
    <div style="height:40px"></div>
    ${budgetAED ? '<p style="font-size:11px;color:var(--muted);padding:0 2px 30px">*Budget is a rough AED equivalent (GBP converted at ' + state.fx + '), for scale only.</p>' : ''}`;
}

function barsHtml(rows, key) {
  const map = {};
  rows.forEach(r => { const k = r[key] || "—"; map[k] = (map[k] || 0) + 1; });
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (!entries.length) return '<div style="color:var(--muted);font-size:12.5px">No roles yet.</div>';
  const max = Math.max(...entries.map(e => e[1]), 1);
  return entries.map(([name, n]) => `
    <div class="bar-row"><div class="b-name" title="${esc(name)}">${esc(name)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${n / max * 100}%"></div></div>
      <div class="b-val">${n}</div></div>`).join("");
}

function feedHtml(roles) {
  const items = [];
  roles.slice(0, 3).forEach(r =>
    items.push({rag: r.rag, txt: `<b>${esc(r.ref)}</b> ${esc(r.role)} · <b>${esc(r.brand)}</b>`,
      meta: (r.approvedBy ? "Approved by " + esc(r.approvedBy) : "Requested by " + esc(r.requestedBy) + " · awaiting approval")}));
  roles.filter(r => r.stage === "Offer").slice(0, 2).forEach(r =>
    items.push({rag: "g", txt: `<b>${esc(r.role)}</b> at <b>offer</b> · ${esc(r.brand)}`, meta: esc(r.updateHR || r.status)}));
  if (!items.length) items.push({rag: "a", txt: "No requisitions yet", meta: "Add one to get started"});
  return items.slice(0, 6).map(f => `
    <div class="feed-item"><span class="feed-dot" style="background:${RAG_META[f.rag].color}"></span>
      <div><div class="f-txt">${f.txt}</div><div class="f-meta">${f.meta}</div></div></div>`).join("");
}

/* ---------------- table ---------------- */
function renderTable() {
  const q = searchTerm.toLowerCase();
  const rows = state.roles.filter(r => {
    const okS = filterStatus === "all" || r.rag === filterStatus;
    const okQ = !q || [r.role, r.brand, r.func, r.location, r.requestedBy, r.approvedBy, r.ref, r.status].join(" ").toLowerCase().includes(q);
    return okS && okQ;
  });
  const pc = {High: "hi", Medium: "md", Low: "lo"};
  const body = rows.map(r => `
    <tr>
      <td class="ref">${esc(r.ref)}</td>
      <td class="role-cell"><b>${esc(r.role)}</b><small>${esc(r.level || "")}</small></td>
      <td><span class="tag">${esc(r.brand || "—")}</span></td>
      <td>${esc(r.location || "—")}</td>
      <td>${esc(r.func || "—")}</td>
      <td><span class="pill ${r.rag}"><span class="pd"></span>${esc(r.status || "—")}</span></td>
      <td><span class="prio ${pc[r.prioBand] || 'md'}">${esc(r.prio || r.prioBand)}</span></td>
      <td>${esc(r.budget || "—")}</td>
      <td>${personCell(r.requestedBy)}</td>
      <td>${r.approvedBy ? personCell(r.approvedBy, true) : '<span class="pill a"><span class="pd"></span>Pending</span>'}</td>
      <td style="max-width:220px;white-space:normal">${esc(r.updateHR || "")}</td>
      <td><div class="links">
        ${r.jd ? `<a class="lnk" href="${esc(r.jd)}" target="_blank" rel="noopener">JD</a>` : ''}
        <button class="lnk edit" data-edit="${esc(r.ref)}" title="Edit requisition"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></button>
        <button class="lnk del" data-del="${esc(r.ref)}" title="Delete requisition"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg></button>
      </div></td>
    </tr>`).join("");
  document.getElementById("table-body").innerHTML = body ||
    '<tr><td colspan="12" style="text-align:center;color:var(--muted);padding:44px">No requisitions yet. Add your first from the top-right.</td></tr>';
}
function personCell(name, gold) {
  if (!name) return '<span class="dash">—</span>';
  return `<div class="person"><span class="av"${gold ? ' style="background:var(--gold)"' : ''}>${initials(name)}</span>${esc(name)}</div>`;
}

document.getElementById("status-chips").addEventListener("click", e => {
  const c = e.target.closest(".chip"); if (!c) return;
  document.querySelectorAll("#status-chips .chip").forEach(x => x.classList.remove("active"));
  c.classList.add("active"); filterStatus = c.dataset.status; renderTable();
});
document.getElementById("search").addEventListener("input", e => { searchTerm = e.target.value; renderTable(); });

document.getElementById("table-body").addEventListener("click", async e => {
  const edit = e.target.closest("[data-edit]");
  if (edit) { openEdit(edit.dataset.edit); return; }
  const b = e.target.closest("[data-del]"); if (!b) return;
  const ref = b.dataset.del;
  if (!confirm("Delete " + ref + "? This can't be undone.")) return;
  try {
    await fetch("/api/roles/" + encodeURIComponent(ref), {method: "DELETE"});
    await fetchData();
    toast(ref + " deleted");
  } catch (err) { toast("Delete failed", true); }
});

/* ---------------- add role ---------------- */
function fill(id, values, placeholder) {
  const sel = document.getElementById(id);
  const cur = sel.value;
  sel.innerHTML = (placeholder ? `<option value="">${placeholder}</option>` : "") +
    values.map(v => `<option>${esc(v)}</option>`).join("");
  if (cur) sel.value = cur;
}
function populateForm() {
  const brands = uniq([...BASE_BRANDS, ...state.roles.map(r => r.brand)]).sort();
  const funcs = uniq([...BASE_FUNCS, ...state.roles.map(r => r.func)]).sort();
  fill("f-brand", brands, "Select brand…");
  fill("f-func", funcs);
  fill("f-req", REQUESTERS, "Select…");
  fill("f-app", APPROVERS, "Pending approval");
}

const val = id => document.getElementById(id).value.trim();

/* switch the shared form between "add" and "edit" */
function setFormMode(mode) {
  document.getElementById("form-title").textContent = mode === "edit" ? "Edit requisition" : "New requisition";
  document.getElementById("save-label").textContent = mode === "edit" ? "Save changes" : "Save requisition";
}
function setSel(id, value) {
  const sel = document.getElementById(id);
  if (value && ![...sel.options].some(o => o.value === value || o.text === value))
    sel.insertAdjacentHTML("beforeend", `<option>${esc(value)}</option>`);
  sel.value = value || "";
}
function resetForm() {
  ["f-role", "f-budget", "f-jd", "f-notes", "f-target"].forEach(id => document.getElementById(id).value = "");
  document.getElementById("f-count").value = 1;
  document.getElementById("f-brand").value = "";
  document.getElementById("f-func").selectedIndex = 0;
  document.getElementById("f-level").value = "Senior";
  document.getElementById("f-loc").value = "DXB";
  document.getElementById("f-prio-code").value = "p1";
  document.getElementById("f-req").value = "";
  document.getElementById("f-app").value = "";
  document.getElementById("f-stage").value = "Requested";
}
function startAdd() {
  editingRef = null;
  resetForm();
  setFormMode("add");
  go("add");
}
function openEdit(ref) {
  const r = state.roles.find(x => x.ref === ref);
  if (!r) return;
  editingRef = ref;
  document.getElementById("f-role").value = r.role || "";
  document.getElementById("f-budget").value = r.budget || "";
  document.getElementById("f-target").value = r.target || "";
  document.getElementById("f-jd").value = r.jd || "";
  document.getElementById("f-notes").value = r.updateHR || "";
  document.getElementById("f-count").value = 1;
  setSel("f-brand", r.brand);
  setSel("f-func", r.func);
  setSel("f-level", r.level || "Senior");
  setSel("f-loc", r.location || "DXB");
  setSel("f-prio-code", r.prio || "p1");
  setSel("f-req", r.requestedBy);
  setSel("f-app", r.approvedBy || "");
  setSel("f-stage", r.status || "Requested");
  setFormMode("edit");
  go("add");
}

document.getElementById("save-role").addEventListener("click", async () => {
  const payload = {
    role: val("f-role"), brand: val("f-brand"), func: val("f-func"), level: val("f-level"),
    location: val("f-loc"), budget: val("f-budget"), prio: val("f-prio-code"),
    requestedBy: val("f-req"), approvedBy: val("f-app"), target: val("f-target"),
    jd: val("f-jd"), stage: val("f-stage"), notes: val("f-notes"),
  };
  if (!payload.role || !payload.brand || !payload.requestedBy)
    return toast("Add role title, brand and requester", true);
  const editing = editingRef;
  const btn = document.getElementById("save-role"); btn.disabled = true;
  try {
    const res = await fetch(editing ? "/api/roles/" + encodeURIComponent(editing) : "/api/roles",
      {method: editing ? "PUT" : "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(payload)});
    const out = await res.json();
    if (!res.ok) throw new Error(out.error || "Save failed");
    editingRef = null;
    setFormMode("add");
    await fetchData();
    toast(out.ref + (editing ? " — changes saved" : " — " + payload.role + " saved"));
    go("requisitions");
  } catch (e) { toast(e.message, true); }
  finally { btn.disabled = false; }
});

/* ---------------- backups + restore ---------------- */
async function loadBackups() {
  const list = document.getElementById("bk-list");
  list.innerHTML = '<div class="bk-empty">Loading…</div>';
  try {
    const data = await (await fetch("/api/backups")).json();
    document.getElementById("bk-note").textContent =
      `A full JSON snapshot is emailed to ${(data.email || []).join(", ") || "(no recipient set)"} every day at ${String(data.hour).padStart(2, "0")}:00 ${data.tz}. Download or restore any time.`;
    const b = data.backups || [];
    list.innerHTML = b.length ? b.map(f => `
      <div class="bk-row">
        <span class="bk-name">${esc(f.name)}</span>
        <span>${f.size_kb} KB</span>
        <span style="color:var(--muted)">${esc(f.modified)}</span>
        <span style="display:flex;gap:6px;justify-content:flex-end">
          <a class="lnk sheet" href="/api/backups/${encodeURIComponent(f.name)}">Download</a>
          <button class="lnk" data-restore="${esc(f.name)}">Restore</button>
        </span>
      </div>`).join("") :
      '<div class="bk-empty">No snapshots saved yet. The daily email still runs — use “Download backup now” for an instant copy.</div>';
  } catch (e) {
    list.innerHTML = '<div class="bk-empty">Could not load backups: ' + esc(e.message) + '</div>';
  }
}
document.getElementById("dl-now").addEventListener("click", () => {
  window.location = "/api/backup/download"; toast("Downloading snapshot…");
});
document.getElementById("run-backup").addEventListener("click", async () => {
  toast("Running backup…");
  try {
    const out = await (await fetch("/api/backup/run", {method: "POST"})).json();
    toast(out.emailed === true ? "Backup saved + emailed" : "Backup saved (email: " + out.emailed + ")");
    loadBackups();
  } catch (e) { toast("Backup failed: " + e.message, true); }
});
document.getElementById("bk-list").addEventListener("click", async e => {
  const b = e.target.closest("[data-restore]"); if (!b) return;
  if (!confirm("Restore " + b.dataset.restore + "? This replaces all current data.")) return;
  try {
    const out = await (await fetch("/api/restore/" + encodeURIComponent(b.dataset.restore), {method: "POST"})).json();
    if (out.error) throw new Error(out.error);
    await fetchData(); toast("Restored " + out.restored + " roles");
  } catch (err) { toast("Restore failed: " + err.message, true); }
});
document.getElementById("restore-file").addEventListener("change", async e => {
  const file = e.target.files[0]; if (!file) return;
  if (!confirm("Restore from " + file.name + "? This replaces all current data.")) { e.target.value = ""; return; }
  const fd = new FormData(); fd.append("file", file);
  try {
    const out = await (await fetch("/api/restore", {method: "POST", body: fd})).json();
    if (out.error) throw new Error(out.error);
    await fetchData(); toast("Restored " + out.restored + " roles");
  } catch (err) { toast("Restore failed: " + err.message, true); }
  finally { e.target.value = ""; }
});

/* ---------------- toast ---------------- */
let toastT;
function toast(msg, bad) {
  const t = document.getElementById("toast");
  document.getElementById("toast-msg").textContent = msg;
  t.querySelector(".t-dot").style.background = bad ? "var(--r)" : "var(--g)";
  t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2800);
}

fetchData();
