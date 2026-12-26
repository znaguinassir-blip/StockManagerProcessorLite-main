'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execSync } = require('child_process');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const DIST_DIR = path.join(__dirname, 'MyStocky', 'dist', 'my-stocky', 'browser');
const INDEX_HTML = path.join(DIST_DIR, 'index.html');
const IS_PREVIEW = process.env.SMP_PREVIEW_MODE
  ? process.env.SMP_PREVIEW_MODE === 'true'
  : process.env.NODE_ENV !== 'production';
const TOKEN_SECRET = process.env.SMP_TOKEN_SECRET || crypto.randomBytes(32).toString('hex');

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

// Per-IP failed login throttling (in-memory)
const loginAttempts = new Map();
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 60 * 1000;

function checkRateLimit(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    return { allowed: true };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordFailedAttempt(key) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailedAttempts(key) {
  loginAttempts.delete(key);
}

// Ensure frontend build exists before serving
if (!fs.existsSync(INDEX_HTML)) {
  console.log('[server] Frontend build not found. Running npm run build...');
  execSync('npm run build', { stdio: 'inherit', cwd: __dirname });
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

// ---------------------------------------------------------------------------
// In-memory mock store (Java/Spring Boot backend is not runnable in Node.js)
// ---------------------------------------------------------------------------
const startedAt = Date.now();
const nowIso = () => new Date().toISOString();

const state = {
  setup: {
    state: 'READY',
    setupRequired: false,
    adminExists: true,
    companySetupExists: true,
    completed: true,
    step: 'DONE',
    country: 'TN',
    fiscalCountry: 'TN',
    currency: 'TND',
    defaultTaxRate: 0.19,
    companyName: 'SMP Lite Demo',
    previewMode: IS_PREVIEW,
  },
  company: {
    companyName: 'SMP Lite Demo',
    storeName: 'Magasin Principal',
    address: 'Avenue Habib Bourguiba, Tunis',
    phone: '+216 71 000 000',
    email: 'contact@smplite.local',
    vatRate: 19,
    currency: 'TND',
    currencyDecimals: 3,
    country: 'TN',
    language: 'fr',
  },
  users: IS_PREVIEW
    ? [
        {
          id: 'user-admin',
          username: 'admin',
          passwordHash: hashPassword('admin'),
          fullName: 'Administrateur Demo',
          role: 'ADMIN',
          email: 'admin@smplite.local',
          preferredLanguage: 'fr',
          gender: 'MALE',
          active: true,
          createdAt: nowIso(),
        },
        {
          id: 'user-agent',
          username: 'agent',
          passwordHash: hashPassword('agent'),
          fullName: 'Agent Vente',
          role: 'AGENT',
          email: 'agent@smplite.local',
          preferredLanguage: 'fr',
          gender: 'MALE',
          active: true,
          createdAt: nowIso(),
        },
      ]
    : [],
  locations: [
    { code: 'MAGASIN', label: 'Magasin Principal', type: 'MAGASIN', kind: 'SALE', active: true, parentCode: null, path: 'MAGASIN' },
    { code: 'ENTREPOT', label: 'Entrepôt Central', type: 'ENTREPOT', kind: 'STORAGE', active: true, parentCode: null, path: 'ENTREPOT' },
    { code: 'RAYON_A', label: 'Rayon A', type: 'RAYON', kind: 'STORAGE', active: true, parentCode: 'MAGASIN', path: 'MAGASIN/RAYON_A' },
  ],
  categories: [
    {
      id: 'cat-1',
      nom: 'Outillage',
      description: 'Outils manuels et électroportatifs',
      icon: 'construct',
      couleur: '#1d4ed8',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      nombreProduits: 2,
      nombreProduitsTotal: 2,
      valeurStockTotal: 4200,
      valeurCommercialeTotal: 5900,
      dateCreation: nowIso(),
      dateModification: nowIso(),
    },
    {
      id: 'cat-2',
      nom: 'Électricité',
      description: 'Câbles, interrupteurs et éclairage',
      icon: 'flash',
      couleur: '#059669',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      nombreProduits: 1,
      nombreProduitsTotal: 1,
      valeurStockTotal: 1800,
      valeurCommercialeTotal: 2600,
      dateCreation: nowIso(),
      dateModification: nowIso(),
    },
  ],
  products: [
    {
      id: 'prod-1',
      sku: 'OUT-001',
      nom: 'Perceuse à percussion 750W',
      description: 'Perceuse professionnelle multi-surfaces',
      categorie: 'Outillage',
      categorieId: 'cat-1',
      prixVente: 185,
      stockTotal: 14,
      valeurStock: 1820,
      valeurCommerciale: 2590,
      statut: 'EN_STOCK',
      actif: true,
      codeBarres: '619000000001',
      images: [],
      unitHierarchy: { baseUnit: 'piece', baseUnitLabel: 'Pièce', availableUnits: ['piece'], salesAllowedUnits: ['piece'], defaultSaleUnit: 'piece', rules: [], salePrices: { piece: 185 }, purchasePrices: { piece: 130 } },
      stock: { piece: { unite: 'piece', quantiteActuelle: 14, statut: 'EN_STOCK', localisation: 'MAGASIN', quantitesParLocalisation: { MAGASIN: 9, ENTREPOT: 5 } } },
      pricing: { prixAchat: 130, prixAchatHt: 109.24, prixVente: 155.46, prixVenteTaxe: 185, margePercentage: 30, tvaInclusePrixAchat: false, tvaApplicable: true, tauxTva: 19, devise: 'TND', dateLastUpdate: nowIso() },
      dateCreation: nowIso(),
    },
    {
      id: 'prod-2',
      sku: 'OUT-002',
      nom: 'Coffret tournevis isolés 8 pcs',
      description: 'Jeu de tournevis électricien 1000V',
      categorie: 'Outillage',
      categorieId: 'cat-1',
      prixVente: 65,
      stockTotal: 28,
      valeurStock: 1120,
      valeurCommerciale: 1820,
      statut: 'EN_STOCK',
      actif: true,
      codeBarres: '619000000002',
      images: [],
      unitHierarchy: { baseUnit: 'piece', baseUnitLabel: 'Pièce', availableUnits: ['piece'], salesAllowedUnits: ['piece'], defaultSaleUnit: 'piece', rules: [], salePrices: { piece: 65 }, purchasePrices: { piece: 40 } },
      stock: { piece: { unite: 'piece', quantiteActuelle: 28, statut: 'EN_STOCK', localisation: 'MAGASIN', quantitesParLocalisation: { MAGASIN: 20, ENTREPOT: 8 } } },
      pricing: { prixAchat: 40, prixAchatHt: 33.61, prixVente: 54.62, prixVenteTaxe: 65, margePercentage: 38, tvaInclusePrixAchat: false, tvaApplicable: true, tauxTva: 19, devise: 'TND', dateLastUpdate: nowIso() },
      dateCreation: nowIso(),
    },
    {
      id: 'prod-3',
      sku: 'ELE-001',
      nom: 'Disjoncteur différentiel 40A',
      description: 'Protection 30mA type AC',
      categorie: 'Électricité',
      categorieId: 'cat-2',
      prixVente: 92,
      stockTotal: 4,
      valeurStock: 260,
      valeurCommerciale: 368,
      statut: 'STOCK_FAIBLE',
      actif: true,
      codeBarres: '619000000003',
      images: [],
      unitHierarchy: { baseUnit: 'piece', baseUnitLabel: 'Pièce', availableUnits: ['piece'], salesAllowedUnits: ['piece'], defaultSaleUnit: 'piece', rules: [], salePrices: { piece: 92 }, purchasePrices: { piece: 65 } },
      stock: { piece: { unite: 'piece', quantiteActuelle: 4, statut: 'STOCK_FAIBLE', localisation: 'MAGASIN', quantitesParLocalisation: { MAGASIN: 4 } } },
      pricing: { prixAchat: 65, prixAchatHt: 54.62, prixVente: 77.31, prixVenteTaxe: 92, margePercentage: 29, tvaInclusePrixAchat: false, tvaApplicable: true, tauxTva: 19, devise: 'TND', dateLastUpdate: nowIso() },
      dateCreation: nowIso(),
    },
  ],
  customers: [
    { id: 'cust-1', name: 'Client Comptoir', phone: '', email: '', address: '', active: true, totalSpent: 0, invoiceCount: 0 },
    { id: 'cust-2', name: 'SARL Bâtiment Nord', phone: '+216 71 200 100', email: 'achat@batimentnord.tn', address: 'Ariana', active: true, totalSpent: 1240, invoiceCount: 3 },
  ],
  suppliers: [
    { id: 'sup-1', name: 'Distributeur Outillage TN', code: 'SUP-001', phone: '+216 71 300 400', email: 'commandes@outillage.tn', active: true },
  ],
  invoices: [
    {
      id: 'inv-1',
      numero: 'FAC-2026-0001',
      type: 'VENTE',
      nature: 'VENTE',
      statut: 'VALIDEE',
      paymentStatus: 'PAID',
      customerName: 'SARL Bâtiment Nord',
      customerId: 'cust-2',
      dateCreation: nowIso(),
      totalHt: 310.92,
      totalTva: 59.08,
      totalTtc: 370,
      paidAmount: 370,
      remainingAmount: 0,
      currency: 'TND',
      lines: [],
    },
  ],
  brands: [
    { id: 'br-1', code: 'BOSCH', name: 'Bosch', country: 'DE', sector: 'QUINCAILLERIE', active: true, productCount: 1 },
    { id: 'br-2', code: 'SCHNEIDER', name: 'Schneider Electric', country: 'FR', sector: 'INDUSTRIAL', active: true, productCount: 1 },
  ],
  attributes: [
    { id: 'attr-1', code: 'POWER_W', label: 'Puissance', type: 'NUMBER', unit: 'W', sector: 'QUINCAILLERIE', options: [] },
  ],
  enterpriseConfig: {
    profiles: [
      { key: 'QUINCAILLERIE', label: 'Quincaillerie', description: 'Gestion standard négoce et détail', active: true, recommendedModules: ['UNIVERSAL_CATALOG', 'UNIT_COMPOSITION', 'WAREHOUSES'] },
      { key: 'AUTOMOTIVE', label: 'Automobile', description: 'Pièces et compatibilités véhicules', active: false, recommendedModules: ['VEHICLE_COMPATIBILITY', 'BRANDS_AND_REFERENCES'] },
      { key: 'INDUSTRIAL', label: 'Industriel', description: 'Fournitures industrielles et traçabilité', active: false, recommendedModules: ['INDUSTRIAL_TRACEABILITY', 'TECHNICAL_ATTRIBUTES'] },
      { key: 'CONSTRUCTION', label: 'Bâtiment', description: 'Matériaux et suivi chantier', active: false, recommendedModules: ['PROJECT_MANAGEMENT', 'QUOTATIONS'] },
    ],
    modules: [
      { key: 'UNIVERSAL_CATALOG', layer: 'CORE', label: 'Catalogue universel', description: 'Produits et catégories', dependsOn: [], enabled: true, coreLocked: true, preservedRecordCount: 3, blockingActiveDependents: [] },
      { key: 'UNIT_COMPOSITION', layer: 'BUSINESS', label: 'Conditionnement multi-unités', description: 'Pièce, paquet, carton, palette', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
      { key: 'BRANDS_AND_REFERENCES', layer: 'BUSINESS', label: 'Marques et références', description: 'OEM, EAN et références croisées', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 2, blockingActiveDependents: [] },
      { key: 'TECHNICAL_ATTRIBUTES', layer: 'BUSINESS', label: 'Attributs techniques', description: 'Champs personnalisés par secteur', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 1, blockingActiveDependents: [] },
      { key: 'WAREHOUSES', layer: 'CORE', label: 'Dépôts et emplacements', description: 'Gestion multi-emplacements', dependsOn: [], enabled: true, coreLocked: true, preservedRecordCount: 3, blockingActiveDependents: [] },
    ],
    permissionsMatrix: [],
    effectivePermissions: ['*'],
    layers: [
      { key: 'CORE', label: 'Socle', description: 'Fonctionnalités essentielles' },
      { key: 'BUSINESS', label: 'Métier', description: 'Extensions opérationnelles' },
      { key: 'EXTENSION', label: 'Secteur', description: 'Modules spécialisés' },
    ],
  },
  backups: [],
  exchangeHistory: [],
  notifications: [],
  audits: [],
  sessions: [],
};

function paginate(items, page = 0, pageSize = 20) {
  const p = Math.max(0, Number(page) || 0);
  const s = Math.max(1, Number(pageSize) || 20);
  const start = p * s;
  const content = items.slice(start, start + s);
  const totalElements = items.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / s));
  return {
    content,
    page: p,
    number: p,
    pageSize: s,
    size: s,
    totalElements,
    totalPages,
    hasNext: p + 1 < totalPages,
    hasPrevious: p > 0,
  };
}

function makeToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.username,
      id: user.id,
      role: user.role,
      iat: Date.now(),
      exp: Date.now() + 8 * 60 * 60 * 1000,
    }),
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function decodeToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  try {
    const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.exp === 'number' && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function readBearerUser(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return decodeToken(header.slice(7).trim());
}

function requireRole(roles) {
  return (req, res, next) => {
    const user = readBearerUser(req);
    if (!user) return res.status(401).json({ message: 'Authentication required.' });
    if (roles && !roles.includes(user.role)) return res.status(403).json({ message: 'Forbidden.' });
    req.authUser = user;
    next();
  };
}

// ---------------------------------------------------------------------------
// Setup & Company
// ---------------------------------------------------------------------------
app.get('/api/setup/status', (_req, res) => {
  res.json({
    ...state.setup,
    companyName: state.company.companyName || state.setup.companyName || '',
    previewMode: IS_PREVIEW,
  });
});
app.get('/api/setup/company', (_req, res) => res.json(state.company));
app.post('/api/setup/company', (req, res) => {
  if (state.setup.completed && !state.setup.setupRequired) {
    return res.status(403).json({ message: 'Initial setup is already completed.' });
  }
  const { companyName, storeName, address, phone, vatRate, country, currency, language } = req.body || {};
  if (!companyName || typeof companyName !== 'string' || !companyName.trim()) {
    return res.status(400).json({ message: 'Company name is required.' });
  }
  Object.assign(state.company, {
    companyName: companyName.trim(),
    ...(storeName !== undefined ? { storeName: String(storeName).trim() } : {}),
    ...(address !== undefined ? { address: String(address).trim() } : {}),
    ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
    ...(vatRate !== undefined ? { vatRate: Number(vatRate) } : {}),
    ...(country ? { country: String(country).trim() } : {}),
    ...(currency ? { currency: String(currency).trim() } : {}),
    ...(language ? { language: String(language).trim() } : {}),
  });
  state.setup.companySetupExists = true;
  state.setup.companyName = state.company.companyName;
  if (country) state.setup.country = String(country).trim();
  if (currency) state.setup.currency = String(currency).trim();
  res.json({ ...state.setup, companyName: state.company.companyName });
});
app.post('/api/setup/admin', (req, res) => {
  if (state.setup.completed && !state.setup.setupRequired) {
    return res.status(403).json({ message: 'Initial setup is already completed.' });
  }
  const { username, password, fullName, email, preferredLanguage, gender } = req.body || {};
  const cleanUser = typeof username === 'string' ? username.trim() : '';
  if (!cleanUser) {
    return res.status(400).json({ message: 'Username is required.' });
  }
  if (!password || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ message: 'Password must be at least 6 characters.' });
  }
  const existing = state.users.find((u) => u.username === cleanUser);
  if (!existing) {
    state.users.unshift({
      id: `user-${Date.now()}`,
      username: cleanUser,
      passwordHash: hashPassword(password),
      fullName: typeof fullName === 'string' && fullName.trim() ? fullName.trim() : cleanUser,
      role: 'ADMIN',
      email: typeof email === 'string' ? email.trim() : '',
      preferredLanguage: preferredLanguage || 'fr',
      gender: gender || 'MALE',
      active: true,
      createdAt: nowIso(),
    });
  }
  state.setup.adminExists = true;
  res.json(state.setup);
});
app.post('/api/setup/location', (_req, res) => {
  if (state.setup.completed && !state.setup.setupRequired) {
    return res.status(403).json({ message: 'Initial setup is already completed.' });
  }
  res.json(state.setup);
});
app.post('/api/setup/finalize', (_req, res) => {
  if (state.setup.completed && !state.setup.setupRequired) {
    return res.status(403).json({ message: 'Initial setup is already completed.' });
  }
  state.setup.completed = true;
  state.setup.setupRequired = false;
  state.setup.state = 'READY';
  state.setup.step = 'DONE';
  res.json({ ...state.setup, companyName: state.company.companyName });
});
app.get('/api/admin/company', (_req, res) => res.json(state.company));
app.put('/api/admin/company', requireRole(['ADMIN']), (req, res) => {
  Object.assign(state.company, req.body || {});
  state.setup.companyName = state.company.companyName;
  res.json(state.company);
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
app.post('/api/auth/login', (req, res) => {
  const clientKey = req.ip || req.socket?.remoteAddress || 'local';
  const rate = checkRateLimit(clientKey);
  if (!rate.allowed) {
    res.set('Retry-After', String(rate.retryAfterSec));
    return res.status(429).json({ message: 'Too many attempts. Please try again shortly.' });
  }

  const rawUser = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
  const rawPass = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!rawUser || !rawPass) {
    return res.status(400).json({ message: 'Credentials are required.' });
  }

  const user = state.users.find(
    (u) => u.active !== false && (u.username.toLowerCase() === rawUser.toLowerCase() || (u.email && u.email.toLowerCase() === rawUser.toLowerCase())),
  );
  if (!user || !verifyPassword(rawPass, user.passwordHash)) {
    recordFailedAttempt(clientKey);
    return res.status(401).json({ message: 'Invalid credentials.' });
  }

  clearFailedAttempts(clientKey);
  const token = makeToken(user);
  res.json({
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      preferredLanguage: user.preferredLanguage,
      gender: user.gender,
    },
  });
});

app.post('/api/auth/validate', (req, res) => {
  const payload = decodeToken(req.body?.token || '');
  if (!payload) return res.json({ valid: false });
  res.json({ valid: true, username: payload.sub, role: payload.role });
});

// ---------------------------------------------------------------------------
// System Health
// ---------------------------------------------------------------------------
const healthPayload = () => {
  const mem = process.memoryUsage();
  const heapUsedMb = Math.round(mem.heapUsed / 1024 / 1024);
  const heapMaxMb = Math.round(mem.heapTotal / 1024 / 1024) || 1;
  return {
    status: 'UP',
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    dbStatus: 'IN_MEMORY_STUB',
    memory: {
      heapUsedMb,
      heapMaxMb,
      heapPercent: Math.round((heapUsedMb / heapMaxMb) * 100),
      nonHeapUsedMb: Math.round(mem.rss / 1024 / 1024),
    },
    disk: { freeGb: 10, totalGb: 20, usedPercent: 50 },
    activeThreads: 1,
    warnings: ['Running with in-memory demo backend (Java/Spring Boot backend is not available in this runtime).'],
    jvmVersion: `Node.js ${process.version}`,
    osInfo: `${process.platform} ${process.arch}`,
  };
};
app.get('/api/system/health', (_req, res) => res.json(healthPayload()));
app.get('/api/admin/health', (_req, res) => res.json(healthPayload()));

// ---------------------------------------------------------------------------
// Workspace Hub & Enterprise Config
// ---------------------------------------------------------------------------
app.get('/api/workspace/summary', (_req, res) => {
  res.json({
    stats: { monthlyRevenue: 370, salesInvoicesCount: state.invoices.length, auditEvents: state.audits.length },
    enterprise: { customersCount: state.customers.length, suppliersCount: state.suppliers.length, pendingInvoices: 0, totalInvoices: state.invoices.length },
    stock: { productsCount: state.products.length, categoriesCount: state.categories.length, locationsCount: state.locations.length, alertsCount: state.products.filter((p) => p.statut !== 'EN_STOCK').length },
    sessions: { totalSessions: state.sessions.length, openSessions: 0, agentsCount: state.users.filter((u) => u.role === 'AGENT').length },
    dataExchange: { backupsCount: state.backups.length, operationsCount: state.exchangeHistory.length, lastBackupAt: state.backups[0]?.createdAt ?? null },
  });
});

app.get('/api/enterprise/config', (_req, res) => res.json(state.enterpriseConfig));
app.put('/api/enterprise/config/profiles', (req, res) => {
  const active = new Set(req.body?.activeProfiles || []);
  state.enterpriseConfig.profiles.forEach((p) => { p.active = active.has(p.key); });
  res.json(state.enterpriseConfig);
});
app.patch('/api/enterprise/config/modules/:key', (req, res) => {
  const mod = state.enterpriseConfig.modules.find((m) => m.key === req.params.key);
  if (mod && !mod.coreLocked) mod.enabled = Boolean(req.body?.enabled);
  res.json(state.enterpriseConfig);
});

// ---------------------------------------------------------------------------
// Dashboard & Charts
// ---------------------------------------------------------------------------
function buildDashboard(period = 'MONTH') {
  const totalStockValue = state.products.reduce((s, p) => s + Number(p.valeurStock || 0), 0);
  const monthlyRevenue = state.invoices.reduce((s, inv) => s + Number(inv.totalTtc || 0), 0);
  return {
    scope: 'GLOBAL',
    period,
    periodFrom: nowIso(),
    periodTo: nowIso(),
    statistics: {
      totalProducts: state.products.length,
      totalStockValue,
      pendingInvoices: 0,
      monthlyRevenue,
      salesInvoicesCount: state.invoices.length,
      monthlySalesRevenue: monthlyRevenue,
      monthlyGrossProfit: Math.round(monthlyRevenue * 0.3),
      monthlyNetCashFlow: monthlyRevenue,
      purchaseInvoicesCount: 0,
      monthlyPurchases: 0,
    },
    financial: { collectedAmount: monthlyRevenue, remainingToCollect: 0, returnsCount: 0, returnsAmount: 0 },
    sessionsSummary: { total: state.sessions.length, open: 0, closed: state.sessions.length, totalRevenue: monthlyRevenue },
    recentActivities: [
      { id: 'act-1', type: 'INVOICE', description: 'Facture FAC-2026-0001 validée', timestamp: nowIso(), user: 'admin', status: 'PAID', route: '/app/invoices/history' },
      { id: 'act-2', type: 'STOCK', description: 'Stock faible: Disjoncteur différentiel 40A', timestamp: nowIso(), user: 'system', status: 'WARNING', route: '/app/stock' },
    ],
    metrics: { productsChangePercent: 0, stockChangePercent: 0, invoicesChangePercent: 0, revenueChangePercent: 0 },
    kpiIndicatifs: { grossMarginRatePercent: 32, paymentRatePercent: 100, averageTicketTtc: monthlyRevenue, stockCoverageDays: 45 },
  };
}

app.get('/api/dashboard', (req, res) => res.json(buildDashboard(req.query.period)));
app.get('/api/dashboard/activities', (_req, res) => res.json(buildDashboard()));
app.get('/api/dashboard/statistics', (_req, res) => res.json(buildDashboard().statistics));
app.get('/api/dashboard/aggregate', (req, res) => {
  const dashboard = buildDashboard(req.query.period);
  res.json({
    scope: 'GLOBAL',
    period: req.query.period || 'MONTH',
    dashboard,
    topSellingProducts: state.products.slice(0, 3).map((p, i) => ({
      productId: p.id, productName: p.nom, label: p.nom, salesCount: 5 - i, totalRevenue: p.prixVente * (5 - i), sku: p.sku, maxSales: 5,
    })),
    stockAlerts: state.products.filter((p) => p.stockTotal <= 5).map((p) => ({
      productId: p.id, productName: p.nom, currentStock: p.stockTotal, alertThreshold: 5, status: p.stockTotal === 0 ? 'critical' : 'warning', sku: p.sku, locationCode: 'MAGASIN',
    })),
    revenueChart: [
      { date: '2026-12-20', value: 120 },
      { date: '2026-12-22', value: 240 },
      { date: '2026-12-24', value: 185 },
      { date: '2026-12-26', value: 370 },
    ],
    totalProducts: state.products.length,
    totalStockValue: dashboard.statistics.totalStockValue,
  });
});
app.get('/api/dashboard/product-profitability', (_req, res) => res.json([]));
app.get('/api/dashboard/dead-stock', (_req, res) => res.json([]));
app.get('/api/dashboard/abc-analysis', (_req, res) => res.json({
  items: [],
  summary: { classACount: 0, classBCount: 0, classCCount: 0, classARevenue: 0, classBRevenue: 0, classCRevenue: 0, classAPercentOfCatalog: 0, classBPercentOfCatalog: 0, classCPercentOfCatalog: 0 },
}));
app.get('/api/dashboard/product-health', (req, res) => res.json(paginate([], req.query.page, req.query.pageSize)));
app.get('/api/dashboard/recommendations', (_req, res) => res.json({
  generatedAt: nowIso(),
  summary: { total: 0, reorder: 0, liquidate: 0, discontinue: 0, promote: 0, monitor: 0, star: 0 },
  items: [],
}));
app.get('/api/charts', (_req, res) => res.json({
  stockChart: { labels: ['En stock', 'Stock faible', 'Rupture'], datasets: [{ data: [2, 1, 0], backgroundColor: ['#059669', '#d97706', '#dc2626'] }] },
  invoiceChart: { labels: ['Payées', 'En attente'], datasets: [{ data: [1, 0], backgroundColor: ['#059669', '#d97706'] }] },
  revenueChart: { labels: ['S1', 'S2', 'S3', 'S4'], datasets: [{ label: 'CA', data: [120, 240, 185, 370], borderColor: '#1d4ed8', backgroundColor: 'rgba(29,78,216,0.12)' }] },
  topProductsChart: { labels: state.products.map((p) => p.nom), datasets: [{ label: 'Ventes', data: [5, 4, 2], backgroundColor: '#1d4ed8' }], insights: [] },
}));

// ---------------------------------------------------------------------------
// Categories & Products
// ---------------------------------------------------------------------------
app.get('/api/categories/all', (_req, res) => res.json(state.categories));
app.get('/api/categories', (req, res) => {
  const q = String(req.query.q || '').toLowerCase();
  const filtered = q ? state.categories.filter((c) => c.nom.toLowerCase().includes(q)) : state.categories;
  res.json(paginate(filtered, req.query.page, req.query.pageSize));
});
app.get('/api/categories/:id', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ message: 'Not found' });
  res.json(cat);
});
app.post('/api/categories', (req, res) => {
  const cat = { id: `cat-${Date.now()}`, nom: req.body?.nom || req.body?.name || 'Nouvelle catégorie', description: req.body?.description || '', icon: req.body?.icon || 'pricetag', couleur: req.body?.couleur || '#1d4ed8', parentId: req.body?.parentId || null, actif: true, nombreEnfants: 0, nombreProduits: 0, nombreProduitsTotal: 0, valeurStockTotal: 0, valeurCommercialeTotal: 0, dateCreation: nowIso(), dateModification: nowIso() };
  state.categories.push(cat);
  res.status(201).json(cat);
});
app.put('/api/categories/:id', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ message: 'Not found' });
  Object.assign(cat, req.body || {}, { dateModification: nowIso() });
  res.json(cat);
});
app.delete('/api/categories/:id', (req, res) => {
  state.categories = state.categories.filter((c) => c.id !== req.params.id);
  res.status(204).end();
});
app.get('/api/categories/:id/produits', (req, res) => {
  const items = state.products.filter((p) => p.categorieId === req.params.id);
  res.json(paginate(items, req.query.page, req.query.pageSize));
});

app.get('/api/produits/tax-definitions', (_req, res) => res.json([
  { code: 'TVA_19', name: 'TVA Standard 19%', rate: 0.19, fiscalCountry: 'TN' },
  { code: 'TVA_7', name: 'TVA Réduite 7%', rate: 0.07, fiscalCountry: 'TN' },
  { code: 'EXONERE', name: 'Exonéré 0%', rate: 0, fiscalCountry: 'TN' },
]));
app.get('/api/produits/check-sku', (req, res) => {
  const sku = String(req.query.sku || '').trim();
  const exists = state.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase());
  res.json({ sku, available: !exists, archived: false });
});
app.get('/api/produits/stock-movements/recent', (req, res) => res.json(paginate([], req.query.page, req.query.pageSize)));
app.get('/api/produits/search', (req, res) => {
  const q = String(req.query.q || '').toLowerCase();
  const items = state.products.filter((p) => p.nom.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  res.json(paginate(items, req.query.page, req.query.pageSize));
});
app.get('/api/produits', (req, res) => {
  const q = String(req.query.search || req.query.q || '').toLowerCase();
  const catId = req.query.categoryId;
  const statut = req.query.statut;
  let items = state.products.slice();
  if (q) items = items.filter((p) => p.nom.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q));
  if (catId) items = items.filter((p) => p.categorieId === catId);
  if (statut) items = items.filter((p) => p.statut === statut);
  res.json(paginate(items, req.query.page, req.query.pageSize));
});
app.get('/api/produits/:id', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Not found' });
  res.json(p);
});
app.post('/api/produits', (req, res) => {
  const id = `prod-${Date.now()}`;
  const body = req.body || {};
  const prod = {
    id,
    sku: body.sku || body.reference || `SKU-${Date.now()}`,
    nom: body.nom || body.designation || 'Nouveau produit',
    description: body.description || '',
    categorie: state.categories.find((c) => c.id === body.categorieId)?.nom || '',
    categorieId: body.categorieId || '',
    prixVente: Number(body.prixVente || body.salePrice || 0),
    stockTotal: Number(body.stockTotal || 0),
    valeurStock: 0,
    valeurCommerciale: 0,
    statut: 'EN_STOCK',
    actif: true,
    codeBarres: body.codeBarres || '',
    images: [],
    unitHierarchy: { baseUnit: 'piece', baseUnitLabel: 'Pièce', availableUnits: ['piece'], salesAllowedUnits: ['piece'], defaultSaleUnit: 'piece', rules: [], salePrices: {}, purchasePrices: {} },
    stock: {},
    pricing: { prixAchat: Number(body.prixAchat || 0), prixVente: Number(body.prixVente || 0), prixVenteTaxe: Number(body.prixVente || 0), tauxTva: 19, tvaApplicable: true, devise: state.company.currency, dateLastUpdate: nowIso() },
    dateCreation: nowIso(),
  };
  state.products.unshift(prod);
  res.status(201).json(prod);
});
app.put('/api/produits/:id', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Not found' });
  Object.assign(p, req.body || {});
  res.json(p);
});
app.delete('/api/produits/:id', (req, res) => {
  state.products = state.products.filter((item) => item.id !== req.params.id);
  res.status(204).end();
});
app.get('/api/produits/:id/unit-hierarchy', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  res.json(p?.unitHierarchy || { baseUnit: 'piece', rules: [], availableUnits: ['piece'], salePrices: {}, purchasePrices: {} });
});
app.get('/api/produits/:id/stock-availability', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  res.json({ produitId: req.params.id, baseUnit: 'piece', quantityInBase: p?.stockTotal || 0, views: [{ unit: 'piece', label: 'Pièce', quantity: p?.stockTotal || 0, factorToBase: 1 }], displaySummary: `${p?.stockTotal || 0} pièce(s)` });
});
app.get('/api/produits/:id/invoice-context', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Not found' });
  res.json({ ...p, availableLocations: [{ code: 'MAGASIN', label: 'Magasin Principal', unit: 'piece', quantity: p.stockTotal }], defaultLocation: 'MAGASIN' });
});
app.post('/api/produits/:id/context', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  res.json(p || {});
});

// ---------------------------------------------------------------------------
// Locations & Stock Balances
// ---------------------------------------------------------------------------
function registerLocationRoutes(prefix) {
  app.get(`${prefix}/active`, (_req, res) => res.json(state.locations));
  app.get(`${prefix}/default`, (_req, res) => res.json({ locationCode: 'MAGASIN', label: 'Magasin Principal', location: state.locations[0] }));
  app.get(`${prefix}/policy`, (_req, res) => res.json({ requireLocation: false, allowNegativeStock: false }));
  app.get(`${prefix}/tree`, (_req, res) => res.json([
    { ...state.locations[0], children: [state.locations[2]] },
    { ...state.locations[1], children: [] },
  ]));
  app.get(`${prefix}/:code/products`, (req, res) => res.json(paginate(state.products, req.query.page, req.query.pageSize)));
  app.get(`${prefix}/:code/movements`, (req, res) => res.json(paginate([], req.query.page, req.query.pageSize)));
}
registerLocationRoutes('/api/admin/stock/locations');
registerLocationRoutes('/api/agent/stock/locations');
app.get('/api/sales/stock-location', (_req, res) => res.json({ locationCode: 'MAGASIN', label: 'Magasin Principal' }));
app.get('/api/stock/balances/summary', (_req, res) => res.json({ totalProducts: state.products.length, totalQuantity: state.products.reduce((s, p) => s + p.stockTotal, 0), lowStockCount: 1, outOfStockCount: 0 }));
app.get('/api/stock/balances/per-location', (_req, res) => res.json(state.locations.map((l) => ({ locationCode: l.code, label: l.label, totalQuantity: l.code === 'MAGASIN' ? 33 : 13, productCount: state.products.length }))));
app.get('/api/stock/balances/product/:id', (req, res) => {
  const p = state.products.find((item) => item.id === req.params.id);
  res.json([{ locationCode: 'MAGASIN', label: 'Magasin Principal', quantity: p?.stockTotal || 0, unit: 'piece' }]);
});

// ---------------------------------------------------------------------------
// Catalog, CRM, Suppliers, Invoices, Users, Sessions, Data Exchange
// ---------------------------------------------------------------------------
app.get('/api/catalog/brands', (_req, res) => res.json(state.brands));
app.post('/api/catalog/brands', (req, res) => {
  const brand = { id: `br-${Date.now()}`, active: true, productCount: 0, ...(req.body || {}) };
  state.brands.push(brand);
  res.status(201).json(brand);
});
app.get('/api/catalog/attributes', (_req, res) => res.json(state.attributes));
app.post('/api/catalog/attributes', (req, res) => {
  const attr = { id: `attr-${Date.now()}`, ...(req.body || {}) };
  state.attributes.push(attr);
  res.status(201).json(attr);
});

app.get('/api/admin/customers', (req, res) => res.json(paginate(state.customers, req.query.page, req.query.pageSize)));
app.get('/api/customers', (req, res) => res.json(paginate(state.customers, req.query.page, req.query.pageSize)));
app.get('/api/admin/procurement/suppliers', (req, res) => res.json(paginate(state.suppliers, req.query.page, req.query.pageSize)));
app.get('/api/factures', (req, res) => res.json(paginate(state.invoices, req.query.page, req.query.pageSize)));
app.get('/api/admin/factures', (req, res) => res.json(paginate(state.invoices, req.query.page, req.query.pageSize)));
app.get('/api/agent/factures', (req, res) => res.json(paginate(state.invoices, req.query.page, req.query.pageSize)));
app.get('/api/admin/users', requireRole(['ADMIN']), (req, res) => res.json(paginate(state.users.map(({ passwordHash, ...u }) => u), req.query.page, req.query.pageSize)));
app.get('/api/admin/backups', (_req, res) => res.json(state.backups));
app.get('/api/data-exchange/history', (_req, res) => res.json(state.exchangeHistory));
app.get('/api/notifications', (req, res) => res.json(paginate(state.notifications, req.query.page, req.query.pageSize)));
app.get('/api/audits', (req, res) => res.json(paginate(state.audits, req.query.page, req.query.pageSize)));

// Generic fallback for remaining backend routes not yet migrated
app.all('/api/*', (req, res) => {
  if (req.method === 'GET') {
    if (req.path.endsWith('/all') || req.path.endsWith('/recent') || req.path.endsWith('/inbox')) {
      return res.json([]);
    }
    return res.json(paginate([], req.query.page, req.query.pageSize));
  }
  return res.status(501).json({ error: `API route not yet migrated to Node.js mock: ${req.method} ${req.path}` });
});

// ---------------------------------------------------------------------------
// Static Angular SPA serving + fallback
// ---------------------------------------------------------------------------
app.use(express.static(DIST_DIR, { maxAge: '1h', index: false }));
app.get('*', (_req, res) => {
  res.sendFile(INDEX_HTML);
});

app.listen(PORT, HOST, () => {
  console.log(`[server] Stock Manager Processor Lite running at http://${HOST}:${PORT}`);
});
