const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5000;

// Ensure public/uploads folder exists
const uploadDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Helper to get original filename or append incrementing index if file already exists
function getAvailableFilename(dir, originalname) {
  const ext = path.extname(originalname).toLowerCase() || '.jpg';
  const base = path.basename(originalname, ext)
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'image';

  let candidate = `${base}${ext}`;
  let counter = 1;

  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${base}-${counter}${ext}`;
    counter++;
  }

  return candidate;
}

// Multer Storage Configuration - keeps exact filename, appends -1, -2 if duplicate
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const filename = getAvailableFilename(uploadDir, file.originalname);
    cb(null, filename);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Canonical 301 Permanent Redirect: Force Non-WWW & HTTPS
app.use((req, res, next) => {
  const host = req.headers.host || '';
  const isWww = /^www\./i.test(host);
  const proto = req.headers['x-forwarded-proto'] || (req.secure ? 'https' : 'http');
  const isLocal = ['localhost', '127.0.0.1'].some(localHost => host.includes(localHost));

  if (!isLocal && (isWww || proto === 'http')) {
    const cleanHost = host.replace(/^www\./i, '');
    return res.redirect(301, `https://${cleanHost}${req.originalUrl}`);
  }
  next();
});

// Trailing Slash to Non-Trailing Slash 301 Permanent Redirect (e.g. /crm-lead-management/ -> /crm-lead-management)
app.use((req, res, next) => {
  if (req.path.length > 1 && req.path.endsWith('/') && !req.path.startsWith('/api/') && !req.path.startsWith('/uploads/')) {
    const query = req.url.slice(req.path.length);
    const cleanPath = req.path.replace(/\/+$/, '');
    return res.redirect(301, cleanPath + query);
  }
  next();
});

// Legacy /page/ and /pages/ 301 Permanent Redirects
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p === '/ecommerce-erp') return res.redirect(301, '/e-commerce-erp');
  if (p === '/about-us') return res.redirect(301, '/about');
  if (p === '/contact-us') return res.redirect(301, '/contact');
  if (p === '/terms') return res.redirect(301, '/terms-and-conditions');

  if (/^\/blog\/pages?\/[0-9]+$/i.test(p) || /^\/pages?\/[0-9]+$/i.test(p)) {
    return res.redirect(301, '/blog');
  }

  if (/^\/pages?$/i.test(p)) {
    return res.redirect(301, '/');
  }

  if (/^\/pages?\//i.test(p)) {
    let stripped = p.replace(/^\/pages?\//i, '/');
    if (stripped === '/about-us' || stripped === '/about') return res.redirect(301, '/about');
    if (stripped === '/contact-us' || stripped === '/contact') return res.redirect(301, '/contact');
    if (stripped === '/terms-and-conditions' || stripped === '/terms') return res.redirect(301, '/terms-and-conditions');
    if (stripped === '/privacy-policy') return res.redirect(301, '/privacy-policy');
    if (stripped === '/ecommerce-erp') return res.redirect(301, '/e-commerce-erp');
    if (stripped === '/pricing') return res.redirect(301, '/pricing');
    if (stripped === '/blog' || /^\/[0-9]+$/.test(stripped)) return res.redirect(301, '/blog');
    return res.redirect(301, stripped);
  }

  next();
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
// Serve uploads folder statically
app.use('/uploads', express.static(uploadDir));
// Serve React/Vite production build
const distDir = path.join(__dirname, 'dist');

// Helper to sync an uploaded file or buffer across all web root upload directories
function syncFileToUploadDirs(filename, sourcePathOrBuffer) {
  const targets = [
    path.join(__dirname, 'public', 'uploads'),
    path.join(__dirname, 'dist', 'uploads'),
    path.join(__dirname, 'uploads')
  ];
  for (const dir of targets) {
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, filename);
      if (Buffer.isBuffer(sourcePathOrBuffer)) {
        fs.writeFileSync(dest, sourcePathOrBuffer);
      } else if (typeof sourcePathOrBuffer === 'string' && fs.existsSync(sourcePathOrBuffer)) {
        if (dest !== sourcePathOrBuffer) {
          fs.copyFileSync(sourcePathOrBuffer, dest);
        }
      }
    } catch (e) { /* ignore */ }
  }
}

// Helper to save base64 image strings to real disk files
function saveBase64ToDisk(base64String, preferredName = 'blog-image') {
  if (!base64String || typeof base64String !== 'string' || !base64String.startsWith('data:image/')) {
    return base64String;
  }
  try {
    const matches = base64String.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) return base64String;
    
    let ext = matches[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext.includes('svg')) ext = 'svg';
    
    const filename = getAvailableFilename(uploadDir, `${preferredName}.${ext}`);
    const filePath = path.join(uploadDir, filename);
    const buffer = Buffer.from(matches[2], 'base64');
    fs.writeFileSync(filePath, buffer);

    // Sync across dist/uploads, public/uploads, uploads
    syncFileToUploadDirs(filename, buffer);

    return `/uploads/${filename}`;
  } catch (err) {
    console.error('Error saving base64 to disk:', err);
    return base64String;
  }
}

let pool;

// Local JSON File Fallback Storage for Inquiries & Blogs
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Inquiries storage
const inquiriesFile = path.join(dataDir, 'inquiries.json');
if (!fs.existsSync(inquiriesFile)) {
  fs.writeFileSync(inquiriesFile, JSON.stringify([], null, 2), 'utf8');
}

function getLocalInquiries() {
  try {
    if (fs.existsSync(inquiriesFile)) {
      const content = fs.readFileSync(inquiriesFile, 'utf8');
      return JSON.parse(content) || [];
    }
  } catch (err) {
    console.error('Error reading inquiries.json:', err);
  }
  return [];
}

function saveLocalInquiries(list) {
  const json = JSON.stringify(list, null, 2);
  const targets = [
    inquiriesFile,
    path.join(__dirname, 'public', 'data', 'inquiries.json'),
    path.join(__dirname, 'dist', 'data', 'inquiries.json')
  ];
  for (const file of targets) {
    try {
      const dir = path.dirname(file);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, json, 'utf8');
    } catch (err) {
      console.error('Error saving inquiries json target:', file, err.message);
    }
  }
}

// Blogs storage
const blogsFile = path.join(dataDir, 'blogs.json');
if (!fs.existsSync(blogsFile)) {
  fs.writeFileSync(blogsFile, JSON.stringify([], null, 2), 'utf8');
}

function getLocalBlogs() {
  try {
    if (fs.existsSync(blogsFile)) {
      const content = fs.readFileSync(blogsFile, 'utf8');
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Error reading blogs.json:', err);
  }
  return [];
}

const { generateSitemapXml, saveSitemap } = require('./scripts/generate-sitemap.cjs');

function saveLocalBlogs(list) {
  const json = JSON.stringify(list, null, 2);
  const targets = [
    blogsFile,
    path.join(__dirname, 'public', 'data', 'blogs.json'),
    path.join(__dirname, 'dist', 'data', 'blogs.json')
  ];
  for (const file of targets) {
    try {
      const dir = path.dirname(file);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, json, 'utf8');
    } catch (err) {
      console.error('Error saving blogs json target:', file, err.message);
    }
  }

  // Auto-regenerate sitemap.xml on blog changes
  try {
    saveSitemap();
  } catch (err) {
    console.error('Error auto-generating sitemap in saveLocalBlogs:', err.message);
  }
}

// Initialize MySQL Connection and Table Schema
async function initDB() {
  try {
    // 1. First connect without selecting database to ensure DB exists
    const tempConnection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || ''
    });
    
    const dbName = process.env.DB_NAME || 'vellko_erp';
    await tempConnection.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\`;`);
    await tempConnection.end();

    // 2. Connect with pool selecting the database
    pool = mysql.createPool({
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: dbName,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0
    });

    console.log(`Connected to MySQL database: ${dbName}`);

    // 3. Create table if not exists
    const createTableQuery = `
      CREATE TABLE IF NOT EXISTS blogs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        title VARCHAR(255) NOT NULL,
        category VARCHAR(100) NOT NULL,
        readTime VARCHAR(50) DEFAULT '3 Mins Read',
        excerpt TEXT,
        date VARCHAR(50),
        status ENUM('Draft', 'Published') DEFAULT 'Published',
        isFeatured BOOLEAN DEFAULT false,
        image LONGTEXT,
        imageAlt VARCHAR(255),
        views INT DEFAULT 0,
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;
    await pool.query(createTableQuery);

    // Ensure image, imageAlt, and views columns exist if table was already created
    try {
      await pool.query("ALTER TABLE blogs ADD COLUMN image LONGTEXT;");
    } catch (e) { /* already exists */ }
    try {
      await pool.query("ALTER TABLE blogs ADD COLUMN imageAlt VARCHAR(255);");
    } catch (e) { /* already exists */ }
    try {
      await pool.query("ALTER TABLE blogs ADD COLUMN views INT DEFAULT 0;");
    } catch (e) { /* already exists */ }

    console.log('Blogs database table schema verified/created successfully');

    // Helper to save base64 image strings to real disk files
    function saveBase64ToDisk(base64String) {
      if (!base64String || typeof base64String !== 'string' || !base64String.startsWith('data:image/')) {
        return base64String;
      }
      try {
        const matches = base64String.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (!matches || matches.length !== 3) return base64String;
        
        let ext = matches[1].toLowerCase();
        if (ext === 'jpeg') ext = 'jpg';
        if (ext.includes('svg')) ext = 'svg';
        
        const filename = `blog-img-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
        const filePath = path.join(uploadDir, filename);
        const buffer = Buffer.from(matches[2], 'base64');
        fs.writeFileSync(filePath, buffer);
        return `/uploads/${filename}`;
      } catch (err) {
        console.error('Error saving base64 to disk:', err);
        return base64String;
      }
    }

    // Auto-migrate any existing base64 images in database to disk files
    try {
      const [allBlogs] = await pool.query("SELECT id, image FROM blogs WHERE image LIKE 'data:%'");
      for (const b of allBlogs) {
        const diskPath = saveBase64ToDisk(b.image);
        if (diskPath !== b.image) {
          await pool.query('UPDATE blogs SET image = ? WHERE id = ?', [diskPath, b.id]);
        }
      }
      if (allBlogs.length > 0) {
        console.log(`Migrated ${allBlogs.length} base64 images to clean /uploads/ files.`);
      }
    } catch (migErr) {
      console.error('Error during image migration:', migErr);
    }


    // 4. Create contact_inquiries table if not exists
    const createInquiriesTableQuery = `
      CREATE TABLE IF NOT EXISTS contact_inquiries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        fullName VARCHAR(150) NOT NULL,
        workEmail VARCHAR(150) NOT NULL,
        phoneNumber VARCHAR(50),
        companyName VARCHAR(150),
        jobTitle VARCHAR(100),
        companySize VARCHAR(50),
        requirements TEXT,
        sourcePage VARCHAR(255),
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;
    await pool.query(createInquiriesTableQuery);
    try {
      await pool.query("ALTER TABLE contact_inquiries ADD COLUMN sourcePage VARCHAR(255) AFTER requirements;");
    } catch (e) { /* already exists */ }
    // 5. Ensure the rich Table-of-Contents test blog exists
    const testBlogTitle = 'Complete Guide to Enterprise ERP Implementation: Strategies, Architecture and ROI in 2026';
    const [existingTestBlog] = await pool.query('SELECT id FROM blogs WHERE title = ?', [testBlogTitle]);
    if (existingTestBlog.length === 0) {
      const fullContent = [
        '<p>Modern enterprises operate in increasingly fast-paced environments where fragmented data, siloed communication, and manual reporting significantly slow down decision-making. Adopting a unified Enterprise Resource Planning (ERP) platform is no longer optionalâ€”it is the foundational operating system of high-growth businesses.</p>',
        '<p>In this comprehensive guide, we unpack the proven methodologies, architectural choices, and practical frameworks required to successfully deploy an enterprise ERP system with maximum ROI.</p>',
        '<h2>1. Understanding Enterprise ERP in the Modern Era</h2>',
        '<p>At its core, an ERP platform integrates key business operations into a single source of truth. From supply chain and procurement to financial ledger management and HR payroll, centralized operations eliminate redundant data entry and costly communication gaps.</p>',
        '<h3>1.1 Core Modules and Workflow Synergy</h3>',
        '<p>A comprehensive ERP solution typically connects the following critical pillars:</p>',
        '<ul>',
        '<li><strong>Financial Accounting & Compliance:</strong> Real-time general ledger tracking, automated GST invoice generation, and bank reconciliations.</li>',
        '<li><strong>Inventory & Multi-Warehouse Tracking:</strong> Live stock movement alerts, batch/serial tracking, and automated reorder points.</li>',
        '<li><strong>Automated Call & CRM Integration:</strong> Automatic call recording import, transcript generation, and direct attachment to client accounts.</li>',
        '<li><strong>Human Resource & Payroll (HRMS):</strong> Biometric time-tracking, leave management, and one-click salary disbursement.</li>',
        '</ul>',
        '<h3>1.2 Cloud Architecture vs Legacy On-Premise</h3>',
        '<p>Traditional on-premise ERP software demanded expensive local servers, dedicated IT maintenance staff, and complex manual updates. In contrast, modern cloud ERP platforms provide 99.99% uptime, end-to-end TLS encryption, seamless remote access across devices, and instant automatic updates without downtime.</p>',
        '<div class="cta-style-2" style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:24px; margin:28px 0; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:20px; box-shadow:0 2px 8px rgba(0,0,0,0.04);">',
        '<div style="flex:1; min-width:260px;">',
        '<h4 style="color:#1e293b; margin:0 0 6px 0; font-size:1.15rem; font-weight:700;">Ready to Transform Your Enterprise Operations?</h4>',
        '<p style="color:#64748b; margin:0; line-height:1.6; font-size:0.95rem;">Experience live demo access to Vellko ERP modules customized for your industry workflows.</p>',
        '</div>',
        '<a href="/contact" rel="nofollow noopener noreferrer" target="_blank" style="display:inline-block; background:#DC1436; color:#ffffff; padding:10px 24px; border-radius:6px; font-weight:700; text-decoration:none; font-size:0.88rem; letter-spacing:0.04em; text-transform:uppercase; box-shadow:0 2px 8px rgba(220,20,54,0.35);">Schedule Live Demo</a>',
        '</div>',
        '<h2>2. Essential Phases for Successful ERP Implementation</h2>',
        '<p>According to industry research, over 50% of ERP implementation friction occurs due to poor change management rather than software limitations. Following a structured multi-phase deployment roadmap ensures smooth adoption.</p>',
        '<h3>2.1 Requirement Gathering and Gap Analysis</h3>',
        '<p>Begin by mapping every team daily manual processes. Document standard operating procedures (SOPs), identify bottlenecks, and define key performance indicators (KPIs) such as order fulfillment speed and billing accuracy.</p>',
        '<h3>2.2 Data Cleansing and Migration</h3>',
        '<p>Before importing legacy data into the new ERP, perform thorough data hygiene. Eliminate duplicate vendor contacts, archive obsolete inventory SKUs, and verify opening ledger balances.</p>',
        '<h3>2.3 User Training and Role-Based Onboarding</h3>',
        '<p>Provide tailored, interactive training sessions for each department. Warehouse managers require barcode scanning workflows, while finance controllers need automated reconciliation dashboards.</p>',
        '<h2>3. Calculating Real-World ERP ROI and Business Impact</h2>',
        '<p>Investing in enterprise ERP generates direct financial return across multiple business functions:</p>',
        '<ul>',
        '<li><strong>30â€“45% Reduction in Administrative Overhead:</strong> Automated invoicing and reporting eliminates hours of manual data entry each week.</li>',
        '<li><strong>20% Improvement in Inventory Turnover:</strong> Accurate demand forecasting prevents stockouts and over-purchasing.</li>',
        '<li><strong>99.8% Billing & Tax Compliance Accuracy:</strong> Built-in tax engines eliminate costly calculation errors and penalty risks.</li>',
        '</ul>',
        '<div class="cta-style-1" style="display:flex; align-items:flex-start; gap:16px; background:#fff1f2; border-left:4px solid #DC1436; border-radius:0 12px 12px 0; padding:20px 24px; margin:28px 0; box-shadow:0 2px 5px rgba(220,20,54,0.04);">',
        '<div style="flex-shrink:0; width:44px; height:44px; border-radius:50%; background:#ffe4e6; display:flex; align-items:center; justify-content:center; font-size:20px; color:#DC1436;">ðŸ’¼</div>',
        '<div style="flex:1;">',
        '<h4 style="color:#881337; margin:0 0 6px 0; font-size:1.1rem; font-weight:700;">Executive Strategy Tip</h4>',
        '<p style="color:#475569; margin:0; font-style:italic; line-height:1.6; font-size:0.95rem;">Appoint a dedicated internal project champion to lead departmental communication and ensure alignment between software milestones and business targets.</p>',
        '</div>',
        '</div>',
        '<h2>4. Frequently Asked Questions</h2>',
        '<details class="vellko-faq-accordion" style="background:#ffffff; border:1px solid #fecdd3; border-left:4px solid #DC1436; border-radius:8px 12px 12px 8px; margin:18px 0; overflow:hidden; box-shadow:0 1px 3px rgba(220,20,54,0.04);">',
        '<summary style="display:flex; align-items:center; justify-content:space-between; padding:16px 20px; cursor:pointer; font-weight:700; color:#881337; font-size:1.02rem; list-style:none; user-select:none;">',
        '<span style="display:flex; align-items:center; gap:10px;">',
        '<span style="display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:50%; background:#ffe4e6; color:#DC1436; font-size:0.78rem; font-weight:800;">Q</span>',
        '<span>How long does a typical ERP deployment take with Vellko?</span>',
        '</span>',
        '<span class="faq-chevron" style="color:#DC1436; font-size:1.15rem; transition:transform 0.2s ease;">â–¾</span>',
        '</summary>',
        '<div style="padding:10px 20px 16px 54px; color:#475569; line-height:1.65; font-size:0.95rem; border-top:1px dashed #ffe4e6;">',
        '<p style="margin:0;">Standard cloud deployment for small to mid-sized enterprises typically takes 2 to 4 weeks, including data migration and team training. Complex multi-branch setups take between 6 to 8 weeks.</p>',
        '</div>',
        '</details>',
        '<details class="vellko-faq-accordion" style="background:#ffffff; border:1px solid #fecdd3; border-left:4px solid #DC1436; border-radius:8px 12px 12px 8px; margin:18px 0; overflow:hidden; box-shadow:0 1px 3px rgba(220,20,54,0.04);">',
        '<summary style="display:flex; align-items:center; justify-content:space-between; padding:16px 20px; cursor:pointer; font-weight:700; color:#881337; font-size:1.02rem; list-style:none; user-select:none;">',
        '<span style="display:flex; align-items:center; gap:10px;">',
        '<span style="display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:50%; background:#ffe4e6; color:#DC1436; font-size:0.78rem; font-weight:800;">Q</span>',
        '<span>Can our existing CRM and call recording audio files be linked automatically?</span>',
        '</span>',
        '<span class="faq-chevron" style="color:#DC1436; font-size:1.15rem; transition:transform 0.2s ease;">â–¾</span>',
        '</summary>',
        '<div style="padding:10px 20px 16px 54px; color:#475569; line-height:1.65; font-size:0.95rem; border-top:1px dashed #ffe4e6;">',
        '<p style="margin:0;">Yes. Vellko ERP features native call logging and transcription integrations that automatically link incoming/outgoing audio records and transcripts directly to customer contact cards.</p>',
        '</div>',
        '</details>'
      ].join('\n');

      await pool.query(
        'INSERT INTO blogs (title, category, readTime, excerpt, date, status, isFeatured, image, imageAlt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          testBlogTitle,
          'ERP Modules',
          '6 Mins Read',
          fullContent,
          'Aug 26, 2026',
          'Published',
          1,
          '/uploads/26522da9c38d01c3c08e1e82de48bd12c96f8c56.jpg',
          'Enterprise ERP Implementation Strategy 2026'
        ]
      );
      console.log('Seeded complete Table-of-Contents rich test blog post into MySQL.');
    }
  } catch (error) {
    console.error('MySQL Database Initialization Error:', error);
  }
}

// REST API Endpoints

// 0. POST /api/upload - Handle file upload and return public URL path
app.post('/api/upload', upload.single('image'), (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ message: 'No file uploaded' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;

    // Sync across dist/uploads, public/uploads, and root uploads
    syncFileToUploadDirs(req.file.filename, path.join(uploadDir, req.file.filename));

    res.status(200).json({
      url: fileUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size
    });
  } catch (error) {
    res.status(500).json({ message: 'Error uploading file', error: error.message });
  }
});

// 0b. GET /api/uploads - List all uploaded images
app.get('/api/uploads', (req, res) => {
  try {
    if (!fs.existsSync(uploadDir)) {
      return res.json([]);
    }
    const files = fs.readdirSync(uploadDir);
    const images = files
      .filter(f => /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(f))
      .map(f => {
        const stats = fs.statSync(path.join(uploadDir, f));
        return {
          filename: f,
          url: `/uploads/${f}`,
          createdAt: stats.mtime
        };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(images);
  } catch (error) {
    res.status(500).json({ message: 'Error listing uploaded images', error: error.message });
  }
});

// 1. GET /api/blogs - Fetch blogs based on filters
app.get('/api/blogs', async (req, res) => {
  const { status, category, isFeatured, q } = req.query;

  // Try MySQL if available
  if (pool) {
    try {
      let sql = 'SELECT * FROM blogs WHERE 1=1';
      const params = [];

      if (status) {
        sql += ' AND status = ?';
        params.push(status);
      }
      if (category) {
        sql += ' AND category = ?';
        params.push(category);
      }
      if (isFeatured !== undefined) {
        sql += ' AND isFeatured = ?';
        params.push(isFeatured === 'true' ? 1 : 0);
      }
      if (q) {
        sql += ' AND (title LIKE ? OR excerpt LIKE ?)';
        params.push(`%${q}%`, `%${q}%`);
      }

      sql += ' ORDER BY createdAt DESC';

      const [rows] = await pool.query(sql, params);
      
      const formattedBlogs = rows.map(row => ({
        ...row,
        _id: (row.id || row._id || '').toString(),
        views: Number(row.views) || 0,
        isFeatured: !!row.isFeatured
      }));

      // Cache full list to blogs.json
      if (!status && !category && isFeatured === undefined && !q && rows.length > 0) {
        saveLocalBlogs(formattedBlogs);
      }

      return res.json(formattedBlogs);
    } catch (mysqlErr) {
      console.error('MySQL query error (falling back to JSON):', mysqlErr.message);
    }
  }

  // Fallback to local JSON storage
  let localBlogs = getLocalBlogs();
  if (status) {
    localBlogs = localBlogs.filter(b => b.status === status);
  }
  if (category) {
    localBlogs = localBlogs.filter(b => b.category === category);
  }
  if (isFeatured !== undefined) {
    const featBool = isFeatured === 'true';
    localBlogs = localBlogs.filter(b => !!b.isFeatured === featBool);
  }
  if (q) {
    const lowerQ = q.toLowerCase();
    localBlogs = localBlogs.filter(b => 
      (b.title && b.title.toLowerCase().includes(lowerQ)) ||
      (b.excerpt && b.excerpt.toLowerCase().includes(lowerQ))
    );
  }

  return res.json(localBlogs);
});

// 2. POST /api/blogs/:id/view - Increment blog views by 1 when URL is visited
app.post('/api/blogs/:id/view', async (req, res) => {
  const { id } = req.params;
  let newViews = 1;

  // Update local JSON
  const localList = getLocalBlogs();
  const index = localList.findIndex(b => String(b.id) === String(id) || String(b._id) === String(id));
  if (index !== -1) {
    localList[index].views = (Number(localList[index].views) || 0) + 1;
    newViews = localList[index].views;
    saveLocalBlogs(localList);
  }

  // Update MySQL if available
  if (pool) {
    try {
      await pool.query('UPDATE blogs SET views = COALESCE(views, 0) + 1 WHERE id = ?', [id]);
      const [rows] = await pool.query('SELECT id, views FROM blogs WHERE id = ?', [id]);
      if (rows.length > 0) {
        newViews = rows[0].views;
      }
    } catch (dbErr) {
      console.error('MySQL view increment error:', dbErr.message);
    }
  }

  res.json({ success: true, views: newViews });
});

// 3. POST /api/blogs - Create a new blog
app.post('/api/blogs', async (req, res) => {
  try {
    const {
      title,
      category,
      readTime,
      excerpt,
      date,
      status,
      isFeatured,
      image,
      imageAlt,
      seoTitle,
      metaDesc,
      focusKeyword,
      slug,
      ogTitle,
      ogDesc,
      ogImg,
      twitterTitle,
      twitterDesc,
      twitterCard,
      rawSchema
    } = req.body;

    if (!title) {
      return res.status(400).json({ message: 'Blog title is required' });
    }

    const cleanImage = image ? saveBase64ToDisk(image) : null;
    const cleanOgImg = ogImg ? saveBase64ToDisk(ogImg) : null;
    const displayDate = date || new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    const nowId = Date.now();
    const finalSlug = slug || title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

    const newBlog = {
      id: nowId,
      _id: nowId.toString(),
      slug: finalSlug,
      title,
      category: category || 'ERP Modules',
      readTime: readTime || '3 Mins Read',
      excerpt: excerpt || '',
      date: displayDate,
      status: status || 'Published',
      isFeatured: !!isFeatured,
      image: cleanImage,
      imageAlt: imageAlt || null,
      seoTitle: seoTitle || title,
      metaDesc: metaDesc || '',
      focusKeyword: focusKeyword || '',
      ogTitle: ogTitle || title,
      ogDesc: ogDesc || '',
      ogImg: cleanOgImg || cleanImage,
      twitterTitle: twitterTitle || title,
      twitterDesc: twitterDesc || '',
      twitterCard: twitterCard || 'Summary Large Image',
      rawSchema: rawSchema || '',
      views: 0,
      createdAt: new Date().toISOString()
    };

    // 1. Save to local blogs.json
    const localList = getLocalBlogs();
    localList.unshift(newBlog);
    saveLocalBlogs(localList);

    // 2. Also insert to MySQL if pool is active
    if (pool) {
      try {
        const sql = `
          INSERT INTO blogs (title, category, readTime, excerpt, date, status, isFeatured, image, imageAlt, seoTitle, metaDesc, focusKeyword, slug, ogTitle, ogDesc, ogImg, twitterTitle, twitterDesc, twitterCard, rawSchema, views)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
        `;
        const [result] = await pool.query(sql, [
          newBlog.title,
          newBlog.category,
          newBlog.readTime,
          newBlog.excerpt,
          newBlog.date,
          newBlog.status,
          newBlog.isFeatured ? 1 : 0,
          newBlog.image,
          newBlog.imageAlt,
          newBlog.seoTitle,
          newBlog.metaDesc,
          newBlog.focusKeyword,
          newBlog.slug,
          newBlog.ogTitle,
          newBlog.ogDesc,
          newBlog.ogImg,
          newBlog.twitterTitle,
          newBlog.twitterDesc,
          newBlog.twitterCard,
          newBlog.rawSchema
        ]);
        if (result && result.insertId) {
          newBlog.id = result.insertId;
          newBlog._id = result.insertId.toString();
          localList[0].id = result.insertId;
          localList[0]._id = result.insertId.toString();
          saveLocalBlogs(localList);
        }
      } catch (dbErr) {
        console.error('MySQL insert error (saved to JSON fallback):', dbErr.message);
      }
    }

    res.status(201).json(newBlog);
  } catch (error) {
    console.error('Error creating blog:', error);
    res.status(400).json({ message: 'Error creating blog', error: error.message });
  }
});

// 4. PUT /api/blogs/:id - Update an existing blog
app.put('/api/blogs/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const cleanImage = req.body.image ? saveBase64ToDisk(req.body.image) : req.body.image;

    // Update in local JSON
    const localList = getLocalBlogs();
    const index = localList.findIndex(b => String(b.id) === String(id) || String(b._id) === String(id));
    let updatedBlog = null;

    if (index !== -1) {
      localList[index] = {
        ...localList[index],
        ...req.body,
        ...(req.body.image !== undefined ? { image: cleanImage } : {}),
        _id: (localList[index].id || id).toString(),
        isFeatured: req.body.isFeatured !== undefined ? !!req.body.isFeatured : localList[index].isFeatured
      };
      updatedBlog = localList[index];
      saveLocalBlogs(localList);
    }

    // Update in MySQL if pool is active
    if (pool) {
      try {
        const fields = [];
        const params = [];
        const allowedFields = [
          'title', 'category', 'readTime', 'excerpt', 'date', 'status', 'isFeatured',
          'image', 'imageAlt', 'seoTitle', 'metaDesc', 'focusKeyword', 'slug',
          'ogTitle', 'ogDesc', 'ogImg', 'twitterTitle', 'twitterDesc', 'twitterCard', 'rawSchema'
        ];
        
        allowedFields.forEach(field => {
          if (req.body[field] !== undefined) {
            fields.push(`\`${field}\` = ?`);
            if (field === 'isFeatured') {
              params.push(req.body[field] ? 1 : 0);
            } else if (field === 'image') {
              params.push(cleanImage);
            } else {
              params.push(req.body[field]);
            }
          }
        });

        if (fields.length > 0) {
          params.push(id);
          const sql = `UPDATE blogs SET ${fields.join(', ')} WHERE id = ?`;
          await pool.query(sql, params);
          const [rows] = await pool.query('SELECT * FROM blogs WHERE id = ?', [id]);
          if (rows.length > 0) {
            updatedBlog = {
              ...rows[0],
              _id: rows[0].id.toString(),
              isFeatured: !!rows[0].isFeatured
            };
          }
        }
      } catch (dbErr) {
        console.error('MySQL update error (updated in JSON fallback):', dbErr.message);
      }
    }

    if (!updatedBlog && index === -1) {
      return res.status(404).json({ message: 'Blog not found' });
    }

    res.json(updatedBlog || { message: 'Blog updated successfully', id });
  } catch (error) {
    console.error('Error updating blog:', error);
    res.status(400).json({ message: 'Error updating blog', error: error.message });
  }
});

// 5. DELETE /api/blogs/:id - Delete a blog
app.delete('/api/blogs/:id', async (req, res) => {
  try {
    const { id } = req.params;

    // Delete from local JSON
    const localList = getLocalBlogs().filter(b => String(b.id) !== String(id) && String(b._id) !== String(id));
    saveLocalBlogs(localList);

    // Delete from MySQL if pool is active
    if (pool) {
      try {
        await pool.query('DELETE FROM blogs WHERE id = ?', [id]);
      } catch (dbErr) {
        console.error('MySQL delete error:', dbErr.message);
      }
    }

    res.json({ message: 'Blog deleted successfully', id });
  } catch (error) {
    console.error('Error deleting blog:', error);
    res.status(500).json({ message: 'Error deleting blog', error: error.message });
  }
});

// 5. POST /api/blogs/seed - Seed default data if database table is empty
app.post('/api/blogs/seed', async (req, res) => {
  try {
    const [countRows] = await pool.query('SELECT COUNT(*) as count FROM blogs');
    const count = countRows[0].count;
    
    if (count > 0) {
      return res.json({ message: 'Database already has blogs. Seeding skipped.', count });
    }

    const defaultBlogs = [
      // 1. Featured Blog
      {
        title: "Vellko ERP now imports and transcribes your call recordings automatically",
        category: "Vellko Call Recording",
        readTime: "4 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since 1966,",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: true
      },
      // 2. Secondary list blogs
      {
        title: "How ERP Modules help coordinate retail workflows",
        category: "ERP Modules",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since 1966,",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "Introducing Vellko ERP for manufacturing business optimization",
        category: "ERP Modules",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since 1966,",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "Healthcare compliance and digital record keeping in 2026",
        category: "ERP Modules",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since 1966,",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "10 reasons to migrate inventory management to cloud ERP",
        category: "ERP Modules",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry. Lorem Ipsum has been the industry's standard dummy text ever since 1966,",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      // 3. Latest blogs grid
      {
        title: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        category: "ERP eCommerce",
        readTime: "6 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        category: "ERP Manufacturing",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        category: "ERP Real Estate",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      },
      {
        title: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        category: "ERP Healthcare",
        readTime: "3 Mins Read",
        excerpt: "Lorem Ipsum is simply dummy text of the printing and typesetting industry......",
        date: "Aug 5, 2026",
        status: "Published",
        isFeatured: false
      }
    ];

    for (const blog of defaultBlogs) {
      await pool.query(
        'INSERT INTO blogs (title, category, readTime, excerpt, date, status, isFeatured) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [blog.title, blog.category, blog.readTime, blog.excerpt, blog.date, blog.status, blog.isFeatured ? 1 : 0]
      );
    }

    res.json({ message: 'Seeded default blogs successfully to MySQL', count: defaultBlogs.length });
  } catch (error) {
    res.status(500).json({ message: 'Error seeding MySQL database', error: error.message });
  }
});

// Helper to resolve client IP address from request headers/socket
function getRequestClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return (req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
}

app.get('/api/ip', (req, res) => {
  res.json({ ip: getRequestClientIp(req) });
});

// 6. POST /api/contact - Save contact inquiries
app.post('/api/contact', async (req, res) => {
  try {
    const { fullName, workEmail, email, phoneNumber, phone, companyName, company, jobTitle, companySize, requirements, message, sourcePage, ipaddress, ipAddress } = req.body;
    const finalEmail = workEmail || email;
    const finalPhone = phoneNumber || phone || '';
    const finalCompany = companyName || company || '';
    const finalReqs = requirements || message || '';
    const resolvedIp = (ipaddress || ipAddress || '').trim() || getRequestClientIp(req);

    if (!fullName || !finalEmail) {
      return res.status(400).json({ message: 'Full name and email are required.' });
    }

    const newInquiry = {
      id: Date.now(),
      fullName,
      workEmail: finalEmail,
      phoneNumber: finalPhone,
      companyName: finalCompany,
      jobTitle: jobTitle || '',
      companySize: companySize || '1-10 employees',
      requirements: finalReqs,
      sourcePage: sourcePage || '/contact',
      ipaddress: resolvedIp,
      createdAt: new Date().toISOString()
    };

    // 1. Always save to local JSON file for bulletproof persistence
    const localList = getLocalInquiries();
    localList.unshift(newInquiry);
    saveLocalInquiries(localList);

    // 2. Also save to MySQL database if connection pool is active
    if (pool) {
      try {
        const sql = `
          INSERT INTO contact_inquiries (fullName, workEmail, phoneNumber, companyName, jobTitle, companySize, requirements, sourcePage)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `;
        const [result] = await pool.query(sql, [
          newInquiry.fullName,
          newInquiry.workEmail,
          newInquiry.phoneNumber,
          newInquiry.companyName,
          newInquiry.jobTitle,
          newInquiry.companySize,
          newInquiry.requirements,
          newInquiry.sourcePage
        ]);
        newInquiry.id = result.insertId;
      } catch (dbErr) {
        console.error('MySQL insert error (persisted to JSON fallback):', dbErr.message);
      }
    }

    // 3. Asynchronously forward to Feedxo Ingest API as redundancy
    const FEEDXO_INGEST_URL = 'https://app.feedxo.io/api/v1/source/b97e30e6-2c7c-42f7-bb52-d78eefc2be23/ingest?api_key=f53c2707f0bf4962b0a21e89ceee057d';
    try {
      fetch(FEEDXO_INGEST_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'contactform',
          pageurl: req.body.pageurl || (req.headers.referer || `https://vellkoerp.com${newInquiry.sourcePage}`),
          sourcePage: newInquiry.sourcePage,
          fullName: newInquiry.fullName,
          name: newInquiry.fullName,
          workEmail: newInquiry.workEmail,
          email: newInquiry.workEmail,
          phoneNumber: newInquiry.phoneNumber,
          phone: newInquiry.phoneNumber,
          companyName: newInquiry.companyName,
          company: newInquiry.companyName,
          jobTitle: newInquiry.jobTitle,
          companySize: newInquiry.companySize,
          requirements: newInquiry.requirements,
          message: newInquiry.requirements,
          ipaddress: newInquiry.ipaddress
        })
      }).catch(err => console.warn('Feedxo server forward error:', err.message));
    } catch (fErr) { /* ignore */ }
    
    res.status(201).json({ message: 'Inquiry saved successfully', id: newInquiry.id, inquiry: newInquiry });
  } catch (error) {
    console.error('Error saving contact inquiry:', error);
    res.status(500).json({ message: 'Error saving contact inquiry', error: error.message });
  }
});

// 7. GET /api/contact - Fetch all contact inquiries (For Admin Dashboard)
app.get('/api/contact', async (req, res) => {
  try {
    if (pool) {
      try {
        const [rows] = await pool.query('SELECT * FROM contact_inquiries ORDER BY createdAt DESC');
        if (rows && rows.length > 0) {
          return res.json(rows);
        }
      } catch (dbErr) {
        console.error('MySQL query error, using local fallback:', dbErr.message);
      }
    }
    const localList = getLocalInquiries();
    res.json(localList);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching contact inquiries', error: error.message });
  }
});

// 8. DELETE /api/contact/:id - Delete a contact inquiry
app.delete('/api/contact/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (pool) {
      try {
        await pool.query('DELETE FROM contact_inquiries WHERE id = ?', [id]);
      } catch (dbErr) {
        console.error('MySQL delete error:', dbErr.message);
      }
    }
    const localList = getLocalInquiries().filter(inq => String(inq.id) !== String(id));
    saveLocalInquiries(localList);
    res.json({ message: 'Inquiry deleted successfully', id });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting inquiry', error: error.message });
  }
});

// 9. GET /sitemap.xml - Dynamic XML sitemap
app.get('/sitemap.xml', (req, res) => {
  try {
    const blogs = getLocalBlogs();
    const xml = generateSitemapXml(blogs);
    res.header('Content-Type', 'application/xml');
    res.send(xml);
  } catch (err) {
    res.status(500).send('Error generating sitemap');
  }
});

// React Router fallback - Serve pre-rendered HTML if available, otherwise index.html
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
    return next();
  }

  const cleanPath = req.path.replace(/^\/+|\/+$/g, '');
  
  if (!cleanPath) {
    return res.sendFile(path.join(distDir, 'index.html'));
  }

  const directFile = path.join(distDir, `${cleanPath}.html`);
  if (fs.existsSync(directFile)) {
    return res.sendFile(directFile);
  }

  const dirFile = path.join(distDir, cleanPath, 'index.html');
  if (fs.existsSync(dirFile)) {
    return res.sendFile(dirFile);
  }

  if (cleanPath.startsWith('blog/') && cleanPath !== 'blog/admin') {
    const slug = cleanPath.replace(/^blog\//, '').trim().toLowerCase();
    const localBlogs = getLocalBlogs();
    const blog = localBlogs.find(b => {
      const bSlug = (b.slug || '').toLowerCase().trim();
      const bTitleSlug = (b.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      const bId = String(b.id || b._id || '');
      return bSlug === slug || bTitleSlug === slug || bId === slug;
    });

    if (blog) {
      try {
        let indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
        const pageUrl = `https://vellkoerp.com/${cleanPath}`;
        const title = (blog.seoTitle && blog.seoTitle.trim()) ? blog.seoTitle.trim() : `${blog.title} | Vellko ERP Blog`;
        const cleanDesc = (blog.metaDesc && blog.metaDesc.trim())
          ? blog.metaDesc.trim()
          : (blog.excerpt ? blog.excerpt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160) : 'Read insightful ERP analysis on the Vellko ERP blog.');
        const rawImg = blog.ogImg || blog.image || 'https://vellkoerp.com/assets/logo-bAy9mXr5.png';
        const imgUrl = rawImg.startsWith('http') ? rawImg : `https://vellkoerp.com${rawImg.startsWith('/') ? '' : '/'}${rawImg}`;

        indexHtml = indexHtml.replace(/<title>.*?<\/title>/is, `<title>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</title>`);
        indexHtml = indexHtml.replace(/<meta name="description" content=".*?"\s*\/?>/is, `<meta name="description" content="${cleanDesc.replace(/"/g, '&quot;')}" />`);
        indexHtml = indexHtml.replace(/<link rel="canonical" href=".*?"\s*\/?>/is, `<link rel="canonical" href="${pageUrl}" />`);
        indexHtml = indexHtml.replace(/<meta property="og:title" content=".*?"\s*\/?>/is, `<meta property="og:title" content="${title.replace(/"/g, '&quot;')}" />`);
        indexHtml = indexHtml.replace(/<meta property="og:description" content=".*?"\s*\/?>/is, `<meta property="og:description" content="${cleanDesc.replace(/"/g, '&quot;')}" />`);
        indexHtml = indexHtml.replace(/<meta property="og:url" content=".*?"\s*\/?>/is, `<meta property="og:url" content="${pageUrl}" />`);
        indexHtml = indexHtml.replace(/<meta property="og:image" content=".*?"\s*\/?>/is, `<meta property="og:image" content="${imgUrl}" />`);
        indexHtml = indexHtml.replace(/<meta property="og:type" content=".*?"\s*\/?>/is, `<meta property="og:type" content="article" />`);
        indexHtml = indexHtml.replace(/<meta name="twitter:title" content=".*?"\s*\/?>/is, `<meta name="twitter:title" content="${title.replace(/"/g, '&quot;')}" />`);
        indexHtml = indexHtml.replace(/<meta name="twitter:description" content=".*?"\s*\/?>/is, `<meta name="twitter:description" content="${cleanDesc.replace(/"/g, '&quot;')}" />`);
        indexHtml = indexHtml.replace(/<meta name="twitter:image" content=".*?"\s*\/?>/is, `<meta name="twitter:image" content="${imgUrl}" />`);

        const initScript = `<script>window.__INITIAL_BLOG__ = ${JSON.stringify(blog).replace(/</g, '\\u003c')};</script>\n`;
        indexHtml = indexHtml.replace('</head>', `  ${initScript}</head>`);

        return res.send(indexHtml);
      } catch (err) {
        console.error('Error rendering dynamic blog in server.cjs:', err.message);
      }
    }
  }

  if (cleanPath.startsWith('blog')) {
    return res.sendFile(path.join(distDir, 'index.html'));
  }

  res.status(404).send('<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><h1>404 Not Found</h1><p>The requested URL was not found on this server.</p></body></html>');
});

// Start Server after database is initialized
initDB().then(() => {
  try {
    saveSitemap();
  } catch (err) {
    console.error('Error generating initial sitemap:', err.message);
  }
  app.listen(PORT, () => {
    console.log('Backend server is running on port ' + PORT);
  });
});
