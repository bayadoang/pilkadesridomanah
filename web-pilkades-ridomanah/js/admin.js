const $ = (id) => document.getElementById(id);

function showTab(id) {
  document.querySelectorAll(".tab-page").forEach((el) => {
    el.style.display = el.id === "tab-" + id ? "block" : "none";
  });
  document.querySelectorAll("a.tab").forEach((a) => a.classList.toggle("active", a.dataset.tab === id));
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Gagal");
  return data;
}

function fillTps(sel, items) {
  sel.innerHTML = items.map((t) => `<option value="${t.kode}">${t.kode} — ${t.lokasi}</option>`).join("");
}

function resetForm() {
  $("f-id").value = "";
  $("form-pemilih").reset();
  $("form-title").textContent = "Form input pemilih (Model A.1-PPKD)";
  $("form-msg").textContent = "";
}

function formPayload() {
  return {
    kk: $("f-kk").value,
    nik: $("f-nik").value,
    nama: $("f-nama").value,
    tempat_lahir: $("f-tempat").value,
    tanggal_lahir: $("f-tgl").value,
    status_kawin: $("f-kawin").value,
    jk: $("f-jk").value,
    alamat: $("f-alamat").value,
    rt: $("f-rt").value,
    rw: $("f-rw").value,
    disabilitas: $("f-dis").value,
    keterangan: $("f-ket").value,
    tps: $("f-tps").value,
    sumber: $("f-sumber").value,
  };
}

function loadToForm(v) {
  $("f-id").value = v.id;
  $("f-kk").value = v.kk || "";
  $("f-nik").value = v.nik || "";
  $("f-nama").value = v.nama || "";
  $("f-tempat").value = v.tempat_lahir || "";
  $("f-tgl").value = (v.tanggal_lahir || "").slice(0, 10);
  $("f-kawin").value = v.status_kawin || "";
  $("f-jk").value = v.jk || "L";
  $("f-alamat").value = v.alamat || "";
  $("f-rt").value = v.rt || "";
  $("f-rw").value = v.rw || "";
  $("f-dis").value = v.disabilitas || "";
  $("f-ket").value = v.keterangan || "";
  $("f-tps").value = v.tps || "";
  $("f-sumber").value = v.sumber || "DPS";
  $("form-title").textContent = "Ubah data: " + v.nama;
  showTab("form");
}

async function searchAdmin() {
  const q = encodeURIComponent($("q-admin").value.trim());
  const tps = encodeURIComponent($("q-tps").value);
  const rows = await api(`/api/admin/pemilih?q=${q}&tps=${tps}`);
  $("tbl-admin").innerHTML = rows
    .map(
      (v) => `<tr>
      <td>${v.nama}</td>
      <td class="mono">${v.nik}</td>
      <td>${v.tps}</td>
      <td>${v.sumber}</td>
      <td><button class="btn ghost" data-edit="${v.id}" type="button">Ubah</button>
          <button class="btn ghost" data-del="${v.id}" type="button">Hapus</button></td>
    </tr>`
    )
    .join("");
  $("tbl-admin").onclick = async (e) => {
    const ed = e.target.getAttribute("data-edit");
    const del = e.target.getAttribute("data-del");
    if (ed) {
      const row = rows.find((x) => String(x.id) === String(ed));
      if (row) loadToForm(row);
    }
    if (del && confirm("Hapus pemilih ini dari DPS?")) {
      await api("/api/admin/pemilih/" + del, { method: "DELETE" });
      searchAdmin();
    }
  };
}

async function loadCalon() {
  const list = await api("/api/admin/calon");
  $("calon-admin").innerHTML = list
    .map(
      (c) => `<div class="card" style="margin:10px 0;display:grid;grid-template-columns:90px 1fr;gap:12px">
      <img src="${c.foto}" alt="${c.nama}" style="width:90px;height:120px;object-fit:cover;border-radius:8px" />
      <div>
        <strong>No. daftar ${c.nomor_daftar} — ${c.nama}</strong>
        <div class="form-excel" style="grid-template-columns:1fr 140px auto;margin-top:8px">
          <input data-nama="${c.id}" value="${c.nama}" />
          <input data-urut="${c.id}" type="number" min="1" max="4" placeholder="No. urut" value="${c.nomor_urut || ""}" />
          <button class="btn" type="button" data-save="${c.id}">Simpan</button>
        </div>
        <p class="muted">${c.status}</p>
      </div>
    </div>`
    )
    .join("");
  $("calon-admin").onclick = async (e) => {
    const id = e.target.getAttribute("data-save");
    if (!id) return;
    const nama = document.querySelector(`[data-nama="${id}"]`).value;
    const urut = document.querySelector(`[data-urut="${id}"]`).value;
    await api("/api/admin/calon/" + id, {
      method: "PUT",
      body: JSON.stringify({ nama, nomor_urut: urut || null }),
    });
    loadCalon();
  };
}

async function enterDash() {
  $("login-box").style.display = "none";
  $("dash").style.display = "block";
  $("who").style.display = "block";
  const bundle = await fetch("/api/public/bundle").then((r) => r.json());
  fillTps($("f-tps"), bundle.tps);
  $("q-tps").innerHTML =
    `<option value="">Semua TPS</option>` + bundle.tps.map((t) => `<option value="${t.kode}">${t.kode}</option>`).join("");
  loadCalon();
}

async function boot() {
  document.querySelectorAll("a.tab").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      showTab(a.dataset.tab);
    });
  });
  $("btn-login").onclick = async () => {
    $("login-err").textContent = "";
    try {
      const me = await api("/api/admin/login", {
        method: "POST",
        body: JSON.stringify({ username: $("u").value, password: $("p").value }),
      });
      $("who-name").textContent = me.username;
      enterDash();
    } catch (err) {
      $("login-err").textContent = err.message;
    }
  };
  $("p").addEventListener("keydown", (e) => {
    if (e.key === "Enter") $("btn-login").click();
  });
  $("btn-logout").onclick = async () => {
    await api("/api/admin/logout", { method: "POST" });
    location.reload();
  };
  $("btn-reset").onclick = resetForm;
  $("form-pemilih").onsubmit = async (e) => {
    e.preventDefault();
    $("form-msg").textContent = "Menyimpan…";
    try {
      const id = $("f-id").value;
      const payload = formPayload();
      const url = id ? "/api/admin/pemilih/" + id : "/api/admin/pemilih";
      const method = id ? "PUT" : "POST";
      const res = await api(url, { method, body: JSON.stringify(payload) });
      $("form-msg").textContent = `Tersimpan: ${res.pemilih.nama} masuk ${res.pemilih.sumber} di ${res.pemilih.tps}. Warga langsung bisa mencarinya.`;
      resetForm();
    } catch (err) {
      $("form-msg").textContent = err.message;
    }
  };
  $("btn-q").onclick = () => searchAdmin().catch((err) => alert(err.message));
  $("btn-pw").onclick = async () => {
    try {
      await api("/api/admin/password", {
        method: "POST",
        body: JSON.stringify({ lama: $("pw-lama").value, baru: $("pw-baru").value }),
      });
      $("pw-msg").textContent = "Kata sandi diganti.";
    } catch (err) {
      $("pw-msg").textContent = err.message;
    }
  };
  try {
    const me = await api("/api/admin/me");
    $("who-name").textContent = me.username;
    enterDash();
  } catch (_e) {
    /* belum login */
  }
}

boot();
