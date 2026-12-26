import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PREVIEW_MODE = process.env.PREVIEW_MODE !== 'false';
const DIST_DIR = path.join(__dirname, 'dist', 'my-stocky', 'browser');
const STARTED_AT = Date.now();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const nowIso = () => new Date().toISOString();
const daysAgoIso = (days) => new Date(Date.now() - days * 86400000).toISOString();
const makeId = (prefix) => `${prefix}-${crypto.randomBytes(4).toString('hex')}`;

function paginate(items, page = 0, size = 20) {
  const p = Math.max(0, Number(page) || 0);
  const s = Math.max(1, Math.min(200, Number(size) || 20));
  const totalElements = items.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / s));
  const start = p * s;
  const content = items.slice(start, start + s);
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
    first: p === 0,
    last: p + 1 >= totalPages,
    empty: content.length === 0,
  };
}

function makeToken(user) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      sub: user.username,
      userId: user.id,
      role: user.role,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 86400 * 7,
    }),
  ).toString('base64url');
  const sig = crypto.createHash('sha256').update(`${header}.${payload}.preview`).digest('base64url');
  return `${header}.${payload}.${sig}`;
}

function decodeToken(authHeader = '') {
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

function requireAuth(req, res) {
  const decoded = decodeToken(req.headers.authorization || '');
  if (!decoded) {
    res.status(401).json({ message: 'Authentification requise' });
    return null;
  }
  return decoded;
}

function roundMoney(n, decimals = 3) {
  return Number(Number(n || 0).toFixed(decimals));
}

// ---------------------------------------------------------------------------
// In-memory Preview State
// ---------------------------------------------------------------------------
const state = {
  setup: {
    completed: true,
    step: 'COMPLETED',
    company: {
      companyName: 'SMP Demo Enterprise',
      storeName: 'Magasin Principal',
      address: '12 Avenue Habib Bourguiba, Tunis',
      phone: '+216 71 000 000',
      email: 'contact@smp-demo.local',
      country: 'TN',
      fiscalCountry: 'TN',
      currency: 'TND',
      currencyDecimals: 3,
      vatRate: 19,
      language: 'fr',
      configurationSource: 'PREVIEW',
    },
  },
  users: [
    {
      id: 'user-admin',
      username: 'admin',
      password: 'admin',
      fullName: 'Administrateur Demo',
      nom: 'Administrateur Demo',
      email: 'admin@smp-demo.local',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      actif: true,
      active: true,
      preferredLanguage: 'fr',
      gender: 'MALE',
      createdAt: daysAgoIso(90),
    },
    {
      id: 'user-agent',
      username: 'agent',
      password: 'agent',
      fullName: 'Agent Caisse Demo',
      nom: 'Agent Caisse Demo',
      email: 'agent@smp-demo.local',
      role: 'AGENT',
      accountStatus: 'ACTIVE',
      actif: true,
      active: true,
      preferredLanguage: 'fr',
      gender: 'FEMALE',
      createdAt: daysAgoIso(60),
    },
  ],
  locations: [
    {
      id: 'loc-mag-01',
      code: 'MAG-01',
      label: 'Magasin Principal',
      type: 'MAGASIN',
      kind: 'SALES',
      parentCode: null,
      active: true,
      isDefault: true,
      description: 'Point de vente principal',
    },
    {
      id: 'loc-ent-01',
      code: 'ENT-01',
      label: 'Entrepôt Central',
      type: 'ENTREPOT',
      kind: 'STORAGE',
      parentCode: null,
      active: true,
      isDefault: false,
      description: 'Stockage principal et réceptions',
    },
    {
      id: 'loc-ray-01',
      code: 'RAY-A1',
      label: 'Rayon Outillage A1',
      type: 'RAYON',
      kind: 'STORAGE',
      parentCode: 'MAG-01',
      active: true,
      isDefault: false,
      description: 'Rayon outillage manuel et électroportatif',
    },
    {
      id: 'loc-ray-02',
      code: 'RAY-B2',
      label: 'Rayon Électricité B2',
      type: 'RAYON',
      kind: 'STORAGE',
      parentCode: 'MAG-01',
      active: true,
      isDefault: false,
      description: 'Câblage, disjoncteurs et éclairage',
    },
  ],
  categories: [
    {
      id: 'cat-outillage',
      nom: 'Outillage',
      description: 'Outils à main et électroportatifs',
      icon: 'construct',
      couleur: '#1d4ed8',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      dateCreation: daysAgoIso(85),
      dateModification: daysAgoIso(5),
    },
    {
      id: 'cat-elec',
      nom: 'Électricité',
      description: 'Câbles, prises, disjoncteurs et LED',
      icon: 'flash',
      couleur: '#d97706',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      dateCreation: daysAgoIso(85),
      dateModification: daysAgoIso(4),
    },
    {
      id: 'cat-plomberie',
      nom: 'Plomberie',
      description: 'Raccords, vannes et tuyauterie PVC/cuivre',
      icon: 'water',
      couleur: '#0284c7',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      dateCreation: daysAgoIso(80),
      dateModification: daysAgoIso(3),
    },
    {
      id: 'cat-quincaillerie',
      nom: 'Quincaillerie',
      description: 'Visserie, fixations et serrures',
      icon: 'hardware-chip',
      couleur: '#059669',
      parentId: null,
      actif: true,
      nombreEnfants: 0,
      dateCreation: daysAgoIso(75),
      dateModification: daysAgoIso(2),
    },
  ],
  brands: [
    { id: 'brand-bosch', code: 'BOSCH', name: 'Bosch', country: 'DE', sector: 'QUINCAILLERIE', active: true, productCount: 2 },
    { id: 'brand-schneider', code: 'SCHNEIDER', name: 'Schneider Electric', country: 'FR', sector: 'INDUSTRIAL', active: true, productCount: 2 },
    { id: 'brand-makita', code: 'MAKITA', name: 'Makita', country: 'JP', sector: 'CONSTRUCTION', active: true, productCount: 1 },
    { id: 'brand-legrand', code: 'LEGRAND', name: 'Legrand', country: 'FR', sector: 'QUINCAILLERIE', active: true, productCount: 1 },
  ],
  attributes: [
    { id: 'attr-power', code: 'POWER_W', label: 'Puissance', type: 'NUMBER', unit: 'W', sector: 'QUINCAILLERIE', options: [] },
    { id: 'attr-voltage', code: 'VOLTAGE', label: 'Tension', type: 'SELECT', unit: 'V', sector: 'INDUSTRIAL', options: ['12V', '18V', '220V', '380V'] },
    { id: 'attr-ip', code: 'IP_RATING', label: 'Indice IP', type: 'SELECT', unit: '', sector: 'INDUSTRIAL', options: ['IP20', 'IP44', 'IP65'] },
  ],
  products: [
    {
      id: 'prod-1',
      sku: 'OUT-001',
      nom: 'Perceuse à percussion 750W',
      description: 'Perceuse filaire mandrin 13mm idéale pour béton, bois et métal.',
      categorieId: 'cat-outillage',
      categorie: 'Outillage',
      codeBarres: '6191000000011',
      brandId: 'brand-bosch',
      brandName: 'Bosch',
      sectors: ['QUINCAILLERIE', 'CONSTRUCTION'],
      stockTotal: 24,
      alertThreshold: 8,
      prixAchat: 145.0,
      prixVente: 215.0,
      tauxTva: 19,
      unit: 'PIECE',
      localisations: { 'MAG-01': 10, 'ENT-01': 14 },
      statut: 'EN_STOCK',
      actif: true,
      references: [{ id: 'ref-1', type: 'OEM', code: 'GSB-13-RE', brandOrSource: 'Bosch', isPrimary: true, notes: '' }],
      compatibilities: [],
      attributs: { POWER_W: 750, VOLTAGE: '220V' },
    },
    {
      id: 'prod-2',
      sku: 'OUT-002',
      nom: 'Meuleuse d’angle 125mm 900W',
      description: 'Meuleuse compacte pour découpe et ébarbage acier.',
      categorieId: 'cat-outillage',
      categorie: 'Outillage',
      codeBarres: '6191000000028',
      brandId: 'brand-makita',
      brandName: 'Makita',
      sectors: ['CONSTRUCTION', 'INDUSTRIAL'],
      stockTotal: 6,
      alertThreshold: 10,
      prixAchat: 118.0,
      prixVente: 175.0,
      tauxTva: 19,
      unit: 'PIECE',
      localisations: { 'MAG-01': 4, 'ENT-01': 2 },
      statut: 'STOCK_FAIBLE',
      actif: true,
      references: [{ id: 'ref-2', type: 'OEM', code: 'GA5030R', brandOrSource: 'Makita', isPrimary: true, notes: '' }],
      compatibilities: [],
      attributs: { POWER_W: 900, VOLTAGE: '220V' },
    },
    {
      id: 'prod-3',
      sku: 'ELC-001',
      nom: 'Disjoncteur 16A Courbe C',
      description: 'Disjoncteur modulaire bipolaire pour tableau électrique.',
      categorieId: 'cat-elec',
      categorie: 'Électricité',
      codeBarres: '6191000000035',
      brandId: 'brand-schneider',
      brandName: 'Schneider Electric',
      sectors: ['INDUSTRIAL', 'CONSTRUCTION'],
      stockTotal: 85,
      alertThreshold: 20,
      prixAchat: 14.5,
      prixVente: 23.0,
      tauxTva: 19,
      unit: 'PIECE',
      localisations: { 'MAG-01': 35, 'ENT-01': 50 },
      statut: 'EN_STOCK',
      actif: true,
      references: [{ id: 'ref-3', type: 'OEM', code: 'A9F74216', brandOrSource: 'Schneider', isPrimary: true, notes: '' }],
      compatibilities: [],
      attributs: { VOLTAGE: '220V', IP_RATING: 'IP20' },
    },
    {
      id: 'prod-4',
      sku: 'ELC-002',
      nom: 'Prise murale double 2P+T',
      description: 'Prise encastrable blanche avec terre.',
      categorieId: 'cat-elec',
      categorie: 'Électricité',
      codeBarres: '6191000000042',
      brandId: 'brand-legrand',
      brandName: 'Legrand',
      sectors: ['QUINCAILLERIE', 'CONSTRUCTION'],
      stockTotal: 0,
      alertThreshold: 15,
      prixAchat: 11.2,
      prixVente: 18.5,
      tauxTva: 19,
      unit: 'PIECE',
      localisations: { 'MAG-01': 0, 'ENT-01': 0 },
      statut: 'RUPTURE',
      actif: true,
      references: [],
      compatibilities: [],
      attributs: { IP_RATING: 'IP44' },
    },
    {
      id: 'prod-5',
      sku: 'PLB-001',
      nom: 'Vanne d’arrêt laiton 3/4"',
      description: 'Vanne papillon quart de tour filetage femelle/femelle.',
      categorieId: 'cat-plomberie',
      categorie: 'Plomberie',
      codeBarres: '6191000000059',
      brandId: 'brand-bosch',
      brandName: 'Bosch',
      sectors: ['QUINCAILLERIE'],
      stockTotal: 42,
      alertThreshold: 12,
      prixAchat: 16.0,
      prixVente: 27.5,
      tauxTva: 19,
      unit: 'PIECE',
      localisations: { 'MAG-01': 18, 'ENT-01': 24 },
      statut: 'EN_STOCK',
      actif: true,
      references: [],
      compatibilities: [],
      attributs: {},
    },
    {
      id: 'prod-6',
      sku: 'QNC-001',
      nom: 'Boîte vis à bois 4x40mm (200 pcs)',
      description: 'Vis acier zingué tête fraisée empreinte PZ2.',
      categorieId: 'cat-quincaillerie',
      categorie: 'Quincaillerie',
      codeBarres: '6191000000066',
      brandId: 'brand-schneider',
      brandName: 'Schneider Electric',
      sectors: ['QUINCAILLERIE', 'CONSTRUCTION'],
      stockTotal: 115,
      alertThreshold: 25,
      prixAchat: 8.4,
      prixVente: 14.9,
      tauxTva: 19,
      unit: 'CARTON',
      localisations: { 'MAG-01': 45, 'ENT-01': 70 },
      statut: 'EN_STOCK',
      actif: true,
      references: [],
      compatibilities: [],
      attributs: {},
    },
  ],
  customers: [
    {
      id: 'cust-1',
      code: 'CLI-001',
      name: 'SARL Bâtiment Nord',
      nom: 'SARL Bâtiment Nord',
      email: 'achats@batiment-nord.tn',
      phone: '+216 71 234 567',
      address: 'Zone Industrielle Charguia 2, Tunis',
      taxId: '1234567/A/M/000',
      segment: 'PRO',
      loyaltyPoints: 420,
      balanceDue: 640.5,
      totalSpent: 12840.0,
      active: true,
    },
    {
      id: 'cust-2',
      code: 'CLI-002',
      name: 'Atelier Électro Plus',
      nom: 'Atelier Électro Plus',
      email: 'contact@electroplus.tn',
      phone: '+216 73 456 789',
      address: 'Avenue de la Liberté, Sousse',
      taxId: '7654321/B/M/000',
      segment: 'VIP',
      loyaltyPoints: 890,
      balanceDue: 0,
      totalSpent: 19450.0,
      active: true,
    },
    {
      id: 'cust-3',
      code: 'CLI-003',
      name: 'Client Comptoir',
      nom: 'Client Comptoir',
      email: '',
      phone: '',
      address: 'Vente directe magasin',
      taxId: '',
      segment: 'RETAIL',
      loyaltyPoints: 0,
      balanceDue: 0,
      totalSpent: 2150.0,
      active: true,
    },
  ],
  suppliers: [
    {
      id: 'sup-1',
      code: 'FRN-001',
      name: 'Distribution Outillage Maghrébine',
      nom: 'Distribution Outillage Maghrébine',
      contactName: 'Karim Mansouri',
      email: 'commandes@dom-tools.tn',
      contactEmail: 'commandes@dom-tools.tn',
      phone: '+216 71 800 100',
      address: 'Zone Industrielle Ben Arous',
      city: 'Ben Arous',
      matriculeFiscal: '1234567A',
      leadTimeDays: 3,
      active: true,
      contacts: [
        { name: 'Karim Mansouri', role: 'Responsable commercial', phone: '+216 71 800 100', email: 'commandes@dom-tools.tn', primary: true },
      ],
    },
    {
      id: 'sup-2',
      code: 'FRN-002',
      name: 'Tunisie Matériel Électrique',
      nom: 'Tunisie Matériel Électrique',
      contactName: 'Sonia Ben Ali',
      email: 'ventes@tme.tn',
      contactEmail: 'ventes@tme.tn',
      phone: '+216 74 220 330',
      address: 'Route de Gabès Km 3',
      city: 'Sfax',
      matriculeFiscal: '7654321B',
      leadTimeDays: 5,
      active: true,
      contacts: [
        { name: 'Sonia Ben Ali', role: 'Chargée de compte', phone: '+216 74 220 330', email: 'ventes@tme.tn', primary: true },
      ],
    },
  ],
  serviceDefinitions: [
    { id: 'svc-1', serviceType: 'DELIVERY', name: 'Livraison standard', label: 'Livraison standard', defaultPrice: 15.0, taxRate: 19, active: true },
    { id: 'svc-2', serviceType: 'INSTALLATION', name: 'Installation sur site', label: 'Installation sur site', defaultPrice: 45.0, taxRate: 19, active: true },
  ],
  invoices: [
    {
      id: 'inv-1',
      numero: 'FAC-2026-0001',
      nature: 'VENTE',
      type: 'VENTE',
      statut: 'PAYEE',
      paymentStatus: 'PAID',
      modePaiement: 'ESPECES',
      dateFacture: daysAgoIso(2),
      clientId: 'cust-2',
      clientNom: 'Atelier Électro Plus',
      customerName: 'Atelier Électro Plus',
      totalHt: 920.0,
      totalTva: 174.8,
      totalTtc: 1094.8,
      montantPaye: 1094.8,
      resteAPayer: 0,
      remiseGlobale: 0,
      lignes: [
        { id: 'l-1', produitId: 'prod-1', nom: 'Perceuse à percussion 750W', quantite: 2, unite: 'PIECE', prixUnitaire: 215.0, tauxTva: 19, totalTtc: 430.0 },
        { id: 'l-2', produitId: 'prod-3', nom: 'Disjoncteur 16A Courbe C', quantite: 20, unite: 'PIECE', prixUnitaire: 23.0, tauxTva: 19, totalTtc: 460.0 },
      ],
      retours: [],
      createdBy: 'admin',
    },
    {
      id: 'inv-2',
      numero: 'FAC-2026-0002',
      nature: 'VENTE',
      type: 'VENTE',
      statut: 'VALIDEE',
      paymentStatus: 'PARTIAL',
      modePaiement: 'VIREMENT',
      dateFacture: daysAgoIso(1),
      clientId: 'cust-1',
      clientNom: 'SARL Bâtiment Nord',
      customerName: 'SARL Bâtiment Nord',
      totalHt: 1120.0,
      totalTva: 212.8,
      totalTtc: 1332.8,
      montantPaye: 692.3,
      resteAPayer: 640.5,
      remiseGlobale: 0,
      lignes: [
        { id: 'l-3', produitId: 'prod-2', nom: 'Meuleuse d’angle 125mm 900W', quantite: 4, unite: 'PIECE', prixUnitaire: 175.0, tauxTva: 19, totalTtc: 700.0 },
        { id: 'l-4', produitId: 'prod-5', nom: 'Vanne d’arrêt laiton 3/4"', quantite: 10, unite: 'PIECE', prixUnitaire: 27.5, tauxTva: 19, totalTtc: 275.0 },
      ],
      retours: [],
      createdBy: 'agent',
    },
    {
      id: 'inv-3',
      numero: 'ACH-2026-0001',
      nature: 'ACHAT',
      type: 'ACHAT',
      statut: 'PAYEE',
      paymentStatus: 'PAID',
      modePaiement: 'CHEQUE',
      dateFacture: daysAgoIso(5),
      supplierId: 'sup-1',
      fournisseurNom: 'Distribution Outillage Maghrébine',
      customerName: 'Distribution Outillage Maghrébine',
      totalHt: 1850.0,
      totalTva: 351.5,
      totalTtc: 2201.5,
      montantPaye: 2201.5,
      resteAPayer: 0,
      remiseGlobale: 0,
      lignes: [],
      retours: [],
      createdBy: 'admin',
    },
  ],
  movements: [
    {
      id: 'mov-1',
      productId: 'prod-1',
      productName: 'Perceuse à percussion 750W',
      productSku: 'OUT-001',
      type: 'SORTIE',
      quantity: 2,
      unit: 'PIECE',
      locationCode: 'MAG-01',
      reason: 'Facture FAC-2026-0001',
      reference: 'FAC-2026-0001',
      createdBy: 'admin',
      createdAt: daysAgoIso(2),
    },
    {
      id: 'mov-2',
      productId: 'prod-3',
      productName: 'Disjoncteur 16A Courbe C',
      productSku: 'ELC-001',
      type: 'ENTREE',
      quantity: 50,
      unit: 'PIECE',
      locationCode: 'ENT-01',
      reason: 'Réception ACH-2026-0001',
      reference: 'ACH-2026-0001',
      createdBy: 'admin',
      createdAt: daysAgoIso(5),
    },
    {
      id: 'mov-3',
      productId: 'prod-2',
      productName: 'Meuleuse d’angle 125mm 900W',
      productSku: 'OUT-002',
      type: 'SORTIE',
      quantity: 4,
      unit: 'PIECE',
      locationCode: 'MAG-01',
      reason: 'Facture FAC-2026-0002',
      reference: 'FAC-2026-0002',
      createdBy: 'agent',
      createdAt: daysAgoIso(1),
    },
  ],
  sessions: (() => {
    const dayStr = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
    const isoAt = (daysAgo, h, m) => {
      const d = new Date(Date.now() - daysAgo * 86400000);
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    };
    return [
      {
        id: 'SES-2026-0041',
        agentId: 'user-agent',
        agentName: 'Agent Caisse Demo',
        siteId: 'MAG-01',
        sessionDate: dayStr(0),
        status: 'OPEN',
        presenceStatus: 'PRESENT',
        autoClosed: false,
        legacySnapshot: false,
        openedAt: isoAt(0, 8, 15),
        closedAt: null,
        salesInvoiceCount: 4,
        paymentCount: 4,
        returnCount: 0,
        stockTransferCount: 1,
        totalSalesAmount: 1485.6,
        totalRevenue: 1120.4,
        remainingToCollect: 365.2,
        durationMinutes: Math.max(15, Math.floor((Date.now() - new Date(isoAt(0, 8, 15)).getTime()) / 60000)),
        openingCash: 250.0,
        cashStatus: 'UNVERIFIED',
        notes: 'Vacation matin — caisse principale',
        _invoices: [
          { id: 'inv-2', numeroFacture: 'FAC-2026-0002', type: 'VENTE', statut: 'VALIDEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 640.5, montantPaye: 275.3, resteAPayer: 365.2, dateCreation: isoAt(0, 9, 10) },
          { id: 'inv-102', numeroFacture: 'FAC-2026-0042', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 412.0, montantPaye: 412.0, resteAPayer: 0, dateCreation: isoAt(0, 10, 5) },
          { id: 'inv-103', numeroFacture: 'FAC-2026-0043', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 218.1, montantPaye: 218.1, resteAPayer: 0, dateCreation: isoAt(0, 10, 48) },
          { id: 'inv-104', numeroFacture: 'FAC-2026-0044', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 215.0, montantPaye: 215.0, resteAPayer: 0, dateCreation: isoAt(0, 11, 22) },
        ],
        _payments: [
          { invoiceId: 'inv-2', numeroFacture: 'FAC-2026-0002', modePaiement: 'VIREMENT', montant: 275.3, datePaiement: isoAt(0, 9, 12) },
          { invoiceId: 'inv-102', numeroFacture: 'FAC-2026-0042', modePaiement: 'ESPECES', montant: 412.0, datePaiement: isoAt(0, 10, 6) },
          { invoiceId: 'inv-103', numeroFacture: 'FAC-2026-0043', modePaiement: 'CARTE', montant: 218.1, datePaiement: isoAt(0, 10, 49) },
          { invoiceId: 'inv-104', numeroFacture: 'FAC-2026-0044', modePaiement: 'ESPECES', montant: 215.0, datePaiement: isoAt(0, 11, 24) },
        ],
        _returns: [],
        _events: [
          { id: 'ev-1', eventType: 'SESSION_OPENED', entityType: 'SESSION', label: 'Ouverture de session', details: 'Caisse principale MAG-01 — fond 250,000 DT', amount: 250.0, timestamp: isoAt(0, 8, 15) },
          { id: 'ev-2', eventType: 'INVOICE_CREATED', entityType: 'FACTURE', label: 'Facture FAC-2026-0002', details: 'SARL Bâtiment Nord — paiement partiel', amount: 640.5, timestamp: isoAt(0, 9, 10) },
          { id: 'ev-3', eventType: 'PAYMENT_RECORDED', entityType: 'PAIEMENT', label: 'Règlement reçu (VIREMENT)', details: 'FAC-2026-0002', amount: 275.3, timestamp: isoAt(0, 9, 12) },
          { id: 'ev-4', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Vente encaissée FAC-2026-0042', details: 'Espèces — Atelier Électro Plus', amount: 412.0, timestamp: isoAt(0, 10, 5) },
          { id: 'ev-5', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Vente encaissée FAC-2026-0043', details: 'Carte bancaire — Client Comptoir', amount: 218.1, timestamp: isoAt(0, 10, 48) },
          { id: 'ev-6', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Vente encaissée FAC-2026-0044', details: 'Espèces — Client Comptoir', amount: 215.0, timestamp: isoAt(0, 11, 22) },
        ],
      },
      {
        id: 'SES-2026-0040',
        agentId: 'user-admin',
        agentName: 'Administrateur Demo',
        siteId: 'MAG-01',
        sessionDate: dayStr(0),
        status: 'CLOSED',
        presenceStatus: 'PRESENT',
        autoClosed: false,
        legacySnapshot: false,
        openedAt: isoAt(0, 7, 30),
        closedAt: isoAt(0, 8, 10),
        salesInvoiceCount: 2,
        paymentCount: 2,
        returnCount: 0,
        stockTransferCount: 0,
        totalSalesAmount: 540.0,
        totalRevenue: 540.0,
        remainingToCollect: 0,
        durationMinutes: 40,
        openingCash: 150.0,
        declaredCash: 690.0,
        cashDifference: 0,
        cashStatus: 'BALANCED',
        closeNote: 'Relève matinale sans écart',
        _invoices: [
          { id: 'inv-201', numeroFacture: 'FAC-2026-0040', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Administrateur Demo', montantTTC: 320.0, montantPaye: 320.0, resteAPayer: 0, dateCreation: isoAt(0, 7, 45) },
          { id: 'inv-202', numeroFacture: 'FAC-2026-0041', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Administrateur Demo', montantTTC: 220.0, montantPaye: 220.0, resteAPayer: 0, dateCreation: isoAt(0, 8, 2) },
        ],
        _payments: [
          { invoiceId: 'inv-201', numeroFacture: 'FAC-2026-0040', modePaiement: 'ESPECES', montant: 320.0, datePaiement: isoAt(0, 7, 46) },
          { invoiceId: 'inv-202', numeroFacture: 'FAC-2026-0041', modePaiement: 'ESPECES', montant: 220.0, datePaiement: isoAt(0, 8, 3) },
        ],
        _returns: [],
        _events: [
          { id: 'ev-201', eventType: 'SESSION_OPENED', entityType: 'SESSION', label: 'Ouverture de session', details: 'Relève matinale — fond 150,000 DT', amount: 150.0, timestamp: isoAt(0, 7, 30) },
          { id: 'ev-202', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Vente encaissée FAC-2026-0040', details: 'Espèces', amount: 320.0, timestamp: isoAt(0, 7, 45) },
          { id: 'ev-203', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Vente encaissée FAC-2026-0041', details: 'Espèces', amount: 220.0, timestamp: isoAt(0, 8, 2) },
          { id: 'ev-204', eventType: 'SESSION_CLOSED', entityType: 'SESSION', label: 'Clôture de session', details: 'Relève matinale sans écart', amount: 690.0, timestamp: isoAt(0, 8, 10) },
        ],
      },
      {
        id: 'SES-2026-0039',
        agentId: 'user-agent',
        agentName: 'Agent Caisse Demo',
        siteId: 'MAG-01',
        sessionDate: dayStr(1),
        status: 'CLOSED',
        presenceStatus: 'PRESENT',
        autoClosed: true,
        legacySnapshot: false,
        openedAt: isoAt(1, 9, 0),
        closedAt: isoAt(1, 17, 30),
        salesInvoiceCount: 6,
        paymentCount: 5,
        returnCount: 1,
        stockTransferCount: 2,
        totalSalesAmount: 2145.0,
        totalRevenue: 1960.5,
        remainingToCollect: 184.5,
        durationMinutes: 510,
        openingCash: 200.0,
        declaredCash: 1080.0,
        cashDifference: -15.5,
        cashStatus: 'SHORTAGE',
        closeNote: 'Clôture automatique 17:30',
        _invoices: [
          { id: 'inv-301', numeroFacture: 'FAC-2026-0035', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 875.0, montantPaye: 875.0, resteAPayer: 0, dateCreation: isoAt(1, 10, 15) },
          { id: 'inv-302', numeroFacture: 'FAC-2026-0036', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 640.5, montantPaye: 640.5, resteAPayer: 0, dateCreation: isoAt(1, 12, 40) },
          { id: 'inv-303', numeroFacture: 'FAC-2026-0037', type: 'VENTE', statut: 'VALIDEE', origin: 'POS', agentName: 'Agent Caisse Demo', montantTTC: 629.5, montantPaye: 445.0, resteAPayer: 184.5, dateCreation: isoAt(1, 15, 20) },
        ],
        _payments: [
          { invoiceId: 'inv-301', numeroFacture: 'FAC-2026-0035', modePaiement: 'ESPECES', montant: 875.0, datePaiement: isoAt(1, 10, 16) },
          { invoiceId: 'inv-302', numeroFacture: 'FAC-2026-0036', modePaiement: 'CHEQUE', montant: 640.5, datePaiement: isoAt(1, 12, 42) },
          { invoiceId: 'inv-303', numeroFacture: 'FAC-2026-0037', modePaiement: 'CARTE', montant: 445.0, datePaiement: isoAt(1, 15, 21) },
        ],
        _returns: [
          { invoiceId: 'inv-301', numeroFacture: 'FAC-2026-0035', produitId: 'prod-5', nomProduit: 'Vanne d’arrêt laiton 3/4"', unite: 'PIECE', quantite: 1, montantAvoir: 27.5, actif: true, dateRetour: isoAt(1, 16, 5) },
        ],
        _events: [
          { id: 'ev-301', eventType: 'SESSION_OPENED', entityType: 'SESSION', label: 'Ouverture de session', details: 'Caisse principale — fond 200,000 DT', amount: 200.0, timestamp: isoAt(1, 9, 0) },
          { id: 'ev-302', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Facture FAC-2026-0035', details: 'Espèces', amount: 875.0, timestamp: isoAt(1, 10, 15) },
          { id: 'ev-303', eventType: 'RETURN_CREATED', entityType: 'RETOUR', label: 'Retour produit', details: 'Vanne d’arrêt laiton 3/4" (FAC-2026-0035)', amount: 27.5, timestamp: isoAt(1, 16, 5) },
          { id: 'ev-304', eventType: 'SESSION_AUTO_CLOSED', entityType: 'SESSION', label: 'Clôture automatique', details: 'Fin de journée planifiée 17:30', timestamp: isoAt(1, 17, 30) },
        ],
      },
      {
        id: 'SES-2026-0038',
        agentId: 'user-admin',
        agentName: 'Administrateur Demo',
        siteId: 'MAG-01',
        sessionDate: dayStr(2),
        status: 'CLOSED',
        presenceStatus: 'PRESENT',
        autoClosed: false,
        legacySnapshot: false,
        openedAt: isoAt(2, 8, 30),
        closedAt: isoAt(2, 16, 45),
        salesInvoiceCount: 3,
        paymentCount: 3,
        returnCount: 0,
        stockTransferCount: 1,
        totalSalesAmount: 1094.8,
        totalRevenue: 1094.8,
        remainingToCollect: 0,
        durationMinutes: 495,
        openingCash: 200.0,
        declaredCash: 1294.8,
        cashDifference: 0,
        cashStatus: 'BALANCED',
        closeNote: 'Clôture vérifiée',
        _invoices: [
          { id: 'inv-1', numeroFacture: 'FAC-2026-0001', type: 'VENTE', statut: 'PAYEE', origin: 'POS', agentName: 'Administrateur Demo', montantTTC: 1094.8, montantPaye: 1094.8, resteAPayer: 0, dateCreation: isoAt(2, 11, 12) },
        ],
        _payments: [
          { invoiceId: 'inv-1', numeroFacture: 'FAC-2026-0001', modePaiement: 'ESPECES', montant: 1094.8, datePaiement: isoAt(2, 11, 15) },
        ],
        _returns: [],
        _events: [
          { id: 'ev-401', eventType: 'SESSION_OPENED', entityType: 'SESSION', label: 'Ouverture de session', details: 'Fond initial 200,000 DT', amount: 200.0, timestamp: isoAt(2, 8, 30) },
          { id: 'ev-402', eventType: 'INVOICE_PAID', entityType: 'FACTURE', label: 'Facture FAC-2026-0001', details: 'Atelier Électro Plus', amount: 1094.8, timestamp: isoAt(2, 11, 12) },
          { id: 'ev-403', eventType: 'SESSION_CLOSED', entityType: 'SESSION', label: 'Clôture de session', details: 'Clôture vérifiée — écart 0,000 DT', amount: 1294.8, timestamp: isoAt(2, 16, 45) },
        ],
      },
      {
        id: 'SES-LEGACY-001',
        agentId: 'user-agent',
        agentName: 'Agent Caisse Demo',
        siteId: 'MAG-01',
        sessionDate: dayStr(5),
        status: 'CLOSED',
        presenceStatus: 'PRESENT',
        autoClosed: false,
        legacySnapshot: true,
        openedAt: isoAt(5, 8, 0),
        closedAt: isoAt(5, 17, 0),
        salesInvoiceCount: 1,
        paymentCount: 0,
        returnCount: 0,
        stockTransferCount: 0,
        totalSalesAmount: 310.0,
        totalRevenue: 310.0,
        remainingToCollect: 0,
        durationMinutes: 540,
        cashStatus: 'UNVERIFIED',
        _invoices: [
          { id: 'inv-leg-1', numeroFacture: 'FAC-LEGACY-009', type: 'VENTE', statut: 'PAYEE', origin: 'LEGACY', agentName: undefined, montantTTC: 310.0, montantPaye: 310.0, resteAPayer: 0, dateCreation: isoAt(5, 14, 0) },
        ],
        _payments: [],
        _returns: [],
        _events: [],
      },
    ];
  })(),
  audits: [
    {
      id: 'aud-1',
      action: 'LOGIN',
      entityType: 'USER',
      entityId: 'user-admin',
      reference: 'admin',
      user: 'Administrateur Demo',
      source: 'AUTH',
      timestamp: daysAgoIso(0),
      changes: [],
    },
    {
      id: 'aud-2',
      action: 'INVOICE_VALIDATED',
      entityType: 'FACTURE',
      entityId: 'inv-2',
      reference: 'FAC-2026-0002',
      user: 'Agent Caisse Demo',
      source: 'SALES',
      timestamp: daysAgoIso(1),
      changes: [{ field: 'statut', before: 'BROUILLON', after: 'VALIDEE' }],
    },
  ],
  notifications: [
    {
      id: 'notif-1',
      type: 'STOCK_ALERT',
      title: 'Rupture de stock',
      message: 'Prise murale double 2P+T (ELC-002) est en rupture.',
      read: false,
      createdAt: daysAgoIso(0),
      route: '/app/stock',
    },
    {
      id: 'notif-2',
      type: 'STOCK_ALERT',
      title: 'Stock faible',
      message: 'Meuleuse d’angle 125mm 900W (OUT-002) : 6 unités restantes.',
      read: false,
      createdAt: daysAgoIso(1),
      route: '/app/stock',
    },
  ],
  backups: [
    {
      id: 'bkp-1',
      label: 'Snapshot initial (aperçu)',
      createdAt: daysAgoIso(1),
      type: 'FULL_SNAPSHOT',
      sizeBytes: 48200,
      counts: { products: 6, categories: 4, customers: 3, suppliers: 2, invoices: 3 },
    },
  ],
  exchangeHistory: [],
  enterpriseConfig: {
    profiles: [
      {
        key: 'QUINCAILLERIE',
        label: 'Quincaillerie & Outillage',
        description: 'Vente comptoir, unités multiples et suivi fournisseurs.',
        active: true,
        recommendedModules: ['UNIVERSAL_CATALOG', 'UNIT_COMPOSITION', 'BRANDS_AND_REFERENCES', 'WAREHOUSES'],
      },
      {
        key: 'AUTOMOTIVE',
        label: 'Automobile & Pièces',
        description: 'Références croisées OEM et compatibilités véhicules.',
        active: false,
        recommendedModules: ['UNIVERSAL_CATALOG', 'BRANDS_AND_REFERENCES', 'VEHICLE_COMPATIBILITY'],
      },
      {
        key: 'INDUSTRIAL',
        label: 'Industriel & B2B',
        description: 'Attributs techniques, tarifs professionnels et traçabilité.',
        active: false,
        recommendedModules: ['TECHNICAL_ATTRIBUTES', 'PROFESSIONAL_PRICING', 'INDUSTRIAL_TRACEABILITY'],
      },
      {
        key: 'CONSTRUCTION',
        label: 'BTP & Matériaux',
        description: 'Devis, chantiers et gestion multi-entrepôts.',
        active: false,
        recommendedModules: ['QUOTATIONS', 'WAREHOUSES', 'PROJECT_MANAGEMENT'],
      },
    ],
    modules: [
      { key: 'UNIVERSAL_CATALOG', layer: 'CORE', label: 'Catalogue universel', description: 'Gestion unifiée des produits.', dependsOn: [], enabled: true, coreLocked: true, preservedRecordCount: 6, blockingActiveDependents: [] },
      { key: 'UNIT_COMPOSITION', layer: 'BUSINESS', label: 'Conditionnement & unités', description: 'Conversions pièce/carton/palette.', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 6, blockingActiveDependents: [] },
      { key: 'BRANDS_AND_REFERENCES', layer: 'BUSINESS', label: 'Marques & références', description: 'Codes OEM et références croisées.', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 4, blockingActiveDependents: [] },
      { key: 'TECHNICAL_ATTRIBUTES', layer: 'BUSINESS', label: 'Attributs techniques', description: 'Fiche technique paramétrable.', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 3, blockingActiveDependents: [] },
      { key: 'WAREHOUSES', layer: 'CORE', label: 'Multi-emplacements', description: 'Magasins, entrepôts et rayons.', dependsOn: [], enabled: true, coreLocked: true, preservedRecordCount: 4, blockingActiveDependents: [] },
      { key: 'QUOTATIONS', layer: 'BUSINESS', label: 'Devis & proforma', description: 'Conversion devis en facture.', dependsOn: ['UNIVERSAL_CATALOG'], enabled: true, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
      { key: 'PROFESSIONAL_PRICING', layer: 'EXTENSION', label: 'Tarification PRO', description: 'Grilles de prix clients B2B.', dependsOn: ['UNIVERSAL_CATALOG'], enabled: false, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
      { key: 'VEHICLE_COMPATIBILITY', layer: 'EXTENSION', label: 'Compatibilités véhicules', description: 'Matrice marque/modèle/moteur.', dependsOn: ['BRANDS_AND_REFERENCES'], enabled: false, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
      { key: 'INDUSTRIAL_TRACEABILITY', layer: 'EXTENSION', label: 'Traçabilité industrielle', description: 'Lots et numéros de série.', dependsOn: ['WAREHOUSES'], enabled: false, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
      { key: 'PROJECT_MANAGEMENT', layer: 'EXTENSION', label: 'Suivi chantiers', description: 'Affectation stock par projet.', dependsOn: ['WAREHOUSES'], enabled: false, coreLocked: false, preservedRecordCount: 0, blockingActiveDependents: [] },
    ],
    permissionsMatrix: [
      { key: 'stock:read', label: 'Consulter le stock', roles: ['ADMIN', 'AGENT'] },
      { key: 'stock:write', label: 'Modifier le stock', roles: ['ADMIN'] },
      { key: 'invoices:create', label: 'Créer des factures', roles: ['ADMIN', 'AGENT'] },
      { key: 'admin:manage', label: 'Administration système', roles: ['ADMIN'] },
    ],
    effectivePermissions: ['stock:read', 'stock:write', 'invoices:create', 'admin:manage'],
    layers: [
      { key: 'CORE', label: 'Noyau', description: 'Modules indispensables au fonctionnement.' },
      { key: 'BUSINESS', label: 'Métier', description: 'Extensions commerciales activables.' },
      { key: 'EXTENSION', label: 'Secteur', description: 'Capacités spécialisées par secteur.' },
    ],
  },
};

function formatProduct(p) {
  const currency = state.setup.company.currency || 'TND';
  const stockValue = roundMoney(p.stockTotal * p.prixAchat, 3);
  const commercialValue = roundMoney(p.stockTotal * p.prixVente, 3);
  return {
    id: p.id,
    sku: p.sku,
    nom: p.nom,
    description: p.description,
    categorie: p.categorie,
    categorieId: p.categorieId,
    prixVente: p.prixVente,
    stockTotal: p.stockTotal,
    valeurStock: stockValue,
    valeurCommerciale: commercialValue,
    statut: p.stockTotal <= 0 ? 'RUPTURE' : p.stockTotal <= p.alertThreshold ? 'STOCK_FAIBLE' : 'EN_STOCK',
    actif: p.actif !== false,
    codeBarres: p.codeBarres || '',
    images: p.images || [],
    attributs: p.attributs || {},
    brandId: p.brandId || null,
    brandName: p.brandName || null,
    references: p.references || [],
    compatibilities: p.compatibilities || [],
    sectors: p.sectors || [],
    conditioningSummary: [`1 ${p.unit}`],
    unitHierarchy: {
      baseUnit: p.unit,
      baseUnitLabel: p.unit,
      rules: [],
      availableUnits: [p.unit],
      salePrices: { [p.unit]: p.prixVente },
      purchasePrices: { [p.unit]: p.prixAchat },
      currencyCode: currency,
      salesAllowedUnits: [p.unit],
      defaultSaleUnit: p.unit,
    },
    stock: {
      [p.unit]: {
        unite: p.unit,
        quantiteActuelle: p.stockTotal,
        statut: p.stockTotal <= 0 ? 'RUPTURE' : p.stockTotal <= p.alertThreshold ? 'STOCK_FAIBLE' : 'EN_STOCK',
        localisation: 'MAG-01',
        quantitesParLocalisation: p.localisations || {},
      },
    },
    pricing: {
      prixAchat: p.prixAchat,
      prixAchatHt: roundMoney(p.prixAchat / (1 + (p.tauxTva || 19) / 100), 3),
      prixVente: p.prixVente,
      prixVenteTaxe: roundMoney(p.prixVente * (1 + (p.tauxTva || 19) / 100), 3),
      margePercentage: p.prixAchat > 0 ? roundMoney(((p.prixVente - p.prixAchat) / p.prixAchat) * 100, 1) : 0,
      tvaInclusePrixAchat: false,
      tvaApplicable: true,
      tauxTva: p.tauxTva || 19,
      taxCode: `TVA_${p.tauxTva || 19}`,
      taxName: `TVA ${p.tauxTva || 19}%`,
      devise: currency,
      dateLastUpdate: nowIso(),
    },
    enterprise: {
      brandId: p.brandId || null,
      brandName: p.brandName || null,
      brandCode: p.brandId ? (state.brands.find((b) => b.id === p.brandId)?.code ?? null) : null,
      sectors: p.sectors || [],
      references: p.references || [],
      referenceCount: (p.references || []).length,
      primaryReference: (p.references || []).find((r) => r.isPrimary)?.code ?? null,
      technicalAttributes: Object.entries(p.attributs || {}).map(([code, value]) => {
        const def = state.attributes.find((a) => a.code === code) || { label: code, type: 'TEXT', unit: '', sector: '' };
        return { code, label: def.label, type: def.type, unit: def.unit, sector: def.sector, value };
      }),
      attributeMap: p.attributs || {},
      attributeCount: Object.keys(p.attributs || {}).length,
      compatibilities: p.compatibilities || [],
      compatibilityCount: (p.compatibilities || []).length,
    },
  };
}

function buildDashboardData(role = 'ADMIN') {
  const salesInvoices = state.invoices.filter((i) => i.nature === 'VENTE');
  const purchaseInvoices = state.invoices.filter((i) => i.nature === 'ACHAT');
  const monthlySalesRevenue = roundMoney(salesInvoices.reduce((s, i) => s + Number(i.totalTtc || 0), 0), 3);
  const monthlyPurchases = roundMoney(purchaseInvoices.reduce((s, i) => s + Number(i.totalTtc || 0), 0), 3);
  const totalStockValue = roundMoney(state.products.reduce((s, p) => s + p.stockTotal * p.prixAchat, 0), 3);
  const collected = roundMoney(salesInvoices.reduce((s, i) => s + Number(i.montantPaye || 0), 0), 3);
  const remaining = roundMoney(salesInvoices.reduce((s, i) => s + Number(i.resteAPayer || 0), 0), 3);
  const pendingInvoices = state.invoices.filter((i) => i.paymentStatus !== 'PAID').length;
  const openSessions = state.sessions.filter((s) => s.status === 'OPEN').length;

  const dashboard = {
    scope: role === 'AGENT' ? 'PERSONAL' : 'GLOBAL',
    period: 'MONTH',
    periodFrom: daysAgoIso(30),
    periodTo: nowIso(),
    statistics: {
      totalProducts: state.products.length,
      totalStockValue,
      pendingInvoices,
      monthlyRevenue: monthlySalesRevenue,
      salesInvoicesCount: salesInvoices.length,
      monthlySalesRevenue,
      monthlyGrossProfit: roundMoney(monthlySalesRevenue * 0.31, 3),
      monthlyNetCashFlow: roundMoney(collected - monthlyPurchases, 3),
      purchaseInvoicesCount: purchaseInvoices.length,
      monthlyPurchases,
    },
    financial: {
      collectedAmount: collected,
      remainingToCollect: remaining,
      returnsCount: 0,
      returnsAmount: 0,
    },
    sessionsSummary: {
      total: state.sessions.length,
      open: openSessions,
      closed: state.sessions.length - openSessions,
      scheduled: state.sessions.length,
      present: openSessions,
      totalRevenue: monthlySalesRevenue,
    },
    metrics: {
      productsChangePercent: 8.3,
      stockChangePercent: 4.1,
      invoicesChangePercent: 12.5,
      revenueChangePercent: 14.2,
      salesInvoicesChangePercent: 10.0,
      grossProfitChangePercent: 11.4,
      purchaseInvoicesChangePercent: -2.0,
    },
    kpiIndicatifs: {
      grossMarginRatePercent: 31.2,
      marginValuatedCount: state.products.length,
      marginTotalCount: state.products.length,
      marginDataPartial: false,
      paymentRatePercent: monthlySalesRevenue > 0 ? roundMoney((collected / monthlySalesRevenue) * 100, 1) : 100,
      averageTicketTtc: salesInvoices.length > 0 ? roundMoney(monthlySalesRevenue / salesInvoices.length, 3) : 0,
      estimatedRevenueNextMonth: roundMoney(monthlySalesRevenue * 1.12, 3),
      estimatedProfitNextMonth: roundMoney(monthlySalesRevenue * 0.34, 3),
      stockCoverageDays: 42,
    },
    recentActivities: state.movements.slice(0, 6).map((m) => ({
      id: m.id,
      type: m.type,
      description: `${m.productName} — ${m.reason}`,
      timestamp: m.createdAt,
      user: m.createdBy,
      status: 'COMPLETED',
      route: '/app/stock',
    })),
  };

  const stockAlerts = state.products
    .filter((p) => p.stockTotal <= p.alertThreshold)
    .map((p) => ({
      productId: p.id,
      productName: p.nom,
      sku: p.sku,
      currentStock: p.stockTotal,
      alertThreshold: p.alertThreshold,
      status: p.stockTotal <= 0 ? 'critical' : 'warning',
      locationCode: 'MAG-01',
    }));

  const topSellingProducts = state.products.slice(0, 5).map((p, idx) => ({
    productId: p.id,
    productName: p.nom,
    label: p.nom,
    sku: p.sku,
    salesCount: Math.max(2, 24 - idx * 4),
    totalRevenue: roundMoney((24 - idx * 4) * p.prixVente, 3),
    maxSales: 24,
  }));

  const revenueChart = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86400000);
    return {
      date: d.toISOString().slice(0, 10),
      value: roundMoney(180 + ((i * 73) % 320), 2),
    };
  });

  return {
    scope: dashboard.scope,
    period: dashboard.period,
    dashboard,
    topSellingProducts,
    stockAlerts,
    revenueChart,
    totalProducts: state.products.length,
    totalStockValue,
  };
}

function buildLocationTree() {
  const byParent = new Map();
  for (const loc of state.locations) {
    const key = loc.parentCode || '__ROOT__';
    if (!byParent.has(key)) byParent.set(key, []);
    byParent.get(key).push(loc);
  }
  const toNode = (loc) => ({
    id: loc.id,
    code: loc.code,
    label: loc.label,
    type: loc.type,
    kind: loc.kind,
    parentCode: loc.parentCode,
    active: loc.active,
    isDefault: loc.isDefault,
    productCount: state.products.filter((p) => (p.localisations?.[loc.code] || 0) > 0).length,
    totalQuantity: state.products.reduce((s, p) => s + Number(p.localisations?.[loc.code] || 0), 0),
    children: (byParent.get(loc.code) || []).map(toNode),
  });
  return (byParent.get('__ROOT__') || []).map(toNode);
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '5mb' }));

// Setup & Health
app.get('/api/setup/status', (_req, res) => {
  const c = state.setup.company;
  res.json({
    state: 'READY',
    setupRequired: !state.setup.completed,
    completed: state.setup.completed,
    adminExists: state.users.some((u) => u.role === 'ADMIN'),
    companySetupExists: Boolean(c.companyName),
    step: state.setup.step,
    companyName: c.companyName,
    country: c.country,
    fiscalCountry: c.fiscalCountry,
    currency: c.currency,
    currencyDecimals: c.currencyDecimals,
    defaultTaxRate: c.vatRate,
    previewMode: PREVIEW_MODE,
  });
});

app.get('/api/setup/company', (_req, res) => res.json(state.setup.company));
app.post('/api/setup/company', (req, res) => {
  Object.assign(state.setup.company, req.body || {});
  state.setup.step = 'ADMIN';
  res.json({ state: 'READY', setupRequired: !state.setup.completed, completed: state.setup.completed, adminExists: true, companySetupExists: true, step: state.setup.step, previewMode: PREVIEW_MODE, companyName: state.setup.company.companyName });
});
app.post('/api/setup/admin', (req, res) => {
  const { username, password, fullName, email, preferredLanguage, gender } = req.body || {};
  if (username && password) {
    const existing = state.users.find((u) => u.username === username);
    if (!existing) {
      state.users.push({
        id: makeId('user'),
        username,
        password,
        fullName: fullName || username,
        nom: fullName || username,
        email: email || '',
        role: 'ADMIN',
        accountStatus: 'ACTIVE',
        actif: true,
        active: true,
        preferredLanguage: preferredLanguage || 'fr',
        gender: gender || 'MALE',
        createdAt: nowIso(),
      });
    }
  }
  state.setup.step = 'LOCATION';
  res.json({ state: 'READY', setupRequired: !state.setup.completed, completed: state.setup.completed, adminExists: true, companySetupExists: true, step: state.setup.step, previewMode: PREVIEW_MODE });
});
app.post('/api/setup/location', (_req, res) => {
  state.setup.step = 'BUSINESS';
  res.json({ state: 'READY', setupRequired: !state.setup.completed, completed: state.setup.completed, adminExists: true, companySetupExists: true, step: state.setup.step, previewMode: PREVIEW_MODE });
});
app.post('/api/setup/business', (_req, res) => {
  state.setup.step = 'OPERATIONS';
  res.json({ state: 'READY', setupRequired: !state.setup.completed, completed: state.setup.completed, adminExists: true, companySetupExists: true, step: state.setup.step, previewMode: PREVIEW_MODE });
});
app.post('/api/setup/finalize', (_req, res) => {
  state.setup.completed = true;
  state.setup.step = 'COMPLETED';
  res.json({ state: 'READY', setupRequired: false, completed: true, adminExists: true, companySetupExists: true, step: 'COMPLETED', previewMode: PREVIEW_MODE, companyName: state.setup.company.companyName });
});

app.get('/api/admin/company', (_req, res) => res.json(state.setup.company));
app.put('/api/admin/company', (req, res) => {
  Object.assign(state.setup.company, req.body || {});
  res.json(state.setup.company);
});

app.get('/api/system/health', (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    status: 'UP',
    uptimeSeconds: Math.floor((Date.now() - STARTED_AT) / 1000),
    dbStatus: 'IN_MEMORY_PREVIEW',
    memory: {
      heapUsedMb: Math.round(mem.heapUsed / 1048576),
      heapMaxMb: Math.round(mem.heapTotal / 1048576),
      heapPercent: Math.round((mem.heapUsed / Math.max(1, mem.heapTotal)) * 100),
      nonHeapUsedMb: Math.round(mem.rss / 1048576),
    },
    disk: { freeGb: 20, totalGb: 32, usedPercent: 37 },
    activeThreads: 1,
    warnings: PREVIEW_MODE ? ['Mode prévisualisation actif — stockage en mémoire'] : [],
    jvmVersion: `Node.js ${process.version}`,
    osInfo: `${os.platform()} ${os.arch()}`,
  });
});

app.get('/api/admin/health', (_req, res) => res.json({ status: 'UP', previewMode: PREVIEW_MODE }));

// Auth
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body || {};
  const u = String(username || '').trim().toLowerCase();
  const user = state.users.find(
    (item) => item.username.toLowerCase() === u || (item.email && item.email.toLowerCase() === u),
  );
  if (!user || user.password !== password) {
    return res.status(401).json({ message: 'Identifiants incorrects', error: 'Identifiants incorrects' });
  }
  const token = makeToken(user);
  state.audits.unshift({
    id: makeId('aud'),
    action: 'LOGIN',
    entityType: 'USER',
    entityId: user.id,
    reference: user.username,
    user: user.fullName,
    source: 'AUTH',
    timestamp: nowIso(),
    changes: [],
  });
  return res.json({
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      preferredLanguage: user.preferredLanguage || 'fr',
      gender: user.gender || 'MALE',
    },
  });
});

app.post('/api/auth/validate', (req, res) => {
  const decoded = decodeToken(req.headers.authorization || req.body?.token || '');
  if (!decoded) return res.json({ valid: false });
  return res.json({ valid: true, username: decoded.sub, role: decoded.role });
});

// Workspace & Enterprise Config
app.get('/api/workspace/summary', (_req, res) => {
  const salesInvoices = state.invoices.filter((i) => i.nature === 'VENTE');
  res.json({
    stats: {
      monthlyRevenue: roundMoney(salesInvoices.reduce((s, i) => s + Number(i.totalTtc || 0), 0), 3),
      salesInvoicesCount: salesInvoices.length,
      auditEvents: state.audits.length,
    },
    enterprise: {
      customersCount: state.customers.length,
      suppliersCount: state.suppliers.length,
      pendingInvoices: state.invoices.filter((i) => i.paymentStatus !== 'PAID').length,
      totalInvoices: state.invoices.length,
    },
    stock: {
      productsCount: state.products.length,
      categoriesCount: state.categories.length,
      locationsCount: state.locations.length,
      alertsCount: state.products.filter((p) => p.stockTotal <= p.alertThreshold).length,
    },
    sessions: {
      totalSessions: state.sessions.length,
      openSessions: state.sessions.filter((s) => s.status === 'OPEN').length,
      agentsCount: state.users.filter((u) => u.role === 'AGENT').length,
    },
    dataExchange: {
      backupsCount: state.backups.length,
      operationsCount: state.exchangeHistory.length,
      lastBackupAt: state.backups[0]?.createdAt ?? null,
    },
  });
});

app.get('/api/enterprise/config', (_req, res) => res.json(state.enterpriseConfig));
app.put('/api/enterprise/config/profiles', (req, res) => {
  const activeProfiles = new Set(req.body?.activeProfiles || []);
  state.enterpriseConfig.profiles = state.enterpriseConfig.profiles.map((p) => ({
    ...p,
    active: activeProfiles.has(p.key),
  }));
  res.json(state.enterpriseConfig);
});
app.patch('/api/enterprise/config/modules/:key', (req, res) => {
  const mod = state.enterpriseConfig.modules.find((m) => m.key === req.params.key);
  if (mod && !mod.coreLocked) mod.enabled = Boolean(req.body?.enabled);
  res.json(state.enterpriseConfig);
});

// Dashboard & Charts
app.get('/api/dashboard', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  res.json(buildDashboardData(decoded?.role || 'ADMIN').dashboard);
});
app.get('/api/dashboard/aggregate', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  res.json(buildDashboardData(decoded?.role || 'ADMIN'));
});
app.get('/api/dashboard/activities', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  res.json(buildDashboardData(decoded?.role || 'ADMIN').dashboard);
});
app.get('/api/dashboard/statistics', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  res.json(buildDashboardData(decoded?.role || 'ADMIN').dashboard.statistics);
});
app.get('/api/dashboard/product-profitability', (_req, res) => {
  res.json(
    state.products.map((p, i) => ({
      productId: p.id,
      productName: p.nom,
      productReference: p.sku,
      categoryName: p.categorie,
      totalMarginGenerated: roundMoney((p.prixVente - p.prixAchat) * (12 - i), 3),
      marginRatePercent: p.prixAchat > 0 ? roundMoney(((p.prixVente - p.prixAchat) / p.prixAchat) * 100, 1) : 0,
      salesCount: Math.max(1, 12 - i),
      totalSoldQuantity: Math.max(1, 12 - i),
      totalRevenue: roundMoney(p.prixVente * Math.max(1, 12 - i), 3),
      rank: i + 1,
    })),
  );
});
app.get('/api/dashboard/dead-stock', (_req, res) => res.json([]));
app.get('/api/dashboard/abc-analysis', (_req, res) => res.json({ items: [], summary: {} }));
app.get('/api/dashboard/product-health', (req, res) => {
  res.json(paginate(state.products.map((p) => ({ productId: p.id, productName: p.nom, sku: p.sku, score: 85, status: p.statut })), req.query.page, req.query.pageSize || req.query.size));
});
app.get('/api/dashboard/recommendations', (_req, res) => res.json({ items: [] }));
app.get('/api/charts', (_req, res) => {
  const d = buildDashboardData();
  res.json({
    stockChart: {
      labels: ['En stock', 'Stock faible', 'Rupture'],
      datasets: [{ data: [4, 1, 1], backgroundColor: ['#059669', '#d97706', '#dc2626'] }],
    },
    invoiceChart: {
      labels: ['Payées', 'Partielles'],
      datasets: [{ data: [2, 1], backgroundColor: ['#059669', '#d97706'] }],
    },
    revenueChart: {
      labels: d.revenueChart.map((p) => p.date.slice(5)),
      datasets: [{ label: 'Chiffre d’affaires', data: d.revenueChart.map((p) => p.value), borderColor: '#1d4ed8', backgroundColor: 'rgba(29,78,216,0.12)' }],
    },
    topProductsChart: {
      labels: d.topSellingProducts.map((p) => p.label),
      datasets: [{ label: 'Ventes', data: d.topSellingProducts.map((p) => p.salesCount), backgroundColor: '#1d4ed8' }],
    },
    appliedPeriod: 'MONTH',
  });
});

// Categories
function enrichCategory(cat) {
  const prods = state.products.filter((p) => p.categorieId === cat.id);
  return {
    ...cat,
    nombreProduits: prods.length,
    nombreProduitsTotal: prods.length,
    valeurStockTotal: roundMoney(prods.reduce((s, p) => s + p.stockTotal * p.prixAchat, 0), 3),
    valeurCommercialeTotal: roundMoney(prods.reduce((s, p) => s + p.stockTotal * p.prixVente, 0), 3),
  };
}
app.get('/api/categories/all', (_req, res) => res.json(state.categories.map(enrichCategory)));
app.get('/api/categories', (req, res) => {
  const q = String(req.query.q || req.query.search || '').trim().toLowerCase();
  const filtered = state.categories.filter((c) => !q || c.nom.toLowerCase().includes(q)).map(enrichCategory);
  res.json(paginate(filtered, req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/categories/:id', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  return cat ? res.json(enrichCategory(cat)) : res.status(404).json({ message: 'Catégorie introuvable' });
});
app.post('/api/categories', (req, res) => {
  const cat = {
    id: makeId('cat'),
    nom: req.body?.nom || req.body?.name || 'Nouvelle catégorie',
    description: req.body?.description || '',
    icon: req.body?.icon || 'pricetag',
    couleur: req.body?.couleur || req.body?.color || '#1d4ed8',
    parentId: req.body?.parentId || null,
    actif: true,
    nombreEnfants: 0,
    dateCreation: nowIso(),
    dateModification: nowIso(),
  };
  state.categories.push(cat);
  res.status(201).json(enrichCategory(cat));
});
app.put('/api/categories/:id', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ message: 'Catégorie introuvable' });
  if (req.body?.nom || req.body?.name) cat.nom = req.body.nom || req.body.name;
  if (req.body?.description !== undefined) cat.description = req.body.description;
  if (req.body?.couleur || req.body?.color) cat.couleur = req.body.couleur || req.body.color;
  cat.dateModification = nowIso();
  res.json(enrichCategory(cat));
});
app.delete('/api/categories/:id', (req, res) => {
  state.categories = state.categories.filter((c) => c.id !== req.params.id);
  res.status(204).end();
});
app.patch('/api/categories/:id/produits', (req, res) => {
  const cat = state.categories.find((c) => c.id === req.params.id);
  if (!cat) return res.status(404).json({ message: 'Catégorie introuvable' });
  const ids = new Set(req.body?.produitIds || []);
  for (const p of state.products) {
    if (ids.has(p.id)) {
      p.categorieId = cat.id;
      p.categorie = cat.nom;
    }
  }
  res.status(204).end();
});

// Catalog Brands & Attributes
app.get('/api/catalog/brands', (_req, res) => res.json(state.brands));
app.post('/api/catalog/brands', (req, res) => {
  const brand = { id: makeId('brand'), code: req.body?.code || 'BRD', name: req.body?.name || 'Nouvelle marque', country: req.body?.country || '', sector: req.body?.sector || 'QUINCAILLERIE', active: true, productCount: 0 };
  state.brands.push(brand);
  res.status(201).json(brand);
});
app.get('/api/catalog/attributes', (_req, res) => res.json(state.attributes));
app.post('/api/catalog/attributes', (req, res) => {
  const attr = { id: makeId('attr'), code: req.body?.code || 'ATTR', label: req.body?.label || 'Attribut', type: req.body?.type || 'TEXT', unit: req.body?.unit || '', sector: req.body?.sector || 'QUINCAILLERIE', options: req.body?.options || [] };
  state.attributes.push(attr);
  res.status(201).json(attr);
});

// Products
app.get('/api/produits/tax-definitions', (_req, res) => {
  res.json([
    { code: 'TVA_19', name: 'TVA 19%', rate: 19, active: true },
    { code: 'TVA_13', name: 'TVA 13%', rate: 13, active: true },
    { code: 'TVA_7', name: 'TVA 7%', rate: 7, active: true },
    { code: 'TVA_0', name: 'Exonéré 0%', rate: 0, active: true },
  ]);
});
app.get('/api/produits/stock-movements/recent', (req, res) => {
  res.json(paginate(state.movements, req.query.page, req.query.size || req.query.pageSize || 20));
});
app.get('/api/produits/:id/stock-movements', (req, res) => {
  const rows = state.movements.filter((m) => m.productId === req.params.id);
  res.json(paginate(rows, req.query.page, req.query.size || req.query.pageSize || 20));
});
app.get('/api/produits/sku/check', (req, res) => {
  const sku = String(req.query.sku || '').trim().toLowerCase();
  const exists = state.products.some((p) => p.sku.toLowerCase() === sku);
  res.json({ sku: req.query.sku || '', available: !exists, archived: false });
});
app.get('/api/produits', (req, res) => {
  const q = String(req.query.search || req.query.q || '').trim().toLowerCase();
  const cat = String(req.query.categorieId || req.query.categoryId || '').trim();
  const sector = String(req.query.sector || '').trim();
  const brandId = String(req.query.brandId || '').trim();
  const filtered = state.products.filter((p) => {
    if (q && !(`${p.nom} ${p.sku} ${p.codeBarres || ''}`.toLowerCase().includes(q))) return false;
    if (cat && p.categorieId !== cat) return false;
    if (sector && sector !== 'ALL' && !(p.sectors || []).includes(sector)) return false;
    if (brandId && brandId !== 'ALL' && p.brandId !== brandId) return false;
    return true;
  });
  res.json(paginate(filtered.map(formatProduct), req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/produits/:id', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  return p ? res.json(formatProduct(p)) : res.status(404).json({ message: 'Produit introuvable' });
});
app.post('/api/produits', (req, res) => {
  const b = req.body || {};
  const cat = state.categories.find((c) => c.id === b.categorieId) || state.categories[0];
  const p = {
    id: makeId('prod'),
    sku: b.sku || `SKU-${Math.floor(Math.random() * 9000 + 1000)}`,
    nom: b.nom || b.name || 'Nouveau produit',
    description: b.description || '',
    categorieId: cat?.id || '',
    categorie: cat?.nom || '',
    codeBarres: b.codeBarres || '',
    brandId: b.brandId || null,
    brandName: null,
    sectors: b.sectors || ['QUINCAILLERIE'],
    stockTotal: Number(b.stockTotal || b.quantiteInitiale || 0),
    alertThreshold: Number(b.alertThreshold || 5),
    prixAchat: Number(b.prixAchat || 0),
    prixVente: Number(b.prixVente || 0),
    tauxTva: Number(b.tauxTva ?? 19),
    unit: b.baseUnit || b.unit || 'PIECE',
    localisations: { 'MAG-01': Number(b.stockTotal || b.quantiteInitiale || 0) },
    statut: 'EN_STOCK',
    actif: true,
    references: [],
    compatibilities: [],
    attributs: {},
  };
  state.products.unshift(p);
  res.status(201).json(formatProduct(p));
});
app.put('/api/produits/:id', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Produit introuvable' });
  const b = req.body || {};
  if (b.nom) p.nom = b.nom;
  if (b.description !== undefined) p.description = b.description;
  if (b.sku) p.sku = b.sku;
  if (b.prixVente !== undefined) p.prixVente = Number(b.prixVente);
  if (b.prixAchat !== undefined) p.prixAchat = Number(b.prixAchat);
  if (b.categorieId) {
    const cat = state.categories.find((c) => c.id === b.categorieId);
    if (cat) { p.categorieId = cat.id; p.categorie = cat.nom; }
  }
  res.json(formatProduct(p));
});
app.delete('/api/produits/:id', (req, res) => {
  state.products = state.products.filter((x) => x.id !== req.params.id);
  res.status(204).end();
});
app.put('/api/produits/:id/brand', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Produit introuvable' });
  p.brandId = req.body?.brandId || null;
  p.brandName = state.brands.find((b) => b.id === p.brandId)?.name || null;
  if (Array.isArray(req.body?.sectors)) p.sectors = req.body.sectors;
  res.json(formatProduct(p));
});
app.put('/api/produits/:id/attributes', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Produit introuvable' });
  p.attributs = { ...(p.attributs || {}), ...(req.body?.attributes || {}) };
  res.json(formatProduct(p));
});
app.post('/api/produits/:id/references', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Produit introuvable' });
  p.references = p.references || [];
  p.references.push({ id: makeId('ref'), ...req.body });
  res.json(formatProduct(p));
});
app.delete('/api/produits/:id/references/:refId', (req, res) => {
  const p = state.products.find((x) => x.id === req.params.id);
  if (!p) return res.status(404).json({ message: 'Produit introuvable' });
  p.references = (p.references || []).filter((r) => r.id !== req.params.refId);
  res.json(formatProduct(p));
});

// Stock Locations (Admin + Agent prefixes)
for (const prefix of ['/api/admin/stock/locations', '/api/agent/stock/locations']) {
  app.get(`${prefix}/tree`, (_req, res) => res.json(buildLocationTree()));
  app.get(`${prefix}/policy`, (_req, res) => res.json({ allowMultiLocation: true, allowNegativeStock: false, requireReasonOnAdjustment: true }));
  app.get(`${prefix}/default`, (_req, res) => {
    const def = state.locations.find((l) => l.isDefault) || state.locations[0];
    res.json({ id: def.id, code: def.code, label: def.label, type: def.type });
  });
  app.get(`${prefix}/active`, (_req, res) => res.json(state.locations.filter((l) => l.active)));
  app.get(`${prefix}/:code/products`, (req, res) => {
    const code = decodeURIComponent(req.params.code);
    const rows = state.products
      .filter((p) => (p.localisations?.[code] ?? 0) > 0)
      .map((p) => ({ productId: p.id, sku: p.sku, productName: p.nom, unit: p.unit, quantity: p.localisations[code] || 0, locationCode: code }));
    res.json(paginate(rows, req.query.page, req.query.size || 20));
  });
  app.get(`${prefix}/:code/movements`, (req, res) => {
    const code = decodeURIComponent(req.params.code);
    res.json(paginate(state.movements.filter((m) => m.locationCode === code), req.query.page, req.query.size || 20));
  });
}
app.post('/api/admin/stock/locations', (req, res) => {
  const loc = { id: makeId('loc'), code: req.body?.code || `LOC-${state.locations.length + 1}`, label: req.body?.label || 'Nouvel emplacement', type: req.body?.type || 'RAYON', kind: 'STORAGE', parentCode: req.body?.parentCode || null, active: true, isDefault: false, description: req.body?.description || '' };
  state.locations.push(loc);
  res.status(201).json(loc);
});
app.get('/api/sales/stock-location', (_req, res) => {
  const def = state.locations.find((l) => l.isDefault) || state.locations[0];
  res.json({ locationId: def.id, locationCode: def.code, label: def.label });
});

// Invoices (Factures)
function serializeInvoice(inv) {
  const isPurchase = (inv.nature || inv.type) === 'ACHAT';
  const partyName = isPurchase
    ? (inv.fournisseur || inv.fournisseurNom || inv.customerName || null)
    : (inv.acheteur?.nom || inv.clientNom || inv.customerName || 'Client Comptoir');
  const lines = Array.isArray(inv.lignes)
    ? inv.lignes.map((l) => ({
        ...l,
        nomProduit: l.nomProduit || l.nom || l.designation || l.produitId || 'Article',
        totalTTC: l.totalTTC ?? l.totalTtc ?? null,
        prixTtcSaisi: l.prixTtcSaisi ?? true,
      }))
    : [];
  const totalHt = inv.montantHT ?? inv.totalHt ?? 0;
  const tva = inv.tva ?? inv.totalTva ?? 0;
  const totalTtc = inv.montantTTC ?? inv.totalTtc ?? 0;
  const discount = inv.remiseGlobale ?? 0;
  const dateIso = inv.dateEmission || inv.dateCreation || inv.dateFacture || nowIso();
  return {
    ...inv,
    numeroFacture: inv.numeroFacture || inv.numero || inv.id,
    type: isPurchase ? 'ACHAT' : 'VENTE',
    nature: isPurchase ? 'ACHAT' : 'VENTE',
    dateEmission: dateIso,
    dateCreation: dateIso,
    montantHT: totalHt,
    tva,
    montantTTC: totalTtc,
    netAEncaisser: inv.netAEncaisser ?? roundMoney(Math.max(0, totalTtc - discount), 3),
    acheteur: isPurchase ? undefined : (inv.acheteur || { id: inv.clientId || null, nom: partyName }),
    fournisseur: isPurchase ? partyName : undefined,
    vendeur: inv.vendeur || {
      nom: state.enterprise?.name || 'SMP Lite',
      adresse: state.enterprise?.address || '',
      telephone: state.enterprise?.phone || '',
    },
    lignes: lines,
    agentName: inv.agentName || (inv.createdBy === 'agent' ? 'Agent Caisse Demo' : inv.createdBy === 'admin' ? 'Administrateur Demo' : null),
  };
}

app.get('/api/factures', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const q = String(req.query.q || req.query.search || '').trim().toLowerCase();
  const nature = String(req.query.nature || req.query.type || '').trim().toUpperCase();
  const status = String(req.query.statut || req.query.status || '').trim().toUpperCase();
  const dateFrom = String(req.query.dateFrom || '').trim();
  const dateTo = String(req.query.dateTo || '').trim();
  const supplierId = String(req.query.supplierId || '').trim();

  if (nature === 'ACHAT' && user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }

  const filtered = state.invoices
    .map(serializeInvoice)
    .filter((inv) => {
      if (user.role !== 'ADMIN' && inv.type === 'ACHAT') return false;
      if (nature && inv.type !== nature) return false;
      if (status && inv.statut !== status) return false;
      if (supplierId && String(inv.supplierId || '') !== supplierId) return false;
      const dayKey = String(inv.dateEmission || '').slice(0, 10);
      if (dateFrom && dayKey && dayKey < dateFrom) return false;
      if (dateTo && dayKey && dayKey > dateTo) return false;
      if (q) {
        const hay = `${inv.numeroFacture || ''} ${inv.id || ''} ${inv.acheteur?.nom || ''} ${inv.fournisseur || ''} ${inv.customerName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.dateEmission || '').localeCompare(String(a.dateEmission || '')));

  res.json(paginate(filtered, req.query.page, req.query.size || req.query.pageSize || 20));
});
app.get('/api/factures/:id', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Facture introuvable' });
  const serialized = serializeInvoice(inv);
  if (user.role !== 'ADMIN' && serialized.type === 'ACHAT') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }
  return res.json(serialized);
});
app.post('/api/export/factures/:id/receipt', (_req, res) => {
  return res.status(501).json({
    message: 'Génération PDF serveur indisponible dans l’environnement de prévisualisation. Utilisez l’impression navigateur.',
  });
});
app.post('/api/export/factures/:id/receipt/thermal.pdf', (_req, res) => {
  return res.status(501).json({
    message: 'Génération du ticket thermique PDF indisponible en mode prévisualisation. Utilisez l’impression navigateur.',
  });
});
app.post('/api/export/factures/:id/receipt/thermal.escpos', (_req, res) => {
  return res.status(501).json({
    message: 'Export ESC/POS indisponible en mode prévisualisation.',
  });
});
app.post('/api/factures', (req, res) => {
  const b = req.body || {};
  const lines = Array.isArray(b.lignes) ? b.lignes : [];
  const totalHt = roundMoney(lines.reduce((s, l) => s + Number(l.quantite || 0) * Number(l.prixUnitaire || 0), 0), 3);
  const totalTva = roundMoney(totalHt * 0.19, 3);
  const totalTtc = roundMoney(totalHt + totalTva, 3);
  const inv = {
    id: makeId('inv'),
    numero: `${b.nature === 'ACHAT' ? 'ACH' : 'FAC'}-2026-${String(state.invoices.length + 1).padStart(4, '0')}`,
    nature: b.nature || 'VENTE',
    type: b.nature || 'VENTE',
    statut: 'BROUILLON',
    paymentStatus: 'UNPAID',
    modePaiement: b.modePaiement || 'ESPECES',
    dateFacture: nowIso(),
    clientId: b.clientId || null,
    clientNom: b.clientNom || 'Client Comptoir',
    customerName: b.clientNom || 'Client Comptoir',
    totalHt,
    totalTva,
    totalTtc,
    montantPaye: 0,
    resteAPayer: totalTtc,
    remiseGlobale: Number(b.remiseGlobale || 0),
    lignes: lines,
    retours: [],
    createdBy: 'admin',
  };
  state.invoices.unshift(inv);
  res.status(201).json(inv);
});
app.patch('/api/factures/:id/validation', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Facture introuvable' });
  inv.statut = 'VALIDEE';
  res.json(inv);
});
app.patch('/api/factures/:id/paiement', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Facture introuvable' });
  const amount = Number(req.body?.montant ?? inv.resteAPayer);
  inv.montantPaye = roundMoney(inv.montantPaye + amount, 3);
  inv.resteAPayer = Math.max(0, roundMoney(inv.totalTtc - inv.montantPaye, 3));
  inv.paymentStatus = inv.resteAPayer <= 0 ? 'PAID' : 'PARTIAL';
  if (inv.resteAPayer <= 0) inv.statut = 'PAYEE';
  res.json(inv);
});
app.patch('/api/factures/:id/annulation', (req, res) => {
  const inv = state.invoices.find((i) => i.id === req.params.id);
  if (!inv) return res.status(404).json({ message: 'Facture introuvable' });
  inv.statut = 'ANNULEE';
  res.json(inv);
});
app.delete('/api/factures/:id', (req, res) => {
  state.invoices = state.invoices.filter((i) => i.id !== req.params.id);
  res.status(204).end();
});

// Customers & Suppliers & Services
app.get('/api/customers/search-paged', (req, res) => {
  const q = String(req.query.q || req.query.search || '').trim().toLowerCase();
  const filtered = state.customers.filter((c) => !q || `${c.name} ${c.code} ${c.phone}`.toLowerCase().includes(q));
  res.json(paginate(filtered, req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/customers', (req, res) => {
  res.json(paginate(state.customers, req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/customers/:id', (req, res) => {
  const c = state.customers.find((x) => x.id === req.params.id);
  return c ? res.json(c) : res.status(404).json({ message: 'Client introuvable' });
});
app.post('/api/customers', (req, res) => {
  const c = { id: makeId('cust'), code: `CLI-${String(state.customers.length + 1).padStart(3, '0')}`, ...req.body, active: true };
  state.customers.unshift(c);
  res.status(201).json(c);
});
function serializeSupplier(s) {
  return {
    ...s,
    contactEmail: s.contactEmail || s.email || null,
    email: s.email || s.contactEmail || null,
    matriculeFiscal: s.matriculeFiscal || null,
    city: s.city || null,
    paymentTerms: s.paymentTerms || null,
    contacts: Array.isArray(s.contacts)
      ? s.contacts
      : (s.contactName ? [{ name: s.contactName, role: '', phone: s.phone || '', email: s.email || '', primary: true }] : []),
  };
}
app.get('/api/admin/procurement/suppliers', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }
  const q = String(req.query.search || req.query.q || '').trim().toLowerCase();
  const activeRaw = req.query.active;
  const activeFilter = activeRaw === 'true' ? true : activeRaw === 'false' ? false : null;
  const list = state.suppliers
    .map(serializeSupplier)
    .filter((s) => {
      if (activeFilter !== null && Boolean(s.active) !== activeFilter) return false;
      if (q) {
        const hay = `${s.name || ''} ${s.code || ''} ${s.matriculeFiscal || ''} ${s.contactEmail || ''} ${s.phone || ''} ${s.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  res.json(paginate(list, req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/admin/procurement/suppliers/:id', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }
  const s = state.suppliers.find((x) => x.id === req.params.id);
  return s ? res.json(serializeSupplier(s)) : res.status(404).json({ message: 'Fournisseur introuvable' });
});
app.put('/api/admin/procurement/suppliers/:id', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }
  const idx = state.suppliers.findIndex((x) => x.id === req.params.id);
  if (idx === -1) return res.status(404).json({ message: 'Fournisseur introuvable' });
  const b = req.body || {};
  state.suppliers[idx] = {
    ...state.suppliers[idx],
    ...b,
    id: req.params.id,
    nom: b.name || state.suppliers[idx].nom,
    email: b.contactEmail ?? state.suppliers[idx].email,
  };
  return res.json(serializeSupplier(state.suppliers[idx]));
});
app.post('/api/admin/procurement/suppliers', (req, res) => {
  const user = requireAuth(req, res);
  if (!user) return;
  if (user.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé aux administrateurs' });
  }
  const b = req.body || {};
  const created = {
    id: makeId('sup'),
    code: b.code || `FRN-${String(state.suppliers.length + 1).padStart(3, '0')}`,
    name: b.name || 'Nouveau fournisseur',
    nom: b.name || 'Nouveau fournisseur',
    matriculeFiscal: b.matriculeFiscal || '',
    contactEmail: b.contactEmail || null,
    email: b.contactEmail || null,
    phone: b.phone || null,
    address: b.address || null,
    city: b.city || null,
    paymentTerms: b.paymentTerms || null,
    active: true,
    contacts: [],
  };
  state.suppliers.unshift(created);
  return res.status(201).json(serializeSupplier(created));
});
app.get('/api/admin/services/definitions/active', (_req, res) => res.json(paginate(state.serviceDefinitions, 0, 50)));
app.get('/api/admin/services/definitions', (_req, res) => res.json(paginate(state.serviceDefinitions, 0, 50)));

// Users
app.get('/api/admin/users', (req, res) => {
  const safeUsers = state.users.map(({ password: _p, ...u }) => u);
  res.json(paginate(safeUsers, req.query.page, req.query.pageSize || req.query.size || 20));
});
app.get('/api/admin/users/:id', (req, res) => {
  const user = state.users.find((u) => u.id === req.params.id);
  if (!user) return res.status(404).json({ message: 'Utilisateur introuvable' });
  const { password: _p, ...safe } = user;
  res.json(safe);
});
app.post('/api/admin/users', (req, res) => {
  const b = req.body || {};
  const user = {
    id: makeId('user'),
    username: b.username || `user_${state.users.length + 1}`,
    password: b.password || 'changeme',
    fullName: b.fullName || b.nom || b.username || 'Utilisateur',
    nom: b.fullName || b.nom || b.username || 'Utilisateur',
    email: b.email || '',
    role: b.role === 'ADMIN' ? 'ADMIN' : 'AGENT',
    accountStatus: 'ACTIVE',
    actif: true,
    active: true,
    preferredLanguage: b.preferredLanguage || 'fr',
    gender: b.gender || 'MALE',
    createdAt: nowIso(),
  };
  state.users.push(user);
  const { password: _p, ...safe } = user;
  res.status(201).json(safe);
});

// Sessions helpers (preview only — mirrors backend contracts without changing business rules)
function stripSessionInternal(s) {
  const { _invoices, _payments, _returns, _events, ...pub } = s;
  if (pub.status === 'OPEN' && pub.openedAt) {
    pub.durationMinutes = Math.max(0, Math.floor((Date.now() - new Date(pub.openedAt).getTime()) / 60000));
  }
  return pub;
}

function filterSessions(query = {}, scopedAgentId = null) {
  const today = new Date().toISOString().slice(0, 10);
  const nowMs = Date.now();
  const agentFilter = scopedAgentId || String(query.agentId || '').trim().toLowerCase();
  const statusFilter = String(query.status || '').trim().toUpperCase();
  const presenceFilter = String(query.presenceStatus || '').trim().toUpperCase();
  const period = String(query.period || 'ALL').trim().toUpperCase();
  const dateFrom = String(query.dateFrom || '').trim();
  const dateTo = String(query.dateTo || '').trim();

  return state.sessions.filter((s) => {
    if (scopedAgentId && s.agentId !== scopedAgentId) return false;
    if (!scopedAgentId && agentFilter) {
      const hay = `${s.agentId || ''} ${s.agentName || ''} ${s.id || ''}`.toLowerCase();
      if (!hay.includes(agentFilter)) return false;
    }
    if (statusFilter && (s.status || '').toUpperCase() !== statusFilter) return false;
    if (presenceFilter && (s.presenceStatus || '').toUpperCase() !== presenceFilter) return false;
    const sDate = s.sessionDate || (s.openedAt ? s.openedAt.slice(0, 10) : '');
    if (dateFrom && sDate && sDate < dateFrom) return false;
    if (dateTo && sDate && sDate > dateTo) return false;
    if (!dateFrom && !dateTo && sDate) {
      if (period === 'TODAY' && sDate !== today) return false;
      if (period === 'WEEK' && nowMs - new Date(sDate).getTime() > 7 * 86400000) return false;
      if (period === 'MONTH' && nowMs - new Date(sDate).getTime() > 31 * 86400000) return false;
      if (period === 'YEAR' && nowMs - new Date(sDate).getTime() > 366 * 86400000) return false;
    }
    return true;
  });
}

function summarizeSessions(list) {
  return {
    total: list.length,
    open: list.filter((s) => s.status === 'OPEN').length,
    scheduled: list.filter((s) => s.status === 'SCHEDULED').length,
    closed: list.filter((s) => s.status === 'CLOSED').length,
    cancelled: list.filter((s) => s.status === 'CANCELLED').length,
    present: list.filter((s) => s.presenceStatus === 'PRESENT').length,
    absent: list.filter((s) => s.presenceStatus === 'ABSENT').length,
    suspended: list.filter((s) => s.presenceStatus === 'SUSPENDED').length,
    autoClosed: list.filter((s) => Boolean(s.autoClosed)).length,
    totalInvoices: list.reduce((sum, s) => sum + Number(s.salesInvoiceCount || 0), 0),
    totalPayments: list.reduce((sum, s) => sum + Number(s.paymentCount || 0), 0),
    totalReturns: list.reduce((sum, s) => sum + Number(s.returnCount || 0), 0),
    totalRevenue: roundMoney(list.reduce((sum, s) => sum + Number(s.totalRevenue ?? s.totalSalesAmount ?? 0), 0), 3),
    activeAgents: new Set(list.filter((s) => s.agentId).map((s) => s.agentId)).size,
  };
}

function buildSessionDetail(s, page = 0, size = 20) {
  const pub = stripSessionInternal(s);
  const invoices = s._invoices || [];
  const payments = s._payments || [];
  const returns = s._returns || [];
  const activity = [...(s._events || [])].sort((a, b) => String(a.timestamp || '').localeCompare(String(b.timestamp || '')));
  return {
    session: pub,
    invoices: paginate(invoices, page, size),
    payments: paginate(payments, 0, 100),
    returns: paginate(returns, 0, 100),
    activity: paginate(activity, 0, 100),
    firstActivityAt: activity[0]?.timestamp || pub.openedAt || null,
    lastActivityAt: activity[activity.length - 1]?.timestamp || pub.closedAt || pub.openedAt || null,
    durationMinutes: pub.durationMinutes ?? 0,
    totalSold: pub.totalSalesAmount ?? pub.totalRevenue ?? 0,
    totalCollected: pub.totalRevenue ?? 0,
    remainingToCollect: pub.remainingToCollect ?? 0,
  };
}

// Sessions endpoints
app.get('/api/admin/daily-sessions', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  if (decoded && decoded.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé à l’administrateur' });
  }
  const filtered = filterSessions(req.query);
  const paged = paginate(filtered.map(stripSessionInternal), req.query.page, req.query.size || req.query.pageSize || 20);
  res.json({ ...paged, summary: summarizeSessions(filtered) });
});
app.get('/api/admin/daily-sessions/presence-summary', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  if (decoded && decoded.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé à l’administrateur' });
  }
  const targetDate = String(req.query.date || new Date().toISOString().slice(0, 10));
  const daySessions = state.sessions.filter((s) => (s.sessionDate || '') === targetDate);
  const openSessions = state.sessions.filter((s) => s.status === 'OPEN');
  const activeAgents = new Set(openSessions.map((s) => s.agentId)).size;
  res.json({
    agentsPresent: activeAgents,
    activeAgents,
    agentsAbsent: Math.max(0, state.users.length - activeAgents),
    agentsSuspended: 0,
    sessionsOpened: daySessions.length,
    sessionsOpen: openSessions.length,
    sessionsScheduledToday: daySessions.filter((s) => s.status === 'SCHEDULED').length,
    sessionsClosedToday: daySessions.filter((s) => s.status === 'CLOSED').length,
    sessionsAutoClosed: state.sessions.filter((s) => Boolean(s.autoClosed)).length,
    totalAgents: state.users.length,
  });
});
app.get('/api/admin/daily-sessions/:id', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  if (decoded && decoded.role !== 'ADMIN') {
    return res.status(403).json({ message: 'Accès réservé à l’administrateur' });
  }
  const s = state.sessions.find((x) => x.id === req.params.id);
  return s ? res.json(buildSessionDetail(s, req.query.page, req.query.size || 20)) : res.status(404).json({ message: 'Session introuvable' });
});
app.get('/api/agent/daily-sessions/current', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const uid = decoded?.userId || 'user-agent';
  const cur = state.sessions.find((s) => s.agentId === uid && s.status === 'OPEN');
  res.json(cur ? stripSessionInternal(cur) : null);
});
app.get('/api/agent/daily-sessions/history', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const uid = decoded?.userId || 'user-agent';
  const filtered = filterSessions(req.query, uid);
  const paged = paginate(filtered.map(stripSessionInternal), req.query.page, req.query.size || 20);
  res.json({ ...paged, summary: summarizeSessions(filtered) });
});
app.get('/api/agent/daily-sessions/overview', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const uid = decoded?.userId || 'user-agent';
  const mine = state.sessions.filter((s) => s.agentId === uid);
  const cur = mine.find((s) => s.status === 'OPEN') || null;
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaySessions = mine.filter((s) => s.sessionDate === todayStr).map(stripSessionInternal);
  res.json({
    activeSession: cur ? stripSessionInternal(cur) : null,
    upcomingSessions: [],
    todaySessions,
    recentSessions: mine.slice(0, 5).map(stripSessionInternal),
    summary: summarizeSessions(mine),
    todaySales: {
      count: todaySessions.reduce((sum, s) => sum + Number(s.salesInvoiceCount || 0), 0),
      revenue: roundMoney(todaySessions.reduce((sum, s) => sum + Number(s.totalRevenue || 0), 0), 3),
      totalTtc: roundMoney(todaySessions.reduce((sum, s) => sum + Number(s.totalSalesAmount || 0), 0), 3),
    },
  });
});
app.get('/api/agent/daily-sessions/:id', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const s = state.sessions.find((x) => x.id === req.params.id);
  if (!s) return res.status(404).json({ message: 'Session introuvable' });
  if (decoded && decoded.role !== 'ADMIN' && s.agentId !== decoded.userId) {
    return res.status(403).json({ message: 'Accès non autorisé à cette session' });
  }
  return res.json(buildSessionDetail(s, req.query.page, req.query.size || 20));
});
app.post('/api/agent/daily-sessions/open', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const uid = decoded?.userId || 'user-agent';
  const user = state.users.find((u) => u.id === uid) || state.users[1];
  const existingOpen = state.sessions.find((s) => s.agentId === uid && s.status === 'OPEN');
  if (existingOpen) {
    return res.json(stripSessionInternal(existingOpen));
  }
  const now = nowIso();
  const s = {
    id: makeId('SES'),
    agentId: user.id,
    agentName: user.fullName,
    siteId: 'MAG-01',
    sessionDate: now.slice(0, 10),
    status: 'OPEN',
    presenceStatus: 'PRESENT',
    autoClosed: false,
    legacySnapshot: false,
    openedAt: now,
    closedAt: null,
    salesInvoiceCount: 0,
    paymentCount: 0,
    returnCount: 0,
    stockTransferCount: 0,
    totalSalesAmount: 0,
    totalRevenue: 0,
    remainingToCollect: 0,
    durationMinutes: 0,
    openingCash: Number(req.body?.openingCash || 0),
    cashStatus: 'UNVERIFIED',
    _invoices: [],
    _payments: [],
    _returns: [],
    _events: [{ id: makeId('ev'), eventType: 'SESSION_OPENED', entityType: 'SESSION', label: 'Ouverture de session', details: 'Ouverture manuelle agent', timestamp: now }],
  };
  state.sessions.unshift(s);
  res.status(201).json(stripSessionInternal(s));
});
app.post('/api/agent/daily-sessions/close', (req, res) => {
  const decoded = decodeToken(req.headers.authorization);
  const uid = decoded?.userId || 'user-agent';
  const cur = state.sessions.find((s) => s.agentId === uid && s.status === 'OPEN');
  if (!cur) return res.status(404).json({ message: 'Aucune session ouverte' });
  const now = nowIso();
  cur.status = 'CLOSED';
  cur.closedAt = now;
  cur.durationMinutes = Math.max(0, Math.floor((new Date(now).getTime() - new Date(cur.openedAt).getTime()) / 60000));
  if (req.body?.closeNote) cur.closeNote = req.body.closeNote;
  if (req.body?.declaredCash !== undefined) cur.declaredCash = Number(req.body.declaredCash);
  cur._events.push({ id: makeId('ev'), eventType: 'SESSION_CLOSED', entityType: 'SESSION', label: 'Clôture de session', details: cur.closeNote || 'Clôture agent', timestamp: now });
  res.json(stripSessionInternal(cur));
});

// Notifications, Audits, Backups, Data Exchange
app.get('/api/notifications', (_req, res) => res.json(state.notifications));
app.get('/api/audits', (req, res) => res.json(paginate(state.audits, req.query.page, req.query.pageSize || req.query.size || 20)));
app.get('/api/admin/backups', (_req, res) => res.json(state.backups));
app.post('/api/admin/backups', (req, res) => {
  const bkp = {
    id: makeId('bkp'),
    label: req.body?.label || `Snapshot ${new Date().toLocaleString('fr-FR')}`,
    createdAt: nowIso(),
    type: 'FULL_SNAPSHOT',
    sizeBytes: 48200 + state.products.length * 1024,
    counts: { products: state.products.length, categories: state.categories.length, customers: state.customers.length, suppliers: state.suppliers.length, invoices: state.invoices.length },
  };
  state.backups.unshift(bkp);
  res.status(201).json(bkp);
});
app.get('/api/data-exchange/history', (_req, res) => res.json(state.exchangeHistory));
app.get('/api/reports/preview', (_req, res) => res.json({ generatedAt: nowIso(), summary: buildDashboardData().dashboard.statistics, rows: state.invoices }));

// Safe fallback for any secondary /api/* endpoints
app.use('/api', (req, res) => {
  if (req.method === 'GET') {
    if (req.path.includes('inbox') || req.path.includes('recent') || req.path.includes('list') || req.path.includes('paged')) {
      return res.json(paginate([], 0, 20));
    }
    return res.json({ content: [], items: [], totalElements: 0, totalPages: 1, page: 0, pageSize: 20, hasNext: false, hasPrevious: false });
  }
  return res.json({ ok: true, previewMode: PREVIEW_MODE });
});

// ---------------------------------------------------------------------------
// Static Angular SPA Serving
// ---------------------------------------------------------------------------
const indexHtmlPath = path.join(DIST_DIR, 'index.html');
app.use(express.static(DIST_DIR, { maxAge: '1h', index: false }));
app.get('*', (_req, res) => {
  if (fs.existsSync(indexHtmlPath)) {
    return res.sendFile(indexHtmlPath);
  }
  return res.status(503).send('<h1>Build not found</h1><p>Run <code>npm run build</code> and refresh.</p>');
});

app.listen(PORT, HOST, () => {
  console.log(`Stock Manager Processor Lite preview server listening on http://${HOST}:${PORT} (previewMode=${PREVIEW_MODE})`);
});
