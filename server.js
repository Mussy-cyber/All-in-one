const express = require("express");
const path = require("path");
const fs = require("fs");
const sqlite3 = require("sqlite3").verbose();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");

const app = express();
const PORT = process.env.PORT || 3000;
const DB_DIR = path.join(__dirname, "data");
const DB_PATH = path.join(DB_DIR, "skillbridge.db");
const JWT_SECRET = process.env.JWT_SECRET || "skillbridge-secret-key";

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new sqlite3.Database(DB_PATH, (err) => {
  if (err) {
    console.error("Unable to open database", err);
    process.exit(1);
  }
});

function createToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "7d" });
}

function authenticate(req, res, next) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Authorization required" });
  }
  const token = auth.slice(7);
  jwt.verify(token, JWT_SECRET, (err, payload) => {
    if (err) {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
    req.user = payload;
    next();
  });
}

function authorizeAdmin(req, res, next) {
  db.get("SELECT admin FROM users WHERE id = ?", [req.user.id], (err, row) => {
    if (err || !row || !row.admin) {
      return res.status(403).json({ error: "Administrator access required." });
    }
    next();
  });
}

app.use(express.json({ limit: "12mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(require("cors")());
app.use(express.static(path.join(__dirname, ".")));

db.serialize(() => {
  db.run(
    `CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT,
      first_name TEXT,
      surname TEXT,
      other_names TEXT,
      phone TEXT,
      location TEXT,
      gender TEXT,
      date_of_birth TEXT,
      profession TEXT,
      purpose TEXT,
      referral_source TEXT,
      theme TEXT DEFAULT 'light',
      premium INTEGER DEFAULT 0,
      admin INTEGER DEFAULT 0,
      interview_code TEXT,
      interview_assigned_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )`
  );

  db.all("PRAGMA table_info(users)", (infoErr, columns) => {
    if (!infoErr && columns) {
      const columnNames = columns.map((col) => col.name);
      const migrations = [
        { name: "first_name", sql: "ALTER TABLE users ADD COLUMN first_name TEXT" },
        { name: "surname", sql: "ALTER TABLE users ADD COLUMN surname TEXT" },
        { name: "other_names", sql: "ALTER TABLE users ADD COLUMN other_names TEXT" },
        { name: "admin", sql: "ALTER TABLE users ADD COLUMN admin INTEGER DEFAULT 0" },
        { name: "interview_code", sql: "ALTER TABLE users ADD COLUMN interview_code TEXT" },
        { name: "interview_assigned_at", sql: "ALTER TABLE users ADD COLUMN interview_assigned_at TEXT" }
      ];
      migrations.forEach((migration) => {
        if (!columnNames.includes(migration.name)) {
          db.run(migration.sql);
        }
      });
    }
  });

  db.run(
    `CREATE TABLE IF NOT EXISTS interactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      details TEXT DEFAULT '{}',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )`
  );

  db.run(
    `CREATE TABLE IF NOT EXISTS cvs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      filename TEXT NOT NULL,
      content TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )`
  );

  db.all("PRAGMA table_info(cvs)", (infoErr, columns) => {
    if (!infoErr && columns) {
      const columnNames = columns.map((col) => col.name);
      if (!columnNames.includes("status")) {
        db.run("ALTER TABLE cvs ADD COLUMN status TEXT DEFAULT 'pending'");
      }
    }
  });

  db.run(
    `CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      location TEXT NOT NULL,
      description TEXT
    )`
  );

  db.run(
    `CREATE TABLE IF NOT EXISTS applications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      job_id INTEGER NOT NULL,
      status TEXT DEFAULT 'applied',
      cover TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(job_id) REFERENCES jobs(id)
    )`
  );

  db.run(
    `CREATE TABLE IF NOT EXISTS payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      method TEXT NOT NULL,
      provider TEXT,
      details TEXT DEFAULT '{}',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id)
    )`
  );

  db.run(
    `CREATE TABLE IF NOT EXISTS interviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      job_id INTEGER NOT NULL,
      scheduled_at TEXT NOT NULL,
      notes TEXT,
      status TEXT DEFAULT 'scheduled',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id),
      FOREIGN KEY(job_id) REFERENCES jobs(id)
    )`
  );

  db.get("SELECT COUNT(1) AS count FROM jobs", (err, row) => {
    if (!err && row && row.count === 0) {
      const sampleJobs = [
        { title: "Frontend Developer", location: "Remote", description: "Build modern web apps with React and Tailwind." },
        { title: "Graphic Designer", location: "Accra", description: "Design marketing assets and UI visuals for global clients." },
        { title: "Backend Developer", location: "Accra", description: "Build APIs, manage data, and scale server logic." }
      ];
      const stmt = db.prepare("INSERT INTO jobs (title, location, description) VALUES (?, ?, ?)");
      sampleJobs.forEach((job) => {
        stmt.run(job.title, job.location, job.description);
      });
      stmt.finalize();
    }
  });

  const adminEmail = process.env.ADMIN_EMAIL ? process.env.ADMIN_EMAIL.toLowerCase() : "musabiddrisissah@gmail.com";
  const adminPassword = process.env.ADMIN_PASSWORD || "MussyTech";
  const adminName = process.env.ADMIN_NAME || "Musab Issah Iddris";

  db.get("SELECT id FROM users WHERE email = ?", [adminEmail], (err, row) => {
    if (!row) {
      const password_hash = bcrypt.hashSync(adminPassword, 10);
      db.run(
        "INSERT INTO users (email, password_hash, name, first_name, surname, admin) VALUES (?, ?, ?, ?, ?, 1)",
        [adminEmail, password_hash, adminName, adminName, ""],
        () => {
          console.log(`Admin account created for ${adminEmail}`);
        }
      );
    }
  });
});

app.post("/api/register", (req, res) => {
  const { email, password, first_name, surname, other_names, phone, location, gender, date_of_birth, profession, purpose, referral_source } = req.body;
  if (!email || !password || !first_name || !surname || !phone || !location || !gender || !date_of_birth || !profession || !purpose || !referral_source) {
    return res.status(400).json({ error: "All fields are required." });
  }

  db.get("SELECT id FROM users WHERE email = ?", [email.toLowerCase()], (err, row) => {
    if (err) {
      return res.status(500).json({ error: "Database error." });
    }
    if (row) {
      return res.status(400).json({ error: "Email already registered." });
    }

    const password_hash = bcrypt.hashSync(password, 10);
    const fullName = `${first_name} ${surname}${other_names ? ` ${other_names}` : ""}`;
    const isAdmin = process.env.ADMIN_EMAIL && email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase() ? 1 : 0;
    db.run(
      "INSERT INTO users (email, password_hash, name, first_name, surname, other_names, phone, location, gender, date_of_birth, profession, purpose, referral_source, admin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [email.toLowerCase(), password_hash, fullName, first_name, surname, other_names, phone, location, gender, date_of_birth, profession, purpose, referral_source, isAdmin],
      function (insertErr) {
        if (insertErr) {
          return res.status(500).json({ error: "Database error." });
        }
        const token = createToken({ id: this.lastID, email: email.toLowerCase(), admin: isAdmin });
        return res.json({ token, user: { id: this.lastID, email: email.toLowerCase(), admin: Boolean(isAdmin) } });
      }
    );
  });
});

app.post("/api/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  db.get("SELECT id, password_hash, admin FROM users WHERE email = ?", [email.toLowerCase()], (err, row) => {
    if (err) {
      return res.status(500).json({ error: "Database error." });
    }
    if (!row || !bcrypt.compareSync(password, row.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password." });
    }
    const token = createToken({ id: row.id, email: email.toLowerCase(), admin: Boolean(row.admin) });
    return res.json({ token, user: { id: row.id, email: email.toLowerCase(), admin: Boolean(row.admin) } });
  });
});

app.get("/api/me", authenticate, (req, res) => {
  db.get(
    "SELECT id, email, theme, premium, admin, created_at FROM users WHERE id = ?",
    [req.user.id],
    (err, row) => {
      if (err || !row) {
        return res.status(500).json({ error: "Unable to load profile." });
      }
      return res.json(row);
    }
  );
});

app.post("/api/theme", authenticate, (req, res) => {
  const { theme } = req.body;
  if (!theme || (theme !== "light" && theme !== "dark")) {
    return res.status(400).json({ error: "Theme must be light or dark." });
  }
  db.run("UPDATE users SET theme = ? WHERE id = ?", [theme, req.user.id], function (err) {
    if (err) {
      return res.status(500).json({ error: "Unable to save theme." });
    }
    res.json({ theme });
  });
});

app.post("/api/upload-cv", authenticate, (req, res) => {
  const { filename, content } = req.body;
  if (!filename || !content) {
    return res.status(400).json({ error: "Filename and content are required." });
  }
  db.run(
    "INSERT INTO cvs (user_id, filename, content) VALUES (?, ?, ?)",
    [req.user.id, filename, content],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Unable to save CV." });
      }
      res.json({ id: this.lastID, filename, uploaded_at: new Date().toISOString() });
    }
  );
});

app.get("/api/cv", authenticate, (req, res) => {
  db.get(
    "SELECT id, filename, uploaded_at FROM cvs WHERE user_id = ? ORDER BY uploaded_at DESC LIMIT 1",
    [req.user.id],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load CV." });
      }
      res.json(row || {});
    }
  );
});

function getEmailTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_PORT || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

async function sendInterviewEmail(to, code) {
  const transporter = getEmailTransporter();
  if (!transporter) {
    return false;
  }
  try {
    await transporter.sendMail({
      from: process.env.FROM_EMAIL || process.env.SMTP_USER,
      to,
      subject: "SkillBridge Interview Number Assigned",
      html: `<p>Hello,</p><p>Your SkillBridge interview number is <strong>${code}</strong>.</p><p>Please keep this number for your interview process.</p><p>Thank you,<br/>SkillBridge Team</p>`
    });
    return true;
  } catch (error) {
    console.error("Interview email failed", error);
    return false;
  }
}

app.post("/api/assign-interview-code", authenticate, async (req, res) => {
  db.get("SELECT email, interview_code FROM users WHERE id = ?", [req.user.id], async (err, user) => {
    if (err || !user) {
      return res.status(500).json({ error: "Unable to find user." });
    }
    db.get(
      "SELECT id FROM cvs WHERE user_id = ? ORDER BY uploaded_at DESC LIMIT 1",
      [req.user.id],
      async (cvErr, cvRow) => {
        if (cvErr) {
          return res.status(500).json({ error: "Unable to verify CV upload." });
        }
        if (!cvRow) {
          return res.status(400).json({ error: "Please upload your CV before requesting an interview number." });
        }
        if (user.interview_code) {
          return res.json({ interview_code: user.interview_code, email_sent: false, existing: true });
        }
        const interviewCode = `SB-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const assignedAt = new Date().toISOString();
        db.run(
          "UPDATE users SET interview_code = ?, interview_assigned_at = ? WHERE id = ?",
          [interviewCode, assignedAt, req.user.id],
          async function (updateErr) {
            if (updateErr) {
              return res.status(500).json({ error: "Unable to assign interview code." });
            }
            const emailSent = await sendInterviewEmail(user.email, interviewCode);
            return res.json({ interview_code: interviewCode, email_sent: emailSent });
          }
        );
      }
    );
  });
});

app.get("/api/interview-code", authenticate, (req, res) => {
  db.get(
    "SELECT interview_code, interview_assigned_at FROM users WHERE id = ?",
    [req.user.id],
    (err, row) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load interview details." });
      }
      res.json(row || {});
    }
  );
});

app.post("/api/interactions", authenticate, (req, res) => {
  const { type, details } = req.body;
  if (!type) {
    return res.status(400).json({ error: "Interaction type is required." });
  }
  const payload = JSON.stringify(details || {});
  db.run(
    "INSERT INTO interactions (user_id, type, details) VALUES (?, ?, ?)",
    [req.user.id, type, payload],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Unable to save interaction." });
      }
      res.json({ id: this.lastID, type, details: details || {}, created_at: new Date().toISOString() });
    }
  );
});

app.get("/api/interactions", authenticate, (req, res) => {
  db.all(
    "SELECT id, type, details, created_at FROM interactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
    [req.user.id],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load interactions." });
      }
      const items = rows.map((row) => ({ ...row, details: JSON.parse(row.details || "{}") }));
      res.json(items);
    }
  );
});

app.get("/api/jobs", (req, res) => {
  db.all("SELECT id, title, location, description FROM jobs ORDER BY id", [], (err, rows) => {
    if (err) {
      return res.status(500).json({ error: "Unable to load jobs." });
    }
    res.json(rows);
  });
});

app.post("/api/admin/jobs", authenticate, authorizeAdmin, (req, res) => {
  const { title, location, description } = req.body;
  if (!title || !location) {
    return res.status(400).json({ error: "Job title and location are required." });
  }
  db.run(
    "INSERT INTO jobs (title, location, description) VALUES (?, ?, ?)",
    [title, location, description || ""],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Unable to create job." });
      }
      res.json({ id: this.lastID, title, location, description });
    }
  );
});

app.get("/api/admin/cvs", authenticate, authorizeAdmin, (req, res) => {
  db.all(
    `SELECT c.id, c.user_id, c.filename, c.status, c.uploaded_at, u.email, u.name
     FROM cvs c
     JOIN users u ON c.user_id = u.id
     ORDER BY c.uploaded_at DESC`,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load CVs." });
      }
      res.json(rows);
    }
  );
});

app.post("/api/admin/cvs/:id/accept", authenticate, authorizeAdmin, (req, res) => {
  const { id } = req.params;
  db.run(
    "UPDATE cvs SET status = 'accepted' WHERE id = ?",
    [id],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Unable to accept CV." });
      }
      if (this.changes === 0) {
        return res.status(404).json({ error: "CV not found." });
      }
      res.json({ id: Number(id), status: "accepted" });
    }
  );
});

app.get("/api/admin/interviews", authenticate, authorizeAdmin, (req, res) => {
  db.all(
    `SELECT i.id, i.user_id, i.job_id, i.scheduled_at, i.status, i.notes, u.email, u.name, j.title AS job_title
     FROM interviews i
     JOIN users u ON i.user_id = u.id
     JOIN jobs j ON i.job_id = j.id
     ORDER BY i.scheduled_at DESC`,
    [],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load interviews." });
      }
      res.json(rows);
    }
  );
});

app.post("/api/admin/interviews", authenticate, authorizeAdmin, (req, res) => {
  const { user_id, job_id, scheduled_at, notes } = req.body;
  if (!user_id || !job_id || !scheduled_at) {
    return res.status(400).json({ error: "User, job, and scheduled time are required." });
  }
  db.get("SELECT id FROM users WHERE id = ?", [user_id], (userErr, userRow) => {
    if (userErr || !userRow) {
      return res.status(404).json({ error: "User not found." });
    }
    db.get("SELECT id FROM jobs WHERE id = ?", [job_id], (jobErr, jobRow) => {
      if (jobErr || !jobRow) {
        return res.status(404).json({ error: "Job not found." });
      }
      db.run(
        "INSERT INTO interviews (user_id, job_id, scheduled_at, notes) VALUES (?, ?, ?, ?)",
        [user_id, job_id, scheduled_at, notes || ""],
        function (err) {
          if (err) {
            return res.status(500).json({ error: "Unable to schedule interview." });
          }
          res.json({ id: this.lastID, user_id, job_id, scheduled_at, notes, status: "scheduled" });
        }
      );
    });
  });
});

app.post("/api/apply", authenticate, (req, res) => {
  const { job_id, cover } = req.body;
  if (!job_id) {
    return res.status(400).json({ error: "Job ID is required." });
  }
  db.get("SELECT id FROM jobs WHERE id = ?", [job_id], (err, job) => {
    if (err || !job) {
      return res.status(404).json({ error: "Job not found." });
    }
    db.run(
      "INSERT INTO applications (user_id, job_id, status, cover) VALUES (?, ?, 'applied', ?)",
      [req.user.id, job_id, cover || null],
      function (insertErr) {
        if (insertErr) {
          return res.status(500).json({ error: "Unable to create application." });
        }
        res.json({ id: this.lastID, job_id, status: "applied" });
      }
    );
  });
});

app.get("/api/applications", authenticate, (req, res) => {
  db.all(
    "SELECT a.id, a.status, a.created_at, j.title, j.location FROM applications a JOIN jobs j ON a.job_id = j.id WHERE a.user_id = ? ORDER BY a.created_at DESC",
    [req.user.id],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load applications." });
      }
      res.json(rows);
    }
  );
});

app.post("/api/payment-methods", authenticate, (req, res) => {
  const { method, provider, details = {} } = req.body;
  if (!method || (method !== "card" && method !== "bank")) {
    return res.status(400).json({ error: "Payment method must be 'card' or 'bank'." });
  }

  if (method === "card") {
    if (!details.cardholder || !details.last4 || !details.expiry) {
      return res.status(400).json({ error: "Cardholder name, last4, and expiry are required." });
    }
  }

  if (method === "bank") {
    if (!details.account_name || !details.bank_name || !details.masked_account) {
      return res.status(400).json({ error: "Account name, bank name, and masked account number are required." });
    }
  }

  db.run(
    "INSERT INTO payment_methods (user_id, method, provider, details) VALUES (?, ?, ?, ?)",
    [req.user.id, method, provider || null, JSON.stringify(details)],
    function (err) {
      if (err) {
        return res.status(500).json({ error: "Unable to save payment method." });
      }
      res.json({ id: this.lastID, method, provider, details, created_at: new Date().toISOString() });
    }
  );
});

app.get("/api/payment-methods", authenticate, (req, res) => {
  db.all(
    "SELECT id, method, provider, details, created_at FROM payment_methods WHERE user_id = ? ORDER BY created_at DESC",
    [req.user.id],
    (err, rows) => {
      if (err) {
        return res.status(500).json({ error: "Unable to load payment methods." });
      }
      const items = rows.map((row) => ({ ...row, details: JSON.parse(row.details || "{}") }));
      res.json(items);
    }
  );
});

app.listen(PORT, () => {
  console.log(`SkillBridge backend running on http://localhost:${PORT}`);
});
