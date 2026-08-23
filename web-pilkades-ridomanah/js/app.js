const HARI_H = new Date("2026-09-20T07:00:00+07:00");

const state = {
  dps: [],
  tps: [],
  rtrw: [],
  rw: [],
  site: null,
  stats: null,
};

function $(id) {
  return document.getElementById(id);
}

function fmt(n) {
  return Number(n).toLocaleString("id-ID");
}

function maskId(id) {
  const s = String(id || "");
  if (s.length < 8) return s;
  return s.slice(0, 4) + "••••••••" + s.slice(-4);
}

function todayISO() {
  const d = new Date();
  const z = new Date(d.getTime() + 7 * 3600 * 1000);
  return z.toISOString().slice(0, 10);
}

function statusTahapan(t, today) {
  if (today < t.mulai) return "soon";
  if (today > t.selesai) return "done";
  return "run";
}

function labelStatus(s) {
  if (s === "done") return "Selesai";
  if (s === "run") return "Berjalan";
  return "Mendatang";
}

function formatRentang(t) {
  const opts = { day: "numeric", month: "short" };
  const a = new Date(t.mulai + "T00:00:00");
  const b = new Date(t.selesai + "T00:00:00");
  if (t.mulai === t.selesai) {
    return a.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }
  return `${a.toLocaleDateString("id-ID", opts)} – ${b.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}`;
}

function tickCountdown() {
  const now = new Date();
  let diff = HARI_H - now;
  if (diff < 0) diff = 0;
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  $("cd-d").textContent = d;
  $("cd-h").textContent = String(h).padStart(2, "0");
  $("cd-m").textContent = String(m).padStart(2, "0");
  $("cd-s").textContent = String(sec).padStart(2, "0");
}

function showPage(id) {
  document.querySelectorAll(".page").forEach((p) => p.classList.toggle("active", p.id === id));
  document.querySelectorAll("nav.main a").forEach((a) => a.classList.toggle("active", a.dataset.page === id));
}

function route() {
  const id = (location.hash || "#beranda").slice(1) || "beranda";
  showPage(id);
}

function tahapItem(t, today) {
  const st = statusTahapan(t, today);
  return `<li>
    <div class="when">${formatRentang(t)}</div>
    <div class="dot ${st}"></div>
    <div>
      <span class="st st-${st}">${labelStatus(st)}</span>
      <strong style="display:block;margin-top:4px">${t.nama}</strong>
      <span class="muted">${t.fase}</span>
    </div>
  </li>`;
}

function renderBeranda() {
  const today = todayISO();
  const running = state.site.tahapan.filter((t) => statusTahapan(t, today) === "run");
  const pill = $("stage-now");
  if (running.length) {
    pill.querySelector("span").textContent = "Berjalan: " + running.map((t) => t.nama).join(" · ");
  } else {
    const next = state.site.tahapan.find((t) => statusTahapan(t, today) === "soon");
    pill.innerHTML = next ? `<span>Berikutnya: ${next.nama}</span>` : "<span>Tahapan berjalan selesai</span>";
  }
  $("tahapan-berjalan").innerHTML = (running.length ? running : state.site.tahapan.slice(0, 3))
    .map((t) => tahapItem(t, today))
    .join("");
  $("sambutan").innerHTML = state.site.sambutan.map((p) => `<p>${p}</p>`).join("");
  const s = state.stats || {};
  if (s.total != null) {
    $("stat-total").textContent = fmt(s.total);
    $("stat-l").textContent = fmt(s.laki);
    $("stat-p").textContent = fmt(s.perempuan);
    $("stat-dptb").textContent = fmt(s.dptb || 0);
    $("stat-cap").textContent = "Pemilih terdaftar (DPS + DPTb + data baru)";
    $("data-status").innerHTML = `Status data: <strong>DPS ${fmt(s.dps || 0)}</strong> · DPTb ${fmt(s.dptb || 0)} · data baru ${fmt(s.dataBaru || 0)}. Total tampil untuk warga: <strong>${fmt(s.total)}</strong>.`;
  }
}

function renderRekap() {
  $("tbl-rw").innerHTML = state.rw
    .map(
      (r) =>
        `<tr><td>RW ${r.rw}</td><td>${r.jumlahRt}</td><td>${fmt(r.l)}</td><td>${fmt(r.p)}</td><td><strong>${fmt(r.total)}</strong></td></tr>`
    )
    .join("");
  $("tbl-rtrw").innerHTML = state.rtrw
    .map(
      (r) =>
        `<tr><td>${r.rw}</td><td>${r.rt}</td><td>${r.kampung}</td><td>${fmt(r.l)}</td><td>${fmt(r.p)}</td><td><strong>${fmt(r.total)}</strong></td><td>${r.tps.join(", ")}</td></tr>`
    )
    .join("");
  const rows = state.tps
    .map(
      (t) =>
        `<tr><td>${t.kode}</td><td>${t.lokasi}</td><td>${fmt(t.l)}</td><td>${fmt(t.p)}</td><td><strong>${fmt(t.total)}</strong></td></tr>`
    )
    .join("");
  const totL = state.tps.reduce((a, t) => a + t.l, 0);
  const totP = state.tps.reduce((a, t) => a + t.p, 0);
  $("tbl-tps-rekap").innerHTML =
    rows +
    `<tr><td colspan="2"><strong>Jumlah Desa Ridomanah</strong></td><td><strong>${fmt(totL)}</strong></td><td><strong>${fmt(totP)}</strong></td><td><strong>${fmt(totL + totP)}</strong></td></tr>`;
  $("tbl-mutakhir").innerHTML = state.site.rekapMutakhir
    .map(
      (r) =>
        `<tr><td>${r.keterangan}</td><td>${fmt(r.l)}</td><td>${fmt(r.p)}</td><td><strong>${fmt(r.total)}</strong></td></tr>`
    )
    .join("");
}

function renderTps() {
  $("tps-cards").innerHTML = state.tps
    .map(
      (t) => `<article class="photo-card">
      <div class="meta">
        <div class="nomor">${t.kode.replace("TPS-", "")}</div>
        <h4>${t.nama}</h4>
        <p>${t.lokasi}</p>
        <p style="margin-top:8px"><strong>${fmt(t.total)}</strong> pemilih · L ${fmt(t.l)} · P ${fmt(t.p)}</p>
        <p style="margin-top:8px"><a href="${t.maps}" target="_blank" rel="noopener">Buka lokasi di peta</a></p>
      </div>
    </article>`
    )
    .join("");
  $("filter-tps").innerHTML = state.tps.map((t) => `<option value="${t.kode}">${t.kode} — ${t.lokasi}</option>`).join("");
  renderPemilihTps();
}

function renderPemilihTps() {
  const kode = $("filter-tps").value || "TPS-01";
  const q = ($("filter-nama-tps").value || "").trim().toLowerCase();
  const list = state.dps.filter((v) => v.tps === kode && (!q || v.nama.toLowerCase().includes(q)));
  $("tps-list-info").textContent = `${fmt(list.length)} pemilih di ${kode}`;
  $("tbl-pemilih-tps").innerHTML = list
    .map(
      (v, i) =>
        `<tr><td>${i + 1}</td><td>${v.nama}</td><td>${v.jk}</td><td>${v.alamat}</td><td>${v.rt} / ${v.rw}</td></tr>`
    )
    .join("");
}

function renderCalon() {
  $("calon-cards").innerHTML = state.site.calon
    .map(
      (c) => `<article class="photo-card">
      <div class="photo-frame">${c.foto ? `<img src="${c.foto}" alt="${c.nama}" />` : "Foto calon"}</div>
      <div class="meta">
        <div class="nomor">${c.nomor_daftar || c.nomor}</div>
        <h4>${c.nama}</h4>
        <p>${c.status}</p>
      </div>
    </article>`
    )
    .join("");
}

function renderPanitia() {
  const p = state.site.panitia;
  const ketua = p[0];
  const wakil = p.slice(1, 3);
  const seksi = p.slice(3);
  const card = (x) => `<article class="photo-card">
      <div class="photo-frame">${x.foto ? `<img src="${x.foto}" alt="${x.nama}" />` : ""}</div>
      <div class="meta"><h4>${x.nama}</h4><p>${x.jabatan}</p></div>
    </article>`;
  $("org").innerHTML = `
    <div class="org-row">${card(ketua)}</div>
    <div class="org-row">${wakil.map(card).join("")}</div>
    <div class="org-row">${seksi.map(card).join("")}</div>`;
}

function renderTahapan() {
  const today = todayISO();
  $("tahapan-all").innerHTML = state.site.tahapan.map((t) => tahapItem(t, today)).join("");
}

function renderDokumen() {
  $("dokumen-list").innerHTML = state.site.dokumen
    .map(
      (d) => `<div class="card" style="margin-bottom:12px">
      <p class="kicker">${d.nomor} · ${d.tanggal}</p>
      <h3>${d.judul}</h3>
      <p>${d.isi}</p>
    </div>`
    )
    .join("");
}

function cariDps() {
  const nama = ($("q-nama").value || "").trim().toLowerCase();
  const nik = ($("q-nik").value || "").replace(/\D/g, "");
  const kk = ($("q-kk").value || "").replace(/\D/g, "");
  if (!nama && !nik && !kk) {
    $("hasil-dps").innerHTML = `<tr><td colspan="8" class="empty">Masukkan nama, NIK, atau nomor KK.</td></tr>`;
    $("hasil-info").textContent = "";
    return;
  }
  let list = state.dps;
  if (nik) list = list.filter((v) => v.nik.includes(nik));
  if (kk) list = list.filter((v) => v.kk.includes(kk));
  if (nama) list = list.filter((v) => v.nama.toLowerCase().includes(nama));
  list = list.slice(0, 100);
  $("hasil-info").textContent = list.length
    ? `Ditemukan ${fmt(list.length)} pemilih${list.length === 100 ? " (maks. 100 baris ditampilkan)" : ""}.`
    : "Tidak ditemukan. Periksa ejaan nama atau digit NIK/KK.";
  if (!list.length) {
    $("hasil-dps").innerHTML = `<tr><td colspan="8" class="empty">Tidak ada data.</td></tr>`;
    return;
  }
  $("hasil-dps").innerHTML = list
    .map(
      (v) => `<tr>
      <td>${v.nama}</td>
      <td class="mono">${maskId(v.nik)}</td>
      <td class="mono">${maskId(v.kk)}</td>
      <td>${v.jk}</td>
      <td>${v.alamat}</td>
      <td>${v.rt} / ${v.rw}</td>
      <td><span class="badge">${v.tps}</span></td>
      <td>${v.sumber || "DPS"}</td>
    </tr>`
    )
    .join("");
}

async function boot() {
  tickCountdown();
  setInterval(tickCountdown, 1000);
  window.addEventListener("hashchange", route);
  document.querySelectorAll("nav.main a[data-page]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      location.hash = a.dataset.page;
    });
  });
  $("btn-cari").addEventListener("click", cariDps);
  ["q-nama", "q-nik", "q-kk"].forEach((id) => {
    $(id).addEventListener("keydown", (e) => {
      if (e.key === "Enter") cariDps();
    });
  });
  $("btn-filter-tps").addEventListener("click", renderPemilihTps);
  $("filter-tps").addEventListener("change", renderPemilihTps);
  $("filter-nama-tps").addEventListener("keydown", (e) => {
    if (e.key === "Enter") renderPemilihTps();
  });

  const bundle = await fetch("/api/public/bundle").then((r) => {
    if (!r.ok) throw new Error("api");
    return r.json();
  });
  state.dps = bundle.dps;
  state.tps = bundle.tps;
  state.rtrw = bundle.rtrw;
  state.rw = bundle.rw;
  state.site = bundle.site;
  state.stats = bundle.stats;

  renderBeranda();
  renderRekap();
  renderTps();
  renderCalon();
  renderPanitia();
  renderTahapan();
  renderDokumen();
  route();
}

boot().catch((err) => {
  console.error(err);
  $("sambutan").innerHTML =
    "<p>Gagal memuat data. Jalankan <code>python app.py</code> lalu buka <code>http://127.0.0.1:8080/</code>.</p>";
});
