import json
import os
import re
import secrets
import sqlite3
from collections import defaultdict
from datetime import date, datetime
from functools import wraps
from pathlib import Path

from flask import (
    Flask,
    g,
    jsonify,
    redirect,
    request,
    send_from_directory,
    session,
)
from werkzeug.security import check_password_hash, generate_password_hash

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "data" / "pilkades.db"
SECRET_FILE = ROOT / "data" / "secret.key"
SITE_JSON = ROOT / "data" / "site.json"
DPS_JSON = ROOT / "data" / "dps.json"
TPS_JSON = ROOT / "data" / "tps.json"
HARI_H = date(2026, 9, 20)

app = Flask(__name__, static_folder=None)
if SECRET_FILE.exists():
    app.secret_key = SECRET_FILE.read_text(encoding="utf-8").strip()
else:
    key = secrets.token_hex(32)
    SECRET_FILE.write_text(key, encoding="utf-8")
    app.secret_key = key
app.config.update(SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Lax")


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    conn = g.pop("db", None)
    if conn is not None:
        conn.close()


def init_schema(conn):
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS admin (
            username TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS tps (
            kode TEXT PRIMARY KEY,
            nama TEXT NOT NULL,
            lokasi TEXT,
            maps TEXT
        );
        CREATE TABLE IF NOT EXISTS pemilih (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nik TEXT NOT NULL UNIQUE,
            kk TEXT,
            nama TEXT NOT NULL,
            tempat_lahir TEXT,
            tanggal_lahir TEXT,
            status_kawin TEXT,
            jk TEXT,
            alamat TEXT,
            rt TEXT,
            rw TEXT,
            disabilitas TEXT,
            keterangan TEXT,
            tps TEXT NOT NULL,
            sumber TEXT NOT NULL DEFAULT 'DPS',
            created_at TEXT,
            updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS calon (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nomor_daftar INTEGER NOT NULL UNIQUE,
            nomor_urut INTEGER,
            nama TEXT NOT NULL,
            foto TEXT,
            keterangan TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_pemilih_nama ON pemilih(nama);
        CREATE INDEX IF NOT EXISTS idx_pemilih_tps ON pemilih(tps);
        """
    )
    conn.commit()


def seed_if_empty(conn):
    n = conn.execute("SELECT COUNT(*) FROM pemilih").fetchone()[0]
    if n == 0 and DPS_JSON.exists():
        voters = json.loads(DPS_JSON.read_text(encoding="utf-8"))
        now = datetime.now().isoformat(timespec="seconds")
        for v in voters:
            ttl = (v.get("ttl") or "").split(",")
            tempat = ttl[0].strip() if ttl else ""
            tgl = ""
            if len(ttl) > 1:
                raw = ttl[1].strip()
                m = re.match(r"(\d{2})-(\d{2})-(\d{4})", raw)
                if m:
                    tgl = f"{m.group(3)}-{m.group(2)}-{m.group(1)}"
            conn.execute(
                """INSERT OR IGNORE INTO pemilih
                (nik, kk, nama, tempat_lahir, tanggal_lahir, status_kawin, jk, alamat, rt, rw,
                 disabilitas, keterangan, tps, sumber, created_at, updated_at)
                VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (
                    v.get("nik"),
                    v.get("kk"),
                    v.get("nama"),
                    tempat,
                    tgl,
                    "",
                    v.get("jk"),
                    v.get("alamat"),
                    v.get("rt"),
                    v.get("rw"),
                    "",
                    "DPS 2026",
                    v.get("tps"),
                    "DPS",
                    now,
                    now,
                ),
            )
    if conn.execute("SELECT COUNT(*) FROM tps").fetchone()[0] == 0:
        for t in json.loads(TPS_JSON.read_text(encoding="utf-8")):
            conn.execute(
                "INSERT OR REPLACE INTO tps(kode,nama,lokasi,maps) VALUES (?,?,?,?)",
                (t["kode"], t["nama"], t["lokasi"], t["maps"]),
            )
    if conn.execute("SELECT COUNT(*) FROM calon").fetchone()[0] == 0:
        calon = [
            (1, "Odik Syahroni", "/assets/calon/odik-syahroni.jpg"),
            (2, "Oden", "/assets/calon/oden.jpg"),
            (3, "Senan Suparman", "/assets/calon/senan-suparman.jpg"),
            (4, "Saep Karwita", "/assets/calon/saep-karwita.jpg"),
        ]
        for no, nama, foto in calon:
            conn.execute(
                """INSERT INTO calon(nomor_daftar, nomor_urut, nama, foto, keterangan)
                   VALUES (?,?,?,?,?)""",
                (no, None, nama, foto, "Bakal calon — nomor urut belum dikocok"),
            )
    if conn.execute("SELECT COUNT(*) FROM admin").fetchone()[0] == 0:
        password = os.environ.get("ADMIN_PASSWORD", "Ridomanah2026")
        conn.execute(
            "INSERT INTO admin(username, password_hash) VALUES (?,?)",
            ("admin", generate_password_hash(password)),
        )
    conn.commit()


def ensure_db():
    ROOT.joinpath("data").mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    init_schema(conn)
    seed_if_empty(conn)
    conn.close()


def admin_required(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        if not session.get("admin"):
            return jsonify({"error": "Anda belum masuk sebagai panitia."}), 401
        return fn(*args, **kwargs)

    return wrapper


def digits(s, n=16):
    return re.sub(r"\D", "", str(s or ""))[:n]


def pad_rt(v):
    s = str(v or "").strip()
    if s.endswith(".0"):
        s = s[:-2]
    if s.isdigit():
        return s.zfill(3)
    return s


def row_pemilih(r):
    d = dict(r)
    d["umur"] = umur_text(d.get("tanggal_lahir"))
    return d


def umur_text(iso):
    if not iso:
        return ""
    try:
        born = date.fromisoformat(iso[:10])
    except ValueError:
        return ""
    years = HARI_H.year - born.year
    months = HARI_H.month - born.month
    days = HARI_H.day - born.day
    if days < 0:
        months -= 1
    if months < 0:
        years -= 1
        months += 12
    return f"{years} Thn {months} Bln"


def compute_rekap(rows):
    rtrw = defaultdict(lambda: {"l": 0, "p": 0, "total": 0, "tps": set()})
    rwsum = defaultdict(lambda: {"l": 0, "p": 0, "total": 0, "rt": set()})
    tps = defaultdict(lambda: {"l": 0, "p": 0, "total": 0})
    dps = dptb = baru = 0
    laki = perempuan = 0
    for v in rows:
        jk = (v["jk"] or "").upper()[:1]
        if jk == "L":
            laki += 1
        elif jk == "P":
            perempuan += 1
        src = v["sumber"] or "DPS"
        if src == "DPTb":
            dptb += 1
        elif src == "DATA_BARU":
            baru += 1
        else:
            dps += 1
        k = (v["rw"] or "", v["rt"] or "", v["alamat"] or "")
        rtrw[k]["total"] += 1
        rtrw[k]["l"] += jk == "L"
        rtrw[k]["p"] += jk == "P"
        rtrw[k]["tps"].add(v["tps"])
        rwsum[v["rw"] or ""]["total"] += 1
        rwsum[v["rw"] or ""]["l"] += jk == "L"
        rwsum[v["rw"] or ""]["p"] += jk == "P"
        rwsum[v["rw"] or ""]["rt"].add(v["rt"] or "")
        tps[v["tps"]]["total"] += 1
        tps[v["tps"]]["l"] += jk == "L"
        tps[v["tps"]]["p"] += jk == "P"
    rekap_rtrw = [
        {
            "rw": rw,
            "rt": rt,
            "kampung": alamat,
            "l": d["l"],
            "p": d["p"],
            "total": d["total"],
            "tps": sorted(d["tps"]),
        }
        for (rw, rt, alamat), d in sorted(rtrw.items())
    ]
    rekap_rw = [
        {"rw": rw, "l": d["l"], "p": d["p"], "total": d["total"], "jumlahRt": len(d["rt"])}
        for rw, d in sorted(rwsum.items())
    ]
    return {
        "rtrw": rekap_rtrw,
        "rw": rekap_rw,
        "tpsHitung": dict(tps),
        "stats": {
            "total": len(rows),
            "laki": laki,
            "perempuan": perempuan,
            "dps": dps,
            "dptb": dptb,
            "dataBaru": baru,
        },
    }


def public_pemilih():
    rows = [row_pemilih(r) for r in db().execute("SELECT * FROM pemilih ORDER BY tps, nama").fetchall()]
    return rows


def tps_list(hitung=None):
    items = [dict(r) for r in db().execute("SELECT * FROM tps ORDER BY kode").fetchall()]
    hitung = hitung or {}
    for t in items:
        h = hitung.get(t["kode"], {"l": 0, "p": 0, "total": 0})
        t["l"] = h["l"]
        t["p"] = h["p"]
        t["total"] = h["total"]
    return items


def calon_list():
    rows = [dict(r) for r in db().execute("SELECT * FROM calon ORDER BY nomor_daftar").fetchall()]
    for c in rows:
        if c.get("nomor_urut"):
            c["status"] = f"Nomor urut {c['nomor_urut']} (setelah pengocokan)"
        else:
            c["status"] = f"No. daftar {c['nomor_daftar']} · nomor urut belum dikocok"
        c["nomor"] = c.get("nomor_urut") or c["nomor_daftar"]
    return rows


@app.route("/")
def index():
    return send_from_directory(ROOT, "index.html")


@app.route("/admin")
@app.route("/admin/")
def admin_page():
    return send_from_directory(ROOT, "admin.html")


@app.route("/css/<path:name>")
def css(name):
    return send_from_directory(ROOT / "css", name)


@app.route("/js/<path:name>")
def js(name):
    return send_from_directory(ROOT / "js", name)


@app.route("/assets/<path:name>")
def assets(name):
    return send_from_directory(ROOT / "assets", name)


@app.route("/data/<path:name>")
def data_files(name):
    return send_from_directory(ROOT / "data", name)


@app.get("/api/public/bundle")
def public_bundle():
    rows = public_pemilih()
    rekap = compute_rekap(rows)
    site = json.loads(SITE_JSON.read_text(encoding="utf-8"))
    site["calon"] = calon_list()
    dps_public = [
        {
            "id": v["id"],
            "nama": v["nama"],
            "nik": v["nik"],
            "kk": v["kk"],
            "jk": v["jk"],
            "alamat": v["alamat"],
            "rt": v["rt"],
            "rw": v["rw"],
            "tps": v["tps"],
            "sumber": v["sumber"],
            "ttl": ", ".join(x for x in [v.get("tempat_lahir"), v.get("tanggal_lahir")] if x),
        }
        for v in rows
    ]
    return jsonify(
        {
            "dps": dps_public,
            "tps": tps_list(rekap["tpsHitung"]),
            "rtrw": rekap["rtrw"],
            "rw": rekap["rw"],
            "stats": rekap["stats"],
            "site": site,
        }
    )


@app.post("/api/admin/login")
def admin_login():
    body = request.get_json(silent=True) or request.form
    username = (body.get("username") or "").strip()
    password = body.get("password") or ""
    row = db().execute("SELECT * FROM admin WHERE username=?", (username,)).fetchone()
    if not row or not check_password_hash(row["password_hash"], password):
        return jsonify({"error": "Username atau kata sandi salah."}), 401
    session["admin"] = username
    return jsonify({"ok": True, "username": username})


@app.post("/api/admin/logout")
def admin_logout():
    session.clear()
    return jsonify({"ok": True})


@app.get("/api/admin/me")
def admin_me():
    if not session.get("admin"):
        return jsonify({"loggedIn": False}), 401
    return jsonify({"loggedIn": True, "username": session["admin"]})


@app.post("/api/admin/password")
@admin_required
def admin_password():
    body = request.get_json(silent=True) or {}
    old = body.get("lama") or ""
    new = body.get("baru") or ""
    if len(new) < 8:
        return jsonify({"error": "Kata sandi baru minimal 8 karakter."}), 400
    row = db().execute("SELECT * FROM admin WHERE username=?", (session["admin"],)).fetchone()
    if not check_password_hash(row["password_hash"], old):
        return jsonify({"error": "Kata sandi lama salah."}), 400
    db().execute(
        "UPDATE admin SET password_hash=? WHERE username=?",
        (generate_password_hash(new), session["admin"]),
    )
    db().commit()
    return jsonify({"ok": True})


def payload_pemilih(body, existing=None):
    nik = digits(body.get("nik"))
    if len(nik) < 16:
        raise ValueError("NIK harus 16 digit.")
    nama = (body.get("nama") or "").strip().upper()
    if not nama:
        raise ValueError("Nama wajib diisi.")
    tps = (body.get("tps") or "").strip()
    if not tps:
        raise ValueError("TPS tujuan wajib dipilih.")
    ok = db().execute("SELECT 1 FROM tps WHERE kode=?", (tps,)).fetchone()
    if not ok:
        raise ValueError("Kode TPS tidak dikenal.")
    sumber = (body.get("sumber") or "DATA_BARU").strip()
    if sumber not in ("DPS", "DPTb", "DATA_BARU"):
        sumber = "DATA_BARU"
    now = datetime.now().isoformat(timespec="seconds")
    return {
        "nik": nik,
        "kk": digits(body.get("kk")),
        "nama": nama,
        "tempat_lahir": (body.get("tempat_lahir") or "").strip().upper(),
        "tanggal_lahir": (body.get("tanggal_lahir") or "").strip(),
        "status_kawin": (body.get("status_kawin") or "").strip().upper()[:1],
        "jk": (body.get("jk") or "").strip().upper()[:1],
        "alamat": (body.get("alamat") or "").strip().upper(),
        "rt": pad_rt(body.get("rt")),
        "rw": pad_rt(body.get("rw")),
        "disabilitas": (body.get("disabilitas") or "").strip(),
        "keterangan": (body.get("keterangan") or sumber).strip(),
        "tps": tps,
        "sumber": sumber,
        "updated_at": now,
        "created_at": (existing["created_at"] if existing else now),
    }


@app.get("/api/admin/pemilih")
@admin_required
def admin_list_pemilih():
    q = (request.args.get("q") or "").strip().lower()
    tps = (request.args.get("tps") or "").strip()
    sql = "SELECT * FROM pemilih WHERE 1=1"
    args = []
    if tps:
        sql += " AND tps=?"
        args.append(tps)
    if q:
        sql += " AND (lower(nama) LIKE ? OR nik LIKE ? OR kk LIKE ?)"
        args.extend([f"%{q}%", f"%{q}%", f"%{q}%"])
    sql += " ORDER BY id DESC LIMIT 200"
    rows = [row_pemilih(r) for r in db().execute(sql, args).fetchall()]
    return jsonify(rows)


@app.post("/api/admin/pemilih")
@admin_required
def admin_add_pemilih():
    body = request.get_json(silent=True) or {}
    try:
        data = payload_pemilih(body)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    exists = db().execute("SELECT id FROM pemilih WHERE nik=?", (data["nik"],)).fetchone()
    if exists:
        return jsonify({"error": "NIK sudah terdaftar. Gunakan ubah data, bukan input baru."}), 409
    cur = db().execute(
        """INSERT INTO pemilih
        (nik,kk,nama,tempat_lahir,tanggal_lahir,status_kawin,jk,alamat,rt,rw,disabilitas,keterangan,tps,sumber,created_at,updated_at)
        VALUES (:nik,:kk,:nama,:tempat_lahir,:tanggal_lahir,:status_kawin,:jk,:alamat,:rt,:rw,:disabilitas,:keterangan,:tps,:sumber,:created_at,:updated_at)""",
        data,
    )
    db().commit()
    row = db().execute("SELECT * FROM pemilih WHERE id=?", (cur.lastrowid,)).fetchone()
    return jsonify({"ok": True, "pemilih": row_pemilih(row)})


@app.put("/api/admin/pemilih/<int:pid>")
@admin_required
def admin_edit_pemilih(pid):
    existing = db().execute("SELECT * FROM pemilih WHERE id=?", (pid,)).fetchone()
    if not existing:
        return jsonify({"error": "Data tidak ditemukan."}), 404
    body = request.get_json(silent=True) or {}
    try:
        data = payload_pemilih(body, existing)
    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    other = db().execute("SELECT id FROM pemilih WHERE nik=? AND id<>?", (data["nik"], pid)).fetchone()
    if other:
        return jsonify({"error": "NIK sudah dipakai pemilih lain."}), 409
    data["id"] = pid
    db().execute(
        """UPDATE pemilih SET
        nik=:nik, kk=:kk, nama=:nama, tempat_lahir=:tempat_lahir, tanggal_lahir=:tanggal_lahir,
        status_kawin=:status_kawin, jk=:jk, alamat=:alamat, rt=:rt, rw=:rw, disabilitas=:disabilitas,
        keterangan=:keterangan, tps=:tps, sumber=:sumber, updated_at=:updated_at
        WHERE id=:id""",
        data,
    )
    db().commit()
    row = db().execute("SELECT * FROM pemilih WHERE id=?", (pid,)).fetchone()
    return jsonify({"ok": True, "pemilih": row_pemilih(row)})


@app.delete("/api/admin/pemilih/<int:pid>")
@admin_required
def admin_del_pemilih(pid):
    db().execute("DELETE FROM pemilih WHERE id=?", (pid,))
    db().commit()
    return jsonify({"ok": True})


@app.get("/api/admin/calon")
@admin_required
def admin_get_calon():
    return jsonify(calon_list())


@app.put("/api/admin/calon/<int:cid>")
@admin_required
def admin_put_calon(cid):
    body = request.get_json(silent=True) or {}
    row = db().execute("SELECT * FROM calon WHERE id=?", (cid,)).fetchone()
    if not row:
        return jsonify({"error": "Calon tidak ditemukan."}), 404
    nama = (body.get("nama") or row["nama"]).strip()
    nomor_urut = body.get("nomor_urut")
    if nomor_urut in ("", None):
        nomor_urut = None
    else:
        nomor_urut = int(nomor_urut)
    ket = body.get("keterangan")
    if ket is None:
        ket = row["keterangan"]
    db().execute(
        "UPDATE calon SET nama=?, nomor_urut=?, keterangan=? WHERE id=?",
        (nama, nomor_urut, ket, cid),
    )
    db().commit()
    return jsonify({"ok": True, "calon": calon_list()})


ensure_db()

if __name__ == "__main__":
    print("Publik : http://127.0.0.1:8080/")
    print("Admin  : http://127.0.0.1:8080/admin")
    print("Login  : admin / Ridomanah2026  (ganti di halaman admin)")
    app.run(host="0.0.0.0", port=8080, debug=False)
