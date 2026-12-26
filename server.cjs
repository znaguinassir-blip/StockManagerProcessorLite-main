const express = require('express');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DIST_DIR = path.join(__dirname, 'MyStocky', 'dist', 'my-stocky', 'browser');

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ─── Helpers ────────────────────────────────────────────────────────────────
const nowIso = () => new Date().toISOString();
const todayStr = () => new Date().toISOString().slice(0, 10);
const uid = (prefix) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function paginate(items, query = {}) {
  const page = Math.max(0, Number(query.page ?? 0) || 0);
  const pageSize = Math.max(1, Math.min(200, Number(query.pageSize ?? query.size ?? 20) || 20));
  const totalElements = items.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
  const content = items.slice(page * pageSize, page * pageSize + pageSize);
  return {
    content,
    page,
    number: page,
    pageSize,
    size: pageSize,
    totalElements,
    totalPages,
    hasNext: page + 1 < totalPages,
    hasPrevious: page > 0,
    first: page === 0,
    last: page + 1 >= totalPages,
    empty: content.length === 0,
  };
}

function filterByQuery(items, q, fields) {
  const term = String(q || '').trim().toLowerCase();
  if (!term) return items;
  return items.filter((item) =>
    fields.some((f) => String(item[f] ?? '').toLowerCase().includes(term)),
  );
}

// ─── In-memory preview state ────────────────────────────────────────────────
const state = {
  setup: {
    state: 'READY',
    setupRequired: false,
    adminExists: true,
    companySetupExists: true,
    completed: true,
    step: 'COMPLETED',
    country: 'TN',
    fiscalCountry: 'TN',
    currency: 'TND',
    defaultTaxRate: 19,
    companyName: 'SMP Demo Store',
    previewMode: true,
  },
  company: {
    companyName: 'SMP Demo Store',
    storeName: 'Magasin Principal',
    address: '12 Avenue Habib Bourguiba, Tunis',
    phone: '+216 71 000 100',
    email: 'contact@smp-demo.local',
    vatRate: 19,
    currency: 'TND',
    currencyDecimals: 3,
    country: 'TN',
    language: 'fr',
  },
  users: [
    {
      id: 'usr-admin',
      username: 'admin',
      fullName: 'Administrateur Demo',
      email: 'admin@smp-demo.local',
      role: 'ADMIN',
      preferredLanguage: 'fr',
      gender: 'MALE',
      active: true,
      enabled: true,
      createdAt: '2026-01-10T08:00:00Z',
    },
    {
      id: 'usr-agent',
      username: 'agent',
      fullName: 'Agent Caisse Demo',
      email: 'agent@smp-demo.local',
      role: 'AGENT',
      preferredLanguage: 'fr',
      gender: 'FEMALE',
      active: true,
      enabled: true,
      createdAt: '2026-01-12T08:00:00Z',
    },
  ],
  locations: [
    {
      id: 'loc-store',
      code: 'MAG-01',
      label: 'Magasin Principal',
      description: 'Point de vente principal',
      type: 'STORE',
      kind: 'ROOT',
      active: true,
      configured: true,
      displayOrder: 1,
      parentCode: null,
      productCount: 6,
      movementCount: 18,
      totalQuantity: 420,
      childrenCount: 2,
    },
    {
      id: 'loc-ray-a',
      code: 'RAY-A',
      label: 'Rayon Épicerie',
      description: 'Produits alimentaires',
      type: 'STORE',
      kind: 'DEPARTMENT',
      active: true,
      configured: true,
      displayOrder: 2,
      parentCode: 'MAG-01',
      productCount: 4,
      movementCount: 11,
      totalQuantity: 280,
      childrenCount: 0,
    },
    {
      id: 'loc-res',
      code: 'RES-01',
      label: 'Réserve Centrale',
      description: 'Stock arrière-boutique',
      type: 'RESERVE',
      kind: 'STORAGE_AREA',
      active: true,
      configured: true,
      displayOrder: 3,
      parentCode: 'MAG-01',
      productCount: 4,
      movementCount: 7,
      totalQuantity: 140,
      childrenCount: 0,
    },
  ],
  categories: [
    {
      id: 'cat-1',
      name: 'Boissons',
      nom: 'Boissons',
      description: 'Eaux, jus et boissons chaudes',
      icon: 'cafe-outline',
      color: '#1d4ed8',
      active: true,
      childCount: 0,
      productsCount: 2,
      totalProductsCount: 2,
      stockValue: 1840,
      commercialValue: 2680,
      createdAt: '2026-01-15T09:00:00Z',
    },
    {
      id: 'cat-2',
      name: 'Épicerie',
      nom: 'Épicerie',
      description: 'Produits de base et conserves',
      icon: 'basket-outline',
      color: '#059669',
      active: true,
      childCount: 0,
      productsCount: 2,
      totalProductsCount: 2,
      stockValue: 2450,
      commercialValue: 3420,
      createdAt: '2026-01-15T09:05:00Z',
    },
    {
      id: 'cat-3',
      name: 'Hygiène & Entretien',
      nom: 'Hygiène & Entretien',
      description: 'Produits ménagers et soin',
      icon: 'sparkles-outline',
      color: '#d97706',
      active: true,
      childCount: 0,
      productsCount: 2,
      totalProductsCount: 2,
      stockValue: 1520,
      commercialValue: 2190,
      createdAt: '2026-01-15T09:10:00Z',
    },
  ],
  products: [
    {
      id: 'prod-1',
      nom: 'Eau Minérale 1.5L',
      name: 'Eau Minérale 1.5L',
      sku: 'EAU-150',
      codeBarres: '619100000101',
      categorieId: 'cat-1',
      categorieNom: 'Boissons',
      uniteBase: 'PIECE',
      baseUnit: 'PIECE',
      quantiteStock: 120,
      stockTotal: 120,
      seuilAlerte: 24,
      prixAchat: 0.72,
      prixVente: 1.15,
      prixVenteTtc: 1.15,
      tauxTva: 19,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'RAY-A',
      dateCreation: '2026-01-20T10:00:00Z',
    },
    {
      id: 'prod-2',
      nom: 'Café Moulu 250g',
      name: 'Café Moulu 250g',
      sku: 'CAF-250',
      codeBarres: '619100000102',
      categorieId: 'cat-1',
      categorieNom: 'Boissons',
      uniteBase: 'PIECE',
      baseUnit: 'PIECE',
      quantiteStock: 48,
      stockTotal: 48,
      seuilAlerte: 12,
      prixAchat: 7.4,
      prixVente: 10.5,
      prixVenteTtc: 10.5,
      tauxTva: 19,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'RAY-A',
      dateCreation: '2026-01-20T10:05:00Z',
    },
    {
      id: 'prod-3',
      nom: 'Huile d’Olive 1L',
      name: 'Huile d’Olive 1L',
      sku: 'HUI-100',
      codeBarres: '619100000201',
      categorieId: 'cat-2',
      categorieNom: 'Épicerie',
      uniteBase: 'LITRE',
      baseUnit: 'LITRE',
      quantiteStock: 35,
      stockTotal: 35,
      seuilAlerte: 10,
      prixAchat: 18.0,
      prixVente: 24.5,
      prixVenteTtc: 24.5,
      tauxTva: 7,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'RES-01',
      dateCreation: '2026-01-21T10:00:00Z',
    },
    {
      id: 'prod-4',
      nom: 'Pâtes Penne 500g',
      name: 'Pâtes Penne 500g',
      sku: 'PAT-500',
      codeBarres: '619100000202',
      categorieId: 'cat-2',
      categorieNom: 'Épicerie',
      uniteBase: 'PAQUET',
      baseUnit: 'PAQUET',
      quantiteStock: 9,
      stockTotal: 9,
      seuilAlerte: 15,
      prixAchat: 1.45,
      prixVente: 2.1,
      prixVenteTtc: 2.1,
      tauxTva: 7,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'RAY-A',
      dateCreation: '2026-01-21T10:15:00Z',
    },
    {
      id: 'prod-5',
      nom: 'Lessive Liquide 2L',
      name: 'Lessive Liquide 2L',
      sku: 'LES-200',
      codeBarres: '619100000301',
      categorieId: 'cat-3',
      categorieNom: 'Hygiène & Entretien',
      uniteBase: 'PIECE',
      baseUnit: 'PIECE',
      quantiteStock: 26,
      stockTotal: 26,
      seuilAlerte: 8,
      prixAchat: 11.2,
      prixVente: 15.9,
      prixVenteTtc: 15.9,
      tauxTva: 19,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'RES-01',
      dateCreation: '2026-01-22T10:00:00Z',
    },
    {
      id: 'prod-6',
      nom: 'Savon Liquide 500ml',
      name: 'Savon Liquide 500ml',
      sku: 'SAV-500',
      codeBarres: '619100000302',
      categorieId: 'cat-3',
      categorieNom: 'Hygiène & Entretien',
      uniteBase: 'PIECE',
      baseUnit: 'PIECE',
      quantiteStock: 0,
      stockTotal: 0,
      seuilAlerte: 10,
      prixAchat: 3.1,
      prixVente: 4.8,
      prixVenteTtc: 4.8,
      tauxTva: 19,
      tvaApplicable: true,
      actif: true,
      active: true,
      localisation: 'MAG-01',
      dateCreation: '2026-01-22T10:20:00Z',
    },
  ],
  customers: [
    {
      id: 'cust-1',
      nom: 'Boutique El Amal',
      name: 'Boutique El Amal',
      email: 'elamal@client.local',
      telephone: '+216 98 111 222',
      adresse: 'Rue de la Liberté, Tunis',
      matriculeFiscal: '1234567/A/M/000',
      actif: true,
      totalSpent: 4820.5,
      invoiceCount: 12,
    },
    {
      id: 'cust-2',
      nom: 'Café Méditerranée',
      name: 'Café Méditerranée',
      email: 'medcafe@client.local',
      telephone: '+216 55 333 444',
      adresse: 'La Marsa, Tunis',
      matriculeFiscal: '7654321/B/M/000',
      actif: true,
      totalSpent: 3190.0,
      invoiceCount: 8,
    },
    {
      id: 'cust-3',
      nom: 'Client Passager',
      name: 'Client Passager',
      email: '',
      telephone: '',
      adresse: 'Comptoir',
      actif: true,
      totalSpent: 1520.2,
      invoiceCount: 24,
    },
  ],
  suppliers: [
    {
      id: 'sup-1',
      name: 'DistriNord Tunisie',
      nom: 'DistriNord Tunisie',
      code: 'FRN-001',
      email: 'commandes@distrinord.local',
      phone: '+216 71 555 001',
      address: 'Zone Industrielle Charguia II',
      active: true,
    },
    {
      id: 'sup-2',
      name: 'AgroPack Distribution',
      nom: 'AgroPack Distribution',
      code: 'FRN-002',
      email: 'ventes@agropack.local',
      phone: '+216 71 555 002',
      address: 'Ben Arous, Tunis',
      active: true,
    },
  ],
  invoices: [
    {
      id: 'inv-1',
      numeroFacture: 'FAC-2026-0001',
      type: 'VENTE',
      typeFacture: 'VENTE',
      dateFacture: todayStr(),
      dateEmission: todayStr(),
      clientOrSupplier: 'Boutique El Amal',
      acheteur: { nom: 'Boutique El Amal', telephone: '+216 98 111 222' },
      vendeur: { nom: 'SMP Demo Store' },
      montantHT: 344.54,
      tva: 65.46,
      montantTTC: 410.0,
      totalTtc: 410.0,
      remiseGlobale: 0,
      netAEncaisser: 410.0,
      montantPaye: 410.0,
      resteAPayer: 0,
      paymentStatus: 'PAID',
      statut: 'PAYEE',
      rawStatus: 'PAYEE',
      modePaiement: 'ESPECES',
      lignesCount: 2,
      stockImpacting: true,
      hasDocument: true,
      tvaApplicable: true,
      currencyCode: 'TND',
      lignes: [
        {
          lineId: 1,
          produitId: 'prod-1',
          nomProduit: 'Eau Minérale 1.5L',
          quantite: 40,
          unite: 'PIECE',
          localisation: 'RAY-A',
          prixUnitaire: 1.15,
          sousTotal: 46.0,
          totalTTC: 46.0,
          tvaApplicable: true,
          tauxTva: 19,
        },
        {
          lineId: 2,
          produitId: 'prod-3',
          nomProduit: 'Huile d’Olive 1L',
          quantite: 14,
          unite: 'LITRE',
          localisation: 'RES-01',
          prixUnitaire: 24.5,
          sousTotal: 343.0,
          totalTTC: 343.0,
          tvaApplicable: true,
          tauxTva: 7,
        },
      ],
      historiquePaiements: [
        {
          id: 'pay-1',
          modePaiement: 'ESPECES',
          montant: 410.0,
          statut: 'PAYE',
          datePaiement: nowIso(),
          cumulPaye: 410.0,
          resteApresPaiement: 0,
        },
      ],
      historiqueRetours: [],
      dateCreation: nowIso(),
    },
    {
      id: 'inv-2',
      numeroFacture: 'FAC-2026-0002',
      type: 'VENTE',
      typeFacture: 'VENTE',
      dateFacture: todayStr(),
      dateEmission: todayStr(),
      clientOrSupplier: 'Café Méditerranée',
      acheteur: { nom: 'Café Méditerranée', telephone: '+216 55 333 444' },
      vendeur: { nom: 'SMP Demo Store' },
      montantHT: 211.76,
      tva: 40.24,
      montantTTC: 252.0,
      totalTtc: 252.0,
      remiseGlobale: 0,
      netAEncaisser: 252.0,
      montantPaye: 100.0,
      resteAPayer: 152.0,
      paymentStatus: 'PARTIALLY_PAID',
      statut: 'EN_ATTENTE',
      rawStatus: 'EN_ATTENTE',
      modePaiement: 'CHEQUE',
      lignesCount: 1,
      stockImpacting: true,
      hasDocument: false,
      tvaApplicable: true,
      currencyCode: 'TND',
      lignes: [
        {
          lineId: 1,
          produitId: 'prod-2',
          nomProduit: 'Café Moulu 250g',
          quantite: 24,
          unite: 'PIECE',
          localisation: 'RAY-A',
          prixUnitaire: 10.5,
          sousTotal: 252.0,
          totalTTC: 252.0,
          tvaApplicable: true,
          tauxTva: 19,
        },
      ],
      historiquePaiements: [
        {
          id: 'pay-2',
          modePaiement: 'ESPECES',
          montant: 100.0,
          statut: 'PARTIEL',
          datePaiement: nowIso(),
          cumulPaye: 100.0,
          resteApresPaiement: 152.0,
        },
      ],
      historiqueRetours: [],
      dateCreation: nowIso(),
    },
    {
      id: 'inv-3',
      numeroFacture: 'ACH-2026-0001',
      type: 'ACHAT',
      typeFacture: 'ACHAT',
      dateFacture: todayStr(),
      dateEmission: todayStr(),
      clientOrSupplier: 'DistriNord Tunisie',
      fournisseur: 'DistriNord Tunisie',
      fournisseurId: 'sup-1',
      montantHT: 740.0,
      tva: 140.6,
      montantTTC: 880.6,
      totalTtc: 880.6,
      remiseGlobale: 0,
      netAEncaisser: 880.6,
      montantPaye: 880.6,
      resteAPayer: 0,
      paymentStatus: 'PAID',
      statut: 'VALIDEE',
      rawStatus: 'VALIDEE',
      modePaiement: 'VIREMENT',
      lignesCount: 2,
      stockImpacting: true,
      hasDocument: true,
      tvaApplicable: true,
      currencyCode: 'TND',
      lignes: [],
      historiquePaiements: [],
      historiqueRetours: [],
      dateCreation: nowIso(),
    },
  ],
  movements: [
    {
      id: 'mov-1',
      produitId: 'prod-1',
      sku: 'EAU-150',
      unite: 'PIECE',
      quantite: 40,
      type: 'SORTIE',
      localisationSource: 'RAY-A',
      origin: 'VENTE',
      referenceNumber: 'FAC-2026-0001',
      performedBy: 'Agent Caisse Demo',
      createdAt: nowIso(),
    },
    {
      id: 'mov-2',
      produitId: 'prod-2',
      sku: 'CAF-250',
      unite: 'PIECE',
      quantite: 24,
      type: 'SORTIE',
      localisationSource: 'RAY-A',
      origin: 'VENTE',
      referenceNumber: 'FAC-2026-0002',
      performedBy: 'Agent Caisse Demo',
      createdAt: nowIso(),
    },
    {
      id: 'mov-3',
      produitId: 'prod-3',
      sku: 'HUI-100',
      unite: 'LITRE',
      quantite: 50,
      type: 'ENTREE',
      localisationDestination: 'RES-01',
      origin: 'ACHAT',
      referenceNumber: 'ACH-2026-0001',
      performedBy: 'Administrateur Demo',
      createdAt: nowIso(),
    },
  ],
  sessions: [
    {
      id: 'sess-1',
      agentId: 'usr-agent',
      agentName: 'Agent Caisse Demo',
      sessionDate: todayStr(),
      status: 'OPEN',
      openingBalance: 200.0,
      expectedBalance: 710.0,
      totalSales: 510.0,
      invoicesCount: 2,
      openedAt: `${todayStr()}T08:00:00Z`,
    },
  ],
  audits: [
    {
      id: 'aud-1',
      action: 'LOGIN',
      entityType: 'USER',
      entityId: 'usr-admin',
      username: 'admin',
      details: 'Preview mode session initialized',
      timestamp: nowIso(),
    },
  ],
};

function buildLocationTree() {
  const byParent = new Map();
  for (const loc of state.locations) {
    const key = loc.parentCode || '__ROOT__';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(loc);
  }
  const makeNode = (loc) => ({
    id: loc.id,
    code: loc.code,
    label: loc.label,
    type: loc.type,
    kind: loc.kind,
    active: loc.active,
    displayOrder: loc.displayOrder,
    children: (byParent.get(loc.code) || []).map(makeNode),
  });
  return (byParent.get('__ROOT__') || []).map(makeNode);
}

function buildDashboardData() {
  const sales = state.invoices.filter((i) => i.typeFacture === 'VENTE');
  const purchases = state.invoices.filter((i) => i.typeFacture === 'ACHAT');
  const salesRev = sales.reduce((s, i) => s + Number(i.totalTtc || 0), 0);
  const purchTotal = purchases.reduce((s, i) => s + Number(i.totalTtc || 0), 0);
  const stockValue = state.products.reduce(
    (s, p) => s + Number(p.quantiteStock || 0) * Number(p.prixAchat || 0),
    0,
  );
  const collected = sales.reduce((s, i) => s + Number(i.montantPaye || 0), 0);
  const remaining = sales.reduce((s, i) => s + Number(i.resteAPayer || 0), 0);

  return {
    scope: 'GLOBAL',
    period: 'MONTH',
    periodFrom: todayStr(),
    periodTo: todayStr(),
    statistics: {
      totalProducts: state.products.length,
      totalStockValue: Number(stockValue.toFixed(2)),
      pendingInvoices: sales.filter((i) => i.paymentStatus !== 'PAID').length,
      monthlyRevenue: Number(salesRev.toFixed(2)),
      salesInvoicesCount: sales.length,
      monthlySalesRevenue: Number(salesRev.toFixed(2)),
      monthlyGrossProfit: Number((salesRev * 0.28).toFixed(2)),
      monthlyNetCashFlow: Number((collected - purchTotal * 0.5).toFixed(2)),
      purchaseInvoicesCount: purchases.length,
      monthlyPurchases: Number(purchTotal.toFixed(2)),
    },
    financial: {
      collectedAmount: Number(collected.toFixed(2)),
      remainingToCollect: Number(remaining.toFixed(2)),
      returnsCount: 0,
      returnsAmount: 0,
    },
    sessionsSummary: {
      total: state.sessions.length,
      open: state.sessions.filter((s) => s.status === 'OPEN').length,
      closed: state.sessions.filter((s) => s.status === 'CLOSED').length,
      totalRevenue: Number(collected.toFixed(2)),
    },
    recentActivities: state.movements.slice(0, 6).map((m) => ({
      id: m.id,
      type: m.type,
      description: `${m.type} · ${m.sku} (${m.quantite} ${m.unite})`,
      timestamp: m.createdAt,
      user: m.performedBy,
      status: 'COMPLETED',
      route: '/app/stock/audit',
    })),
    metrics: {
      productsChangePercent: 12,
      stockChangePercent: 4.5,
      invoicesChangePercent: 8.2,
      revenueChangePercent: 14.3,
      salesInvoicesChangePercent: 9.1,
      grossProfitChangePercent: 6.4,
      purchaseInvoicesChangePercent: -2.1,
    },
    kpiIndicatifs: {
      grossMarginRatePercent: 28.4,
      marginValuatedCount: state.products.length,
      marginTotalCount: state.products.length,
      marginDataPartial: false,
      paymentRatePercent: salesRev > 0 ? Math.round((collected / salesRev) * 100) : 100,
      averageTicketTtc: sales.length > 0 ? Number((salesRev / sales.length).toFixed(2)) : 0,
      estimatedRevenueNextMonth: Number((salesRev * 1.08).toFixed(2)),
      estimatedProfitNextMonth: Number((salesRev * 0.3).toFixed(2)),
      stockCoverageDays: 24,
    },
  };
}

// ─── API Routes ─────────────────────────────────────────────────────────────
const api = express.Router();

// Setup
api.get('/setup/status', (_req, res) => res.json(state.setup));
api.get('/setup/company', (_req, res) => res.json(state.company));
api.post('/setup/company', (req, res) => {
  Object.assign(state.company, req.body || {});
  state.setup.companyName = state.company.companyName;
  state.setup.companySetupExists = true;
  state.setup.country = state.company.country || state.setup.country;
  state.setup.currency = state.company.currency || state.setup.currency;
  state.setup.defaultTaxRate = state.company.vatRate ?? state.setup.defaultTaxRate;
  res.json(state.setup);
});
api.post('/setup/admin', (_req, res) => {
  state.setup.adminExists = true;
  res.json(state.setup);
});
api.post('/setup/location', (_req, res) => res.json(state.setup));
api.post('/setup/finalize', (_req, res) => {
  state.setup.completed = true;
  state.setup.setupRequired = false;
  state.setup.state = 'READY';
  res.json(state.setup);
});

// Company
api.get('/admin/company', (_req, res) => res.json(state.company));
api.put('/admin/company', (req, res) => {
  Object.assign(state.company, req.body || {});
  state.setup.companyName = state.company.companyName;
  res.json(state.company);
});

// Auth (preview credentials match built-in i18n keys: admin/admin & agent/agent)
api.post('/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const user = state.users.find(
    (u) => u.username === String(username || '').trim().toLowerCase(),
  );
  if (!user || password !== user.username) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  const token = `preview-jwt-${user.role.toLowerCase()}-${Date.now()}`;
  return res.json({
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      preferredLanguage: user.preferredLanguage || 'fr',
      gender: user.gender,
    },
  });
});

api.post('/auth/validate', (req, res) => {
  const token = String(req.body?.token || '');
  if (!token) return res.json({ valid: false });
  const isAgent = token.includes('agent');
  return res.json({ valid: true, username: isAgent ? 'agent' : 'admin', role: isAgent ? 'AGENT' : 'ADMIN' });
});

// Dashboard & charts
api.get('/dashboard', (_req, res) => res.json(buildDashboardData()));
api.get('/dashboard/statistics', (_req, res) => res.json(buildDashboardData().statistics));
api.get('/dashboard/activities', (_req, res) => res.json(buildDashboardData()));
api.get('/dashboard/aggregate', (_req, res) => {
  const dashboard = buildDashboardData();
  res.json({
    scope: 'GLOBAL',
    period: 'MONTH',
    dashboard,
    topSellingProducts: state.products.slice(0, 4).map((p, idx) => ({
      productId: p.id,
      productName: p.nom,
      label: p.nom,
      sku: p.sku,
      salesCount: 40 - idx * 8,
      totalRevenue: Number(((40 - idx * 8) * p.prixVente).toFixed(2)),
      maxSales: 40,
    })),
    stockAlerts: state.products
      .filter((p) => p.quantiteStock <= p.seuilAlerte)
      .map((p) => ({
        productId: p.id,
        productName: p.nom,
        sku: p.sku,
        currentStock: p.quantiteStock,
        alertThreshold: p.seuilAlerte,
        status: p.quantiteStock === 0 ? 'critical' : 'warning',
        locationCode: p.localisation,
      })),
    revenueChart: [
      { date: '2026-12-20', value: 180 },
      { date: '2026-12-21', value: 320 },
      { date: '2026-12-22', value: 290 },
      { date: '2026-12-23', value: 440 },
      { date: '2026-12-24', value: 510 },
      { date: '2026-12-25', value: 390 },
      { date: todayStr(), value: 662 },
    ],
    totalProducts: state.products.length,
    totalStockValue: dashboard.statistics.totalStockValue,
  });
});
api.get('/dashboard/product-profitability', (_req, res) =>
  res.json(
    state.products.map((p, i) => ({
      productId: p.id,
      productName: p.nom,
      productReference: p.sku,
      categoryName: p.categorieNom,
      totalMarginGenerated: Number(((p.prixVente - p.prixAchat) * 12).toFixed(2)),
      marginRatePercent: Number((((p.prixVente - p.prixAchat) / p.prixVente) * 100).toFixed(1)),
      salesCount: 12 + i * 2,
      totalRevenue: Number((p.prixVente * (12 + i * 2)).toFixed(2)),
      rank: i + 1,
    })),
  ),
);
api.get('/dashboard/dead-stock', (_req, res) => res.json([]));
api.get('/dashboard/abc-analysis', (_req, res) => res.json({ items: [], summary: {} }));
api.get('/dashboard/product-health', (req, res) => res.json(paginate([], req.query)));
api.get('/dashboard/recommendations', (_req, res) => res.json({ recommendations: [] }));
api.get('/dashboard/rotation-stock', (_req, res) => res.json([]));
api.get('/workspace/summary', (_req, res) => res.json(buildDashboardData()));

// System health
api.get('/system/health', (_req, res) => {
  const mem = process.memoryUsage();
  const heapUsedMb = Math.round(mem.heapUsed / 1024 / 1024);
  const heapMaxMb = Math.round(mem.heapTotal / 1024 / 1024) || 256;
  res.json({
    status: 'UP',
    uptimeSeconds: Math.round(process.uptime()),
    dbStatus: 'IN_MEMORY_PREVIEW',
    memory: {
      heapUsedMb,
      heapMaxMb,
      heapPercent: Math.round((heapUsedMb / heapMaxMb) * 100),
      nonHeapUsedMb: Math.round(mem.rss / 1024 / 1024),
    },
    disk: { freeGb: 10, totalGb: 20, usedPercent: 50 },
    activeThreads: 4,
    warnings: ['Running in Node.js preview mode with in-memory demo data.'],
    jvmVersion: `Node ${process.version}`,
    osInfo: `${process.platform} ${process.arch}`,
  });
});

// Stock locations
function registerLocationRoutes(prefix) {
  api.get(`${prefix}/tree`, (_req, res) => res.json(buildLocationTree()));
  api.get(`${prefix}/active`, (_req, res) => res.json(state.locations.filter((l) => l.active)));
  api.get(`${prefix}/default`, (_req, res) => {
    const def = state.locations[0];
    res.json({ code: def.code, label: def.label, type: def.type, displayOrder: def.displayOrder });
  });
  api.get(`${prefix}/policy`, (_req, res) =>
    res.json({
      creatableKinds: ['DEPARTMENT', 'STORAGE_AREA'],
      kindRules: [
        { parentKind: 'ROOT', parentTypes: ['STORE'], childKinds: ['DEPARTMENT', 'STORAGE_AREA'] },
        { parentKind: 'DEPARTMENT', parentTypes: [], childKinds: ['STORAGE_AREA'] },
      ],
    }),
  );
  api.get(`${prefix}`, (_req, res) => res.json(state.locations));
  api.post(`${prefix}`, (req, res) => {
    const loc = {
      id: uid('loc'),
      code: req.body?.code || `LOC-${state.locations.length + 1}`,
      label: req.body?.label || 'Nouvel emplacement',
      type: req.body?.type || 'STORE',
      kind: req.body?.kind || 'DEPARTMENT',
      parentCode: req.body?.parentCode || 'MAG-01',
      active: true,
      configured: true,
      displayOrder: state.locations.length + 1,
      productCount: 0,
      movementCount: 0,
      totalQuantity: 0,
      childrenCount: 0,
    };
    state.locations.push(loc);
    res.status(201).json(loc);
  });
  api.get(`${prefix}/:code/products`, (req, res) => {
    const list = state.products
      .filter((p) => p.localisation === req.params.code)
      .map((p) => ({
        locationCode: p.localisation,
        locationLabel: state.locations.find((l) => l.code === p.localisation)?.label || p.localisation,
        productId: p.id,
        sku: p.sku,
        codeBarres: p.codeBarres,
        productName: p.nom,
        categorieId: p.categorieId,
        unite: p.uniteBase,
        quantity: p.quantiteStock,
        baseUnit: p.uniteBase,
        quantityInBaseUnit: p.quantiteStock,
      }));
    res.json(paginate(list, req.query));
  });
  api.get(`${prefix}/:code/movements`, (req, res) => {
    const list = state.movements.filter(
      (m) => m.localisationSource === req.params.code || m.localisationDestination === req.params.code,
    );
    res.json(paginate(list, req.query));
  });
  api.put(`${prefix}/:code`, (req, res) => {
    const loc = state.locations.find((l) => l.code === req.params.code);
    if (!loc) return res.status(404).json({ message: 'Location not found' });
    Object.assign(loc, req.body || {});
    res.json(loc);
  });
  api.delete(`${prefix}/:code`, (req, res) => {
    const loc = state.locations.find((l) => l.code === req.params.code);
    if (loc) loc.active = false;
    res.status(204).end();
  });
}
registerLocationRoutes('/admin/stock/locations');
registerLocationRoutes('/agent/stock/locations');

// Stock balances & movements
api.get('/stock/balances/summary', (_req, res) => {
  const totalQuantity = state.products.reduce((s, p) => s + Number(p.quantiteStock || 0), 0);
  res.json({
    totalProducts: state.products.length,
    totalQuantity,
    lowStockCount: state.products.filter((p) => p.quantiteStock > 0 && p.quantiteStock <= p.seuilAlerte).length,
    outOfStockCount: state.products.filter((p) => p.quantiteStock === 0).length,
  });
});
api.get('/stock/balances/per-location', (_req, res) =>
  res.json(
    state.products.map((p) => ({
      productId: p.id,
      productName: p.nom,
      sku: p.sku,
      locationCode: p.localisation,
      quantity: p.quantiteStock,
      baseUnit: p.uniteBase,
    })),
  ),
);
api.get('/stock/balances/location/:code', (req, res) =>
  res.json(
    state.products
      .filter((p) => p.localisation === req.params.code)
      .map((p) => ({
        productId: p.id,
        productName: p.nom,
        sku: p.sku,
        locationCode: p.localisation,
        quantity: p.quantiteStock,
        baseUnit: p.uniteBase,
      })),
  ),
);
api.get('/stock/balances/product/:id', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.json([]);
  res.json([{ productId: p.id, locationCode: p.localisation, quantity: p.quantiteStock, baseUnit: p.uniteBase }]);
});
api.get('/stock/audit/movements', (req, res) => res.json(paginate(state.movements, req.query)));
api.post('/stock/entry', (req, res) => {
  const p = state.products.find((x) => x.id === req.body?.produitId);
  const qty = Number(req.body?.quantite || 0);
  if (p) p.quantiteStock = (p.quantiteStock || 0) + qty;
  const mov = { id: uid('mov'), ...req.body, type: 'ENTREE', createdAt: nowIso(), performedBy: 'Administrateur Demo' };
  state.movements.unshift(mov);
  res.status(201).json(mov);
});
api.post('/stock/exit', (req, res) => {
  const p = state.products.find((x) => x.id === req.body?.produitId);
  const qty = Number(req.body?.quantite || 0);
  if (p) p.quantiteStock = Math.max(0, (p.quantiteStock || 0) - qty);
  const mov = { id: uid('mov'), ...req.body, type: 'SORTIE', createdAt: nowIso(), performedBy: 'Administrateur Demo' };
  state.movements.unshift(mov);
  res.status(201).json(mov);
});
api.post('/stock/adjustment', (req, res) => {
  const p = state.products.find((x) => x.id === req.body?.produitId);
  if (p && typeof req.body?.quantite === 'number') p.quantiteStock = req.body.quantite;
  const mov = { id: uid('mov'), ...req.body, type: 'ADJUSTMENT', createdAt: nowIso(), performedBy: 'Administrateur Demo' };
  state.movements.unshift(mov);
  res.status(201).json(mov);
});

// Categories
api.get('/categories/all', (_req, res) => res.json(state.categories));
api.get('/categories', (req, res) => {
  const filtered = filterByQuery(state.categories, req.query.q || req.query.search, ['name', 'nom', 'description']);
  res.json(paginate(filtered, req.query));
});
api.post('/categories', (req, res) => {
  const cat = {
    id: uid('cat'),
    name: req.body?.nom || req.body?.name || 'Nouvelle catégorie',
    nom: req.body?.nom || req.body?.name || 'Nouvelle catégorie',
    description: req.body?.description || '',
    icon: req.body?.icon || 'pricetag-outline',
    color: req.body?.couleur || '#1d4ed8',
    active: req.body?.actif !== false,
    productsCount: 0,
    totalProductsCount: 0,
    stockValue: 0,
    commercialValue: 0,
    createdAt: nowIso(),
  };
  state.categories.push(cat);
  res.status(201).json(cat);
});
api.put('/categories/:id', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ message: 'Category not found' });
  Object.assign(cat, req.body || {}, { name: req.body?.nom || req.body?.name || cat.name });
  res.json(cat);
});
api.delete('/categories/:id', (req, res) => {
  state.categories = state.categories.filter((c) => c.id !== req.params.id);
  res.status(204).end();
});

// Products
api.get('/produits/tax-definitions', (_req, res) =>
  res.json([
    { code: 'TVA_19', name: 'TVA 19%', rate: 19, defaultTax: true, treatment: 'TAXABLE' },
    { code: 'TVA_7', name: 'TVA 7%', rate: 7, defaultTax: false, treatment: 'TAXABLE' },
    { code: 'EXONERE', name: 'Exonéré', rate: 0, defaultTax: false, treatment: 'EXEMPT' },
  ]),
);
api.get('/produits/check-sku', (req, res) => {
  const sku = String(req.query.sku || '');
  const exists = state.products.some((p) => p.sku.toLowerCase() === sku.toLowerCase());
  res.json({ sku, available: !exists, archived: false });
});
api.get('/produits/search', (req, res) => {
  const list = filterByQuery(state.products, req.query.q || req.query.search, ['nom', 'name', 'sku', 'codeBarres']);
  res.json(paginate(list, req.query));
});
api.get('/produits/stock-movements/recent', (req, res) => res.json(paginate(state.movements, req.query)));
api.get('/produits', (req, res) => {
  const list = filterByQuery(state.products, req.query.q || req.query.search || req.query.nom, ['nom', 'name', 'sku', 'codeBarres']);
  res.json(paginate(list, req.query));
});
api.get('/produits/:id', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Product not found' });
  res.json(p);
});
api.get('/produits/:id/stock-availability', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Product not found' });
  res.json({
    produitId: p.id,
    baseUnit: p.uniteBase,
    quantityInBase: p.quantiteStock,
    localisation: p.localisation,
    views: [{ unit: p.uniteBase, label: p.uniteBase, quantity: p.quantiteStock, factorToBase: 1 }],
    displaySummary: `${p.quantiteStock} ${p.uniteBase}`,
  });
});
api.get('/produits/:id/unit-hierarchy', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  const baseUnit = p?.uniteBase || 'PIECE';
  res.json({
    baseUnit,
    rules: [],
    availableUnits: [baseUnit],
    salePrices: { [baseUnit]: p?.prixVente || 0 },
    purchasePrices: { [baseUnit]: p?.prixAchat || 0 },
    currencyCode: state.company.currency,
  });
});
api.get('/produits/:id/stock-movements', (req, res) => {
  const list = state.movements.filter((m) => m.produitId === req.params.id);
  res.json(paginate(list, req.query));
});
api.post('/produits', (req, res) => {
  const p = {
    id: uid('prod'),
    nom: req.body?.nom || req.body?.name || 'Nouveau produit',
    name: req.body?.nom || req.body?.name || 'Nouveau produit',
    sku: req.body?.sku || `SKU-${state.products.length + 1}`,
    codeBarres: req.body?.codeBarres || '',
    categorieId: req.body?.categorieId || 'cat-1',
    uniteBase: req.body?.uniteBase || 'PIECE',
    baseUnit: req.body?.uniteBase || 'PIECE',
    quantiteStock: Number(req.body?.quantiteStock ?? 0),
    stockTotal: Number(req.body?.quantiteStock ?? 0),
    seuilAlerte: Number(req.body?.seuilAlerte ?? 5),
    prixAchat: Number(req.body?.prixAchat ?? 0),
    prixVente: Number(req.body?.prixVente ?? 0),
    prixVenteTtc: Number(req.body?.prixVente ?? 0),
    tauxTva: Number(req.body?.tauxTva ?? 19),
    tvaApplicable: true,
    actif: true,
    active: true,
    localisation: req.body?.localisation || 'MAG-01',
    dateCreation: nowIso(),
  };
  state.products.unshift(p);
  res.status(201).json(p);
});
api.put('/produits/:id', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Product not found' });
  Object.assign(p, req.body || {});
  res.json(p);
});
api.delete('/produits/:id', (req, res) => {
  state.products = state.products.filter((x) => x.id !== req.params.id);
  res.status(204).end();
});

// Customers & Suppliers
api.get('/customers/search-paged', (req, res) => {
  const list = filterByQuery(state.customers, req.query.q || req.query.search || req.query.query, ['nom', 'name', 'email', 'telephone']);
  res.json(paginate(list, req.query));
});
api.get('/customers/search', (req, res) =>
  res.json(filterByQuery(state.customers, req.query.q || req.query.search, ['nom', 'name', 'email', 'telephone'])),
);
api.get('/customers', (req, res) => res.json(paginate(state.customers, req.query)));
api.get('/customers/:id', (req, res) => {
  const c = state.customers.find((x) => x.id === req.params.id);
  if (!c) return res.status(404).json({ message: 'Customer not found' });
  res.json(c);
});
api.post('/customers', (req, res) => {
  const c = { id: uid('cust'), actif: true, ...req.body, name: req.body?.nom || req.body?.name };
  state.customers.unshift(c);
  res.status(201).json(c);
});
api.get('/admin/procurement/suppliers', (req, res) => res.json(paginate(state.suppliers, req.query)));
api.get('/admin/procurement/suppliers/:id', (req, res) => {
  const s = state.suppliers.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ message: 'Supplier not found' });
  res.json(s);
});
api.post('/admin/procurement/suppliers', (req, res) => {
  const s = { id: uid('sup'), active: true, ...req.body, nom: req.body?.name || req.body?.nom };
  state.suppliers.unshift(s);
  res.status(201).json(s);
});

// Invoices
api.get('/factures', (req, res) => {
  let list = [...state.invoices];
  if (req.query.type) list = list.filter((i) => i.typeFacture === req.query.type);
  if (req.query.statut) list = list.filter((i) => i.statut === req.query.statut || i.rawStatus === req.query.statut);
  if (req.query.supplierId) list = list.filter((i) => i.fournisseurId === req.query.supplierId);
  if (req.query.q || req.query.search) {
    list = filterByQuery(list, req.query.q || req.query.search, ['numeroFacture', 'clientOrSupplier', 'fournisseur']);
  }
  const paged = paginate(list, req.query);
  res.json({
    ...paged,
    summary: {
      totalCount: list.length,
      totalTtc: list.reduce((s, i) => s + Number(i.totalTtc || 0), 0),
      totalNet: list.reduce((s, i) => s + Number(i.netAEncaisser || 0), 0),
      totalPaid: list.reduce((s, i) => s + Number(i.montantPaye || 0), 0),
      remainingAmount: list.reduce((s, i) => s + Number(i.resteAPayer || 0), 0),
      pendingPayments: list.filter((i) => i.paymentStatus !== 'PAID').length,
      stockInvoices: list.filter((i) => i.stockImpacting).length,
      activeReturns: 0,
      returnedAmount: 0,
      sessionCount: list.length,
      outOfSessionCount: 0,
      legacyUnassignedCount: 0,
    },
  });
});
api.get('/factures/:id', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Invoice not found' });
  res.json(inv);
});
api.post('/factures', (req, res) => {
  const type = req.body?.typeFacture || 'VENTE';
  const total = Number(req.body?.montantTTC ?? 0);
  const supplier = req.body?.fournisseurId
    ? state.suppliers.find((s) => s.id === req.body.fournisseurId)
    : null;
  const supplierName = req.body?.fournisseur || supplier?.name || supplier?.nom || 'Fournisseur';
  const inv = {
    id: uid('inv'),
    numeroFacture: req.body?.numeroFacture || `${type === 'ACHAT' ? 'ACH' : 'FAC'}-2026-${String(state.invoices.length + 1).padStart(4, '0')}`,
    type,
    typeFacture: type,
    dateFacture: req.body?.dateEmission || todayStr(),
    dateEmission: req.body?.dateEmission || todayStr(),
    fournisseurId: req.body?.fournisseurId || null,
    fournisseur: type === 'ACHAT' ? supplierName : null,
    clientOrSupplier: type === 'ACHAT' ? supplierName : (req.body?.acheteur?.nom || 'Client Passager'),
    montantHT: Number(req.body?.montantHT ?? total / 1.19),
    tva: Number(req.body?.tva ?? total - total / 1.19),
    montantTTC: total,
    totalTtc: total,
    netAEncaisser: total,
    montantPaye: 0,
    resteAPayer: total,
    paymentStatus: 'UNPAID',
    statut: 'EN_ATTENTE',
    rawStatus: 'EN_ATTENTE',
    stockImpacting: type === 'ACHAT' ? false : true,
    hasDocument: false,
    lignes: req.body?.lignes || [],
    historiquePaiements: [],
    historiqueRetours: [],
    dateCreation: nowIso(),
  };
  state.invoices.unshift(inv);
  res.status(201).json(inv);
});
api.patch('/factures/:id/paiement', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Invoice not found' });
  const amt = Number(req.body?.montant || 0);
  inv.montantPaye = Number((Number(inv.montantPaye || 0) + amt).toFixed(2));
  inv.resteAPayer = Math.max(0, Number((Number(inv.netAEncaisser || 0) - inv.montantPaye).toFixed(2)));
  inv.paymentStatus = inv.resteAPayer === 0 ? 'PAID' : 'PARTIALLY_PAID';
  inv.statut = inv.resteAPayer === 0 ? 'VALIDEE' : 'EN_ATTENTE';
  inv.historiquePaiements = inv.historiquePaiements || [];
  inv.historiquePaiements.push({
    id: uid('pay'),
    modePaiement: req.body?.modePaiement || 'ESPECES',
    montant: amt,
    statut: inv.paymentStatus,
    datePaiement: nowIso(),
    cumulPaye: inv.montantPaye,
    resteApresPaiement: inv.resteAPayer,
  });
  res.json(inv);
});
api.patch('/factures/:id/validation', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Invoice not found' });
  inv.statut = 'VALIDEE';
  inv.rawStatus = 'VALIDEE';
  res.json(inv);
});
api.delete('/factures/:id', (req, res) => {
  state.invoices = state.invoices.filter((i) => i.id !== req.params.id);
  res.status(204).end();
});

// Sessions
api.get('/agent/daily-sessions/current', (_req, res) => res.json(state.sessions[0] || null));
api.get('/agent/daily-sessions/overview', (_req, res) =>
  res.json({ currentSession: state.sessions[0] || null, recentSessions: state.sessions }),
);
api.get('/agent/daily-sessions/history', (req, res) => res.json(paginate(state.sessions, req.query)));
api.get('/admin/daily-sessions', (req, res) => res.json(paginate(state.sessions, req.query)));
api.get('/admin/daily-sessions/presence-summary', (_req, res) =>
  res.json({ total: state.sessions.length, open: 1, closed: 0, present: 1 }),
);
api.post('/agent/daily-sessions/open', (req, res) => {
  const sess = {
    id: uid('sess'),
    agentId: 'usr-agent',
    agentName: 'Agent Caisse Demo',
    sessionDate: todayStr(),
    status: 'OPEN',
    openingBalance: Number(req.body?.openingBalance || 0),
    expectedBalance: Number(req.body?.openingBalance || 0),
    totalSales: 0,
    invoicesCount: 0,
    openedAt: nowIso(),
  };
  state.sessions.unshift(sess);
  res.status(201).json(sess);
});
api.post('/agent/daily-sessions/close', (_req, res) => {
  if (state.sessions[0]) {
    state.sessions[0].status = 'CLOSED';
    state.sessions[0].closedAt = nowIso();
  }
  res.json(state.sessions[0] || {});
});

// Users
api.get('/admin/users', (req, res) => res.json(paginate(state.users, req.query)));
api.get('/admin/users/:id', (req, res) => {
  const user = state.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: 'User not found' });
  res.json(user);
});
api.post('/admin/users', (req, res) => {
  const u = { id: uid('usr'), active: true, enabled: true, createdAt: nowIso(), ...req.body };
  state.users.push(u);
  res.status(201).json(u);
});

// Audit, notifications, activity
api.get('/audits', (req, res) => res.json(paginate(state.audits, req.query)));
api.get('/notifications', (_req, res) => res.json([]));
api.get('/activity/today', (_req, res) =>
  res.json({ date: todayStr(), movements: state.movements, invoices: state.invoices }),
);
api.get('/admin/intents/recent', (_req, res) => res.json([]));
api.get('/admin/intents/inbox', (_req, res) => res.json([]));
api.get('/admin/stock/consistency', (_req, res) => res.json({ status: 'HEALTHY', issues: [], checkedAt: nowIso() }));
api.get('/enterprise/config', (_req, res) => res.json({ company: state.company, modules: {} }));
api.get('/enterprise/config/profiles', (_req, res) => res.json([]));
api.get('/crm/dashboard', (_req, res) => res.json({ totalCustomers: state.customers.length, activeCustomers: state.customers.length, segments: [] }));
api.get('/admin/services/definitions/active', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/services/definitions', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/services/executions', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/promotions', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/returns', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/transfers', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/inventory/sessions', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/procurement/purchase-orders', (req, res) => res.json(paginate([], req.query)));
api.get('/admin/backups', (_req, res) => res.json([]));
api.get('/data-exchange/history', (req, res) => res.json(paginate([], req.query)));
api.get('/catalog/brands', (_req, res) => res.json([]));
api.get('/catalog/attributes', (_req, res) => res.json([]));

// Catch-all fallback for any remaining preview API calls
api.use((req, res) => {
  if (req.method === 'GET') {
    if (req.query.page !== undefined || req.query.pageSize !== undefined) {
      return res.json(paginate([], req.query));
    }
    return res.json({});
  }
  return res.json({ ok: true, previewMode: true });
});

app.use('/api', api);

// ─── Static Angular SPA serving ─────────────────────────────────────────────
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.get('*', (_req, res) => {
    res.status(503).send('Angular build output not found. Run "npm run build" first.');
  });
}

app.listen(PORT, HOST, () => {
  console.log(`Stock Manager Processor Lite preview server listening on http://${HOST}:${PORT}`);
});
