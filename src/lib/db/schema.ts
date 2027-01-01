import {
  pgTable,
  text,
  integer,
  smallint,
  real,
  doublePrecision,
  numeric,
  boolean,
  index,
  uniqueIndex,
  timestamp,
  date,
  time,
  check,
  jsonb,
  foreignKey,
  primaryKey,
  unique,
  type PgTableExtraConfigValue,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { ClinicalFormTemplateSchema, ClinicalFormAnswers } from '@/lib/clinical/types';
import type { FieldServiceAssetCategory, FieldServiceAssetStatus } from '@/lib/workspaces/field-service/assets';
import type {
  InvoiceLineType,
  InvoiceUnitCode,
  InvoiceSectionKind,
  InvoiceSubtype,
  DepositMode,
  InvoiceStatus,
} from '@/lib/data/interfaces';

/**
 * Schéma PostgreSQL unique.
 *
 * L'ancienne version basculait dynamiquement entre `sqlite-core` et `pg-core`
 * selon `DATABASE_URL`, avec un `as any` sur chaque helper. Le typage était
 * donc mensonger là où il aurait été le plus utile, et certaines API
 * divergeaient à l'exécution (`result.changes` n'existe pas côté PostgreSQL —
 * anomalies MS-011 et MS-021).
 *
 * PostgreSQL est désormais utilisé dans tous les environnements. Pour le
 * développement local : `docker run -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:16`.
 */

import { customType } from 'drizzle-orm/pg-core';

export const moneyNumeric = customType<{ data: number; driverData: string }>({
  dataType() {
    return 'numeric(14,2)';
  },
  fromDriver(value: string): number {
    return Number(value);
  },
  toDriver(value: number): string {
    return value.toString();
  },
});

export const quantityNumeric = customType<{ data: number; driverData: string }>({
  dataType() {
    return 'numeric(14,3)';
  },
  fromDriver(value: string): number {
    return Number(value);
  },
  toDriver(value: number): string {
    return value.toString();
  },
});

/** Helper : conserve la signature `integer(name, { mode: 'boolean' })`. */
const sqliteTable = pgTable;

export type InvoicePaymentMethod = 'transfer' | 'check' | 'cash' | 'card' | 'direct_debit' | 'other' | 'stripe';

// Users
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  password: text('password'),
  accountClosedAt: timestamp('account_closed_at', { withTimezone: true }),
  name: text('name'),
  profileType: text('profile_type').notNull(), // 'client' | 'professional'
  organizationId: text('organization_id'),
  onboardingCompleted: boolean('onboarding_completed').default(false),
  onboardingStep: integer('onboarding_step').default(0),
  subscriptionTier: text('subscription_tier').default('free'),
  subscriptionStatus: text('subscription_status').default('inactive'),
  // Colonne écrite par le webhook Stripe : elle était référencée par le code
  // mais absente du schéma (dérive constatée à l'audit).
  stripeCustomerId: text('stripe_customer_id'),
  legalEntityId: text('legal_entity_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('users_organization_id_idx').on(t.organizationId),
  uniqueIndex('users_id_org_unique').on(t.id, t.organizationId)
]);

// Organizations
export const organizations = sqliteTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  slug: text('slug').unique(),
  sector: text('sector'),
  profileType: text('profile_type').default('professional'),
  isPublic: boolean('is_public').default(false),
  description: text('description'),
  logo: text('logo'),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  country: text('country'),
  phone: text('phone'),
  legalNotice: text('legal_notice'),
  paymentTerms: text('payment_terms'),
  bankDetails: text('bank_details'),
  // Identité légale et banque (0022) : reprises sur les factures et devis.
  legalForm: text('legal_form'),
  siret: text('siret'),
  vatNumber: text('vat_number'),
  vatExempt: boolean('vat_exempt').notNull().default(false),
  iban: text('iban'),
  bic: text('bic'),
  // Colonnes référencées par Stripe Connect et la facturation, jusqu'ici
  // absentes du schéma (dérive constatée à l'audit).
  email: text('email'),
  currency: text('currency').default('EUR'),
  industry: text('industry'),
  secondarySkills: text('secondary_skills'),
  stripeAccountId: text('stripe_account_id'),
  stripeAccountStatus: text('stripe_account_status'),
  profession: text('profession'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  check('organizations_sector_profession_check', sql`(
    (${t.sector} = 'health' AND ${t.profession} IN ('physiotherapist', 'osteopath', 'speech_therapist', 'podiatrist', 'occupational_therapist', 'psychomotor_therapist', 'dietitian', 'psychologist', 'sport_coach', 'nutritionist', 'wellness_massage', 'naturopath', 'sophrologist', 'reflexologist', 'beautician'))
    OR
    (${t.sector} IN ('field_services', 'artisan') AND ${t.profession} IN (
      'mason', 'plumber', 'electrician', 'heating_technician', 'hvac_technician',
      'roofer', 'carpenter', 'joiner', 'painter', 'plasterer', 'insulation_specialist',
      'tiler', 'earthworks_contractor', 'facade_specialist', 'locksmith', 'glazier',
      'sanitation_specialist', 'renovation_contractor', 'pool_specialist', 'architect',
      'construction_project_manager', 'engineering_office', 'quantity_surveyor',
      'maintenance_technician', 'technical_installer', 'auto_mechanic',
      'auto_body_repairer', 'auto_service_center', 'phone_repairer',
      'computer_repairer', 'appliance_repairer', 'electronics_repairer',
      'landscaper', 'custom_manufacturer', 'artisan_retailer',
      'technical_service_provider'
    ))
    OR
    (${t.sector} = 'freelance' AND ${t.profession} IN (
      'lawyer', 'legal_advisor', 'notary', 'bailiff', 'accountant', 'wealth_advisor',
      'insurance_broker', 'real_estate_agent', 'business_consultant', 'it_consultant', 'hr_consultant', 'virtual_assistant',
      'web_developer', 'graphic_designer', 'photographer', 'videographer', 'community_manager', 'copywriter',
      'translator', 'architect_interior', 'musician', 'dj', 'event_planner', 'entertainer',
      'artist', 'trainer', 'private_tutor', 'business_coach', 'music_teacher', 'home_cleaning',
      'home_help', 'childcare', 'pet_care', 'concierge'
    ))
    OR
    (${t.profession} IS NULL)
  ) AND NOT (${t.sector} IS NULL AND ${t.profession} IS NOT NULL)`),
]);

// Clients
export const clients = sqliteTable('clients', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  userId: text('user_id'), // Lien avec l'utilisateur marketplace (facultatif)
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  zipCode: text('zip_code'),
  country: text('country'),
  website: text('website'),
  industry: text('industry'),
  customIndustry: text('custom_industry'),
  contactFirstName: text('contact_first_name'),
  contactLastName: text('contact_last_name'),
  contactEmail: text('contact_email'),
  contactPhone: text('contact_phone'),
  contactPosition: text('contact_position'),
  company: text('company'),
  notes: text('notes'),
  legalEntityId: text('legal_entity_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('clients_organization_id_idx').on(t.organizationId),
  index('clients_user_id_idx').on(t.userId),
  uniqueIndex('clients_id_org_unique').on(t.id, t.organizationId)
]);

// Contacts
export const contacts = sqliteTable('contacts', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  clientId: text('client_id').notNull(),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  position: text('position').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('contacts_organization_id_idx').on(t.organizationId),
  index('contacts_client_id_idx').on(t.clientId)
]);

// Deals
export const deals = sqliteTable('deals', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  clientId: text('client_id').notNull(),
  name: text('name').notNull(),
  value: moneyNumeric('value').notNull(),
  status: text('status').notNull(), // 'prospect' | 'qualification' | 'negotiation' | 'proposal' | 'won' | 'lost'
  expectedCloseDate: text('expected_close_date').notNull(),
  description: text('description'),
  signature: text('signature'), 
  signedAt: text('signed_at'),
  signatureToken: text('signature_token'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('deals_organization_id_idx').on(t.organizationId),
  index('deals_client_id_idx').on(t.clientId),
  uniqueIndex('deals_id_org_unique').on(t.id, t.organizationId),
]);

// Products
export const products = sqliteTable('products', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  unitPrice: moneyNumeric('unit_price').notNull(),
  taxRate: moneyNumeric('tax_rate').default(20),
  type: text('type').default('service'), // 'product' | 'service'
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('products_organization_id_idx').on(t.organizationId)
]);

// Field Service Sites (moved before invoices to allow composite FK referencing)
export const fieldServiceSites = sqliteTable('field_service_sites', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(),
  label: text('label').notNull(),
  addressLine1: text('address_line1').notNull(),
  addressLine2: text('address_line2'),
  postalCode: text('postal_code').notNull(),
  city: text('city').notNull(),
  country: text('country').notNull().default('FR'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  accessInstructions: text('access_instructions'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_sites_id_org_client_unique').on(t.id, t.organizationId, t.clientId),
  index('field_service_sites_org_client_idx').on(t.organizationId, t.clientId),
  index('field_service_sites_org_active_idx').on(t.organizationId, t.isActive),
  index('field_service_sites_org_city_idx').on(t.organizationId, t.city),
  check('field_service_sites_label_check', sql`char_length(trim(${t.label})) >= 1 AND char_length(trim(${t.label})) <= 160`),
  check('field_service_sites_latitude_check', sql`${t.latitude} IS NULL OR (${t.latitude} >= -90 AND ${t.latitude} <= 90)`),
  check('field_service_sites_longitude_check', sql`${t.longitude} IS NULL OR (${t.longitude} >= -180 AND ${t.longitude} <= 180)`),
  check('field_service_sites_country_check', sql`${t.country} = UPPER(${t.country}) AND char_length(${t.country}) = 2`),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'field_service_sites_client_fk'
  })
]);

// Invoices (Quotes & Invoices)
export const invoices = sqliteTable('invoices', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(), // Pointers to CRM clients.id
  recipientUserId: text('recipient_user_id'), // Pointers to users.id for marketplace access
  type: text('type').notNull(), // 'invoice' | 'quote'
  number: text('number').notNull(),
  date: text('date').notNull(),
  dueDate: text('due_date'),
  paidAt: text('paid_at'),
  paymentLink: text('payment_link'),
  stripePaymentIntentId: text('stripe_payment_intent_id'),
  paymentIntentId: text('payment_intent_id'),
  requestId: text('request_id'),
  professionalId: text('professional_id'),
  message: text('message'),
  status: text('status').$type<InvoiceStatus>().notNull(),
  totalHT: moneyNumeric('total_ht').notNull(),
  taxAmount: moneyNumeric('tax_amount').notNull(),
  totalTTC: moneyNumeric('total_ttc').notNull(),
  signature: text('signature'), // serialized
  signatureDate: text('signature_date'),
  signatureIp: text('signature_ip'),
  signedAt: text('signed_at'),
  legalEntityId: text('legal_entity_id'),
  supplierCountry: text('supplier_country'),
  supplierVatId: text('supplier_vat_id'),
  customerCountry: text('customer_country'),
  customerVatId: text('customer_vat_id'),
  customerType: text('customer_type'),
  vatTreatment: text('vat_treatment'),
  vatRate: moneyNumeric('vat_rate'),
  vatExemptionCode: text('vat_exemption_code'),
  reverseCharge: boolean('reverse_charge').default(false),
  einvoiceRequired: boolean('einvoice_required').default(false),
  einvoiceFormat: text('einvoice_format'),
  einvoiceProfile: text('einvoice_profile'),
  einvoiceNetwork: text('einvoice_network'),
  structuredInvoiceHash: text('structured_invoice_hash'),
  structuredInvoicePath: text('structured_invoice_path'),
  pdfHash: text('pdf_hash'),
  pdfPath: text('pdf_path'),
  lockedAt: text('locked_at'),
  lockedBy: text('locked_by'),
  retentionUntil: text('retention_until'),
  deliveryStatus: text('delivery_status'),
  deliveryChannel: text('delivery_channel'),
  deliveryTrackingId: text('delivery_tracking_id'),
  deliveryResponse: text('delivery_response'),
  deliveryAttempts: integer('delivery_attempts').default(0),
  deliverySentAt: timestamp('delivery_sent_at'),
  deliveryLastAttemptAt: timestamp('delivery_last_attempt_at'),
  legalRuleVersion: text('legal_rule_version'),

  // Session 18 additions
  createdByUserId: text('created_by_user_id'),
  dealId: text('deal_id'),
  siteId: text('site_id'),
  workOrderId: text('work_order_id'),
  sourceQuoteId: text('source_quote_id'),
  title: text('title'),
  validUntil: text('valid_until'),
  acceptedAt: text('accepted_at'),
  acceptedByUserId: text('accepted_by_user_id'),
  rejectedAt: text('rejected_at'),
  rejectedByUserId: text('rejected_by_user_id'),
  revisionNumber: integer('revision_number').notNull().default(1),
  supersedesDocumentId: text('supersedes_document_id'),
  invoiceSubtype: text('invoice_subtype').$type<InvoiceSubtype>().notNull().default('standard'),
  depositMode: text('deposit_mode').$type<DepositMode>().notNull().default('none'),
  depositRate: moneyNumeric('deposit_rate'),
  depositFixedAmount: moneyNumeric('deposit_fixed_amount'),
  depositAmount: moneyNumeric('deposit_amount').notNull().default(0),
  prepaidAmount: moneyNumeric('prepaid_amount').notNull().default(0),
  amountDue: moneyNumeric('amount_due').notNull().default(0),
  // Mode de règlement saisi par le professionnel (0020), hors Stripe.
  paymentMethod: text('payment_method').$type<InvoicePaymentMethod>(),
  // Séance facturée (0028) : au plus une facture non annulée par rendez-vous.
  appointmentId: text('appointment_id'),

  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('invoices_organization_id_idx').on(t.organizationId),
  index('invoices_client_id_idx').on(t.clientId),
  index('invoices_recipient_user_id_idx').on(t.recipientUserId),
  index('invoices_deal_id_idx').on(t.dealId),
  index('invoices_site_id_idx').on(t.siteId),
  index('invoices_work_order_id_idx').on(t.workOrderId),
  index('invoices_source_quote_id_idx').on(t.sourceQuoteId),
  index('invoices_status_idx').on(t.organizationId, t.status),
  uniqueIndex('invoices_org_number_unique').on(t.organizationId, t.number),
  uniqueIndex('invoices_id_org_unique').on(t.id, t.organizationId),
  uniqueIndex('invoices_id_org_client_unique').on(t.id, t.organizationId, t.clientId),
  uniqueIndex('invoices_appointment_unique').on(t.organizationId, t.appointmentId).where(sql`appointment_id IS NOT NULL AND status <> 'cancelled'`),
  check('invoices_subtype_check', sql`${t.invoiceSubtype} IN ('standard', 'deposit', 'final')`),
  check('invoices_deposit_mode_check', sql`${t.depositMode} IN ('none', 'percentage', 'fixed')`),
  check('invoices_deposit_rate_check', sql`${t.depositRate} IS NULL OR (${t.depositRate} >= 0 AND ${t.depositRate} <= 100)`),
  check('invoices_deposit_fixed_amount_check', sql`${t.depositFixedAmount} IS NULL OR ${t.depositFixedAmount} >= 0`),
  check('invoices_deposit_amount_check', sql`${t.depositAmount} >= 0`),
  check('invoices_prepaid_amount_check', sql`${t.prepaidAmount} >= 0`),
  check('invoices_amount_due_check', sql`${t.amountDue} >= 0`),
  check('invoices_payment_method_check', sql`${t.paymentMethod} IS NULL OR ${t.paymentMethod} IN ('transfer', 'check', 'cash', 'card', 'direct_debit', 'other', 'stripe')`),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'invoices_client_fk',
  }),
  foreignKey({
    columns: [t.dealId, t.organizationId],
    foreignColumns: [deals.id, deals.organizationId],
    name: 'invoices_deal_fk',
  }),
  foreignKey({
    columns: [t.siteId, t.organizationId, t.clientId],
    foreignColumns: [fieldServiceSites.id, fieldServiceSites.organizationId, fieldServiceSites.clientId],
    name: 'invoices_site_fk',
  }),
  foreignKey({
    columns: [t.sourceQuoteId, t.organizationId],
    foreignColumns: [t.id, t.organizationId],
    name: 'invoices_source_quote_fk',
  }),
  foreignKey({
    columns: [t.supersedesDocumentId, t.organizationId],
    foreignColumns: [t.id, t.organizationId],
    name: 'invoices_supersedes_fk',
  }),
  foreignKey({
    columns: [t.appointmentId, t.organizationId],
    foreignColumns: [appointments.id, appointments.organizationId],
    name: 'invoices_appointment_fk',
  }).onDelete('set null'),
]);

// Invoice Sections (Lots, Tranches, Sections, Options, Variants)
export const invoiceSections = sqliteTable('invoice_sections', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  invoiceId: text('invoice_id').notNull(),
  parentSectionId: text('parent_section_id'),
  kind: text('kind').$type<InvoiceSectionKind>().notNull().default('section'), // 'lot' | 'tranche' | 'section' | 'option' | 'variant'
  title: text('title').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
  isOptional: boolean('is_optional').notNull().default(false),
  optionGroupKey: text('option_group_key'),
  isSelected: boolean('is_selected').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('invoice_sections_id_org_unique').on(t.id, t.organizationId),
  uniqueIndex('invoice_sections_id_org_inv_unique').on(t.id, t.organizationId, t.invoiceId),
  index('invoice_sections_org_inv_idx').on(t.organizationId, t.invoiceId),
  index('invoice_sections_org_pos_idx').on(t.organizationId, t.position),
  check('invoice_sections_kind_check', sql`${t.kind} IN ('lot', 'tranche', 'section', 'option', 'variant')`),
  foreignKey({
    columns: [t.invoiceId, t.organizationId],
    foreignColumns: [invoices.id, invoices.organizationId],
    name: 'invoice_sections_invoice_fk'
  }).onDelete('cascade'),
  foreignKey({
    columns: [t.parentSectionId, t.organizationId, t.invoiceId],
    foreignColumns: [t.id, t.organizationId, t.invoiceId],
    name: 'invoice_sections_parent_fk'
  }).onDelete('cascade'),
]);

// Invoice Lines
export const invoiceLines = sqliteTable('invoice_lines', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  invoiceId: text('invoice_id').notNull(),
  sectionId: text('section_id'),
  sourceLineId: text('source_line_id'),
  productId: text('product_id'),
  description: text('description').notNull(),
  lineType: text('line_type').$type<InvoiceLineType>().notNull().default('service'), // 'service' | 'labor' | 'material' | 'equipment' | 'travel' | 'subcontracting' | 'other'
  unitCode: text('unit_code').$type<InvoiceUnitCode>().notNull().default('unit'), // 'unit' | 'hour' | 'day' | 'meter' | 'linear_meter' | 'square_meter' | 'cubic_meter' | 'kilogram' | 'liter' | 'package' | 'fixed_price'
  position: integer('position').notNull().default(0),
  quantity: quantityNumeric('quantity').notNull(),
  unitPrice: moneyNumeric('unit_price').notNull(),
  discountRate: moneyNumeric('discount_rate').notNull().default(0),
  unitCost: moneyNumeric('unit_cost'),
  taxRate: moneyNumeric('tax_rate').notNull(),
  taxAmount: moneyNumeric('tax_amount').notNull().default(0),
  totalHT: moneyNumeric('total_ht').notNull(),
  totalTTC: moneyNumeric('total_ttc').notNull(),
}, (t) => [
  uniqueIndex('invoice_lines_id_org_unique').on(t.id, t.organizationId),
  index('invoice_lines_invoice_id_idx').on(t.invoiceId),
  index('invoice_lines_org_inv_idx').on(t.organizationId, t.invoiceId),
  index('invoice_lines_org_section_idx').on(t.organizationId, t.sectionId),
  check('invoice_lines_quantity_check', sql`${t.quantity} > 0`),
  check('invoice_lines_unit_price_check', sql`${t.unitPrice} >= 0`),
  check('invoice_lines_tax_rate_check', sql`${t.taxRate} >= 0 AND ${t.taxRate} <= 100`),
  check('invoice_lines_discount_rate_check', sql`${t.discountRate} >= 0 AND ${t.discountRate} <= 100`),
  check('invoice_lines_line_type_check', sql`${t.lineType} IN ('service', 'labor', 'material', 'equipment', 'travel', 'subcontracting', 'other')`),
  foreignKey({
    columns: [t.invoiceId, t.organizationId],
    foreignColumns: [invoices.id, invoices.organizationId],
    name: 'invoice_lines_invoice_fk'
  }).onDelete('cascade'),
  foreignKey({
    columns: [t.sectionId, t.organizationId, t.invoiceId],
    foreignColumns: [invoiceSections.id, invoiceSections.organizationId, invoiceSections.invoiceId],
    name: 'invoice_lines_section_fk'
  }).onDelete('set null'),
  foreignKey({
    columns: [t.sourceLineId, t.organizationId],
    foreignColumns: [t.id, t.organizationId],
    name: 'invoice_lines_source_line_fk'
  }),
]);

// Billing Document Sequences (Atomic sequential numbering per organization, type, and year)
export const billingDocumentSequences = sqliteTable('billing_document_sequences', {
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  documentType: text('document_type').notNull(), // 'invoice' | 'quote'
  year: integer('year').notNull(),
  lastSequence: integer('last_sequence').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('billing_sequences_pk').on(t.organizationId, t.documentType, t.year),
  check('billing_document_sequences_type_check', sql`${t.documentType} IN ('invoice', 'quote')`),
  check('billing_document_sequences_seq_check', sql`${t.lastSequence} >= 0`),
]);

// Tasks
export const tasks = sqliteTable('tasks', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull(),
  entityType: text('entity_type'),
  entityId: text('entity_id'),
  title: text('title').notNull(),
  description: text('description'),
  dueDate: text('due_date'),
  status: text('status').notNull(), // 'pending' | 'in_progress' | 'completed' | 'cancelled'
  priority: text('priority').default('medium'), // 'low' | 'medium' | 'high'
  assignedTo: text('assigned_to'),
  // Rendez-vous répétés (0031) : même identifiant pour toute la série.
  seriesId: text('series_id'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('tasks_organization_id_idx').on(t.organizationId),
  index('tasks_series_idx').on(t.organizationId, t.seriesId).where(sql`series_id IS NOT NULL`),
]);

// Requests (Marketplace)
export const requests = sqliteTable('requests', {
  id: text('id').primaryKey(),
  clientId: text('client_id').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  location: text('location'),
  budget: text('budget'),
  deadline: text('deadline'),
  status: text('status').default('open'), // 'open' | 'in_progress' | 'completed' | 'cancelled'
  visibility: text('visibility').default('public'), // 'public' | 'private'
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('requests_client_id_idx').on(t.clientId)
]);

// Messages
export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  senderId: text('sender_id').notNull(),
  receiverId: text('receiver_id').notNull(),
  content: text('content').notNull(),
  isRead: boolean('is_read').default(false),
  requestId: text('request_id'),
  patientId: text('patient_id'),
  organizationId: text('organization_id').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('messages_sender_id_idx').on(t.senderId),
  index('messages_receiver_id_idx').on(t.receiverId),
  index('messages_request_id_idx').on(t.requestId),
  index('messages_patient_id_idx').on(t.patientId),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'messages_patient_fk'
  })
]);

// Message Templates
export const messageTemplates = sqliteTable('message_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  body: text('body').notNull(),
  type: text('type').notNull(), // 'email' | 'sms'
  organizationId: text('organization_id').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, (t) => [
  index('message_templates_organization_id_idx').on(t.organizationId)
]);

// ---------------------------------------------------------------------------
// Registre des événements Stripe traités (idempotence du webhook — MS-014)
// ---------------------------------------------------------------------------
export const stripeEvents = sqliteTable('stripe_events', {
  id: text('id').primaryKey(), // event.id fourni par Stripe
  type: text('type').notNull(),
  processedAt: text('processed_at').notNull(),
});

// Provider credentials never replace stable application foreign keys.
export const userIdentities = pgTable('user_identities', {
  appUserId: text('app_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  provider: text('provider').notNull(),
  providerUserId: text('provider_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull(),
  linkageMethod: text('linkage_method').notNull(),
}, table => [
  primaryKey({ columns: [table.provider,table.providerUserId] }),
  unique('user_identities_app_user_id_provider_key').on(table.appUserId,table.provider),
  check('user_identities_provider_check',sql`${table.provider} IN ('neon','supabase')`),
  check('user_identities_linkage_method_check',sql`${table.linkageMethod} IN ('provider_signup','verified_reenrollment','source_import','synthetic_fixture')`),
]);
export const identityReenrollments = pgTable('identity_reenrollments', {
  appUserId: text('app_user_id').primaryKey().references(() => users.id, { onDelete: 'restrict' }),
  verifiedSourceEmail: text('verified_source_email').notNull().unique(),
  sourceProviderUserId: text('source_provider_user_id'),
  importedAt: timestamp('imported_at', { withTimezone: true }).notNull().defaultNow(),
  claimedAt: timestamp('claimed_at', { withTimezone: true }),
});

// Legal Entities
export const legalEntities = sqliteTable('legal_entities', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  name: text('name').notNull(),
  legalForm: text('legal_form'),
  country: text('country').notNull(),
  establishmentCountry: text('establishment_country'),
  registrationNumber: text('registration_number'),
  vatNumber: text('vat_number'),
  vatScheme: text('vat_scheme'),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  phone: text('phone'),
  email: text('email'),
  website: text('website'),
  representative: text('representative'),
  isDefault: boolean('is_default').default(false),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Country Compliance Profiles
export const countryComplianceProfiles = sqliteTable('country_compliance_profiles', {
  id: text('id').primaryKey(),
  country: text('country').notNull(),
  version: text('version').notNull(),
  effectiveFrom: timestamp('effective_from').notNull(),
  vatStandard: moneyNumeric('vat_standard').notNull(),
  vatReduced: moneyNumeric('vat_reduced'),
  vatReduced2: moneyNumeric('vat_reduced_2'),
  vatReduced3: moneyNumeric('vat_reduced_3'),
  retentionYears: integer('retention_years').notNull(),
  einvoiceMandatory: boolean('einvoice_mandatory').default(false),
  einvoiceFormat: text('einvoice_format'),
  einvoiceNetwork: text('einvoice_network'),
  legalMentions: text('legal_mentions'),
  marketingRule: text('marketing_rule'),
  privacyAuthority: text('privacy_authority'),
  dpoThreshold: integer('dpo_threshold'),
  archivingRequirements: text('archiving_requirements'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Consent Events
export const consentEvents = sqliteTable('consent_events', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  organizationId: text('organization_id').references(() => organizations.id),
  consentType: text('consent_type').notNull(),
  consentValue: text('consent_value').notNull(),
  legalBasis: text('legal_basis'),
  source: text('source'),
  ip: text('ip'),
  userAgent: text('user_agent'),
  policyVersion: text('policy_version'),
  timestamp: timestamp('timestamp').defaultNow(),
});

// Data Subject Requests
export const dataSubjectRequests = sqliteTable('data_subject_requests', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  organizationId: text('organization_id').references(() => organizations.id),
  requestType: text('request_type').notNull(), // ACCESS, RECTIFICATION, ERASURE, PORTABILITY, OBJECTION
  status: text('status').notNull(), // RECEIVED, PROCESSING, COMPLETED, REJECTED
  requestDetails: text('request_details'),
  response: text('response'),
  deadline: timestamp('deadline'),
  receivedAt: timestamp('received_at').defaultNow(),
  completedAt: timestamp('completed_at'),
  processedBy: text('processed_by').references(() => users.id),
});

// Audit Logs
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  userId: text('user_id').references(() => users.id),
  organizationId: text('organization_id').references(() => organizations.id),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  oldValues: text('old_values'), // Should ideally be JSON but using text for SQLite compat
  newValues: text('new_values'),
  ip: text('ip'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Processing Activities (GDPR Register)
export const processingActivities = sqliteTable('processing_activities', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  name: text('name').notNull(),
  purpose: text('purpose').notNull(),
  dataCategories: text('data_categories'), // JSON array
  legalBasis: text('legal_basis'),
  retentionPeriod: text('retention_period'),
  dataSubjects: text('data_subjects'), // ex: 'clients', 'prospects', 'employees'
  transfers: text('transfers'), // pays tiers
  securityMeasures: text('security_measures'),
  responsible: text('responsible'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Breach Notifications (GDPR)
export const breachNotifications = sqliteTable('breach_notifications', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  title: text('title').notNull(),
  description: text('description').notNull(),
  discoveryDate: timestamp('discovery_date').notNull(),
  startDate: timestamp('start_date'),
  dataCategories: text('data_categories'),
  affectedIndividuals: integer('affected_individuals'),
  riskLevel: text('risk_level'), // 'low', 'medium', 'high'
  correctiveActions: text('corrective_actions'),
  notifiedAuthority: boolean('notified_authority').default(false),
  notificationDate: timestamp('notification_date'),
  notifiedIndividuals: boolean('notified_individuals').default(false),
  status: text('status').default('open'), // 'open', 'investigating', 'resolved'
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

// Retention Policies
export const retentionPolicies = sqliteTable('retention_policies', {
  id: text('id').primaryKey(),
  country: text('country').notNull(),
  years: integer('years').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow(),
});

// Archived Documents
export const archivedDocuments = sqliteTable('archived_documents', {
  id: text('id').primaryKey(),
  documentId: text('document_id').notNull(),
  documentType: text('document_type'), // 'invoice' | 'quote'
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  retentionDate: timestamp('retention_date').notNull(),
  archivedAt: timestamp('archived_at').defaultNow(),
  anonymized: boolean('anonymized').default(false),
  expirationStatus: text('expiration_status'), // 'pending', 'expired', 'anonymized'
  notes: text('notes'),
});

// ---------------------------------------------------------------------------
// PRACTICE STRUCTURE (Paramedical / Clinical)
// ---------------------------------------------------------------------------

// Practice Locations
export const practiceLocations = sqliteTable('practice_locations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  name: text('name').notNull(),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  country: text('country'),
  timezone: text('timezone').notNull(),
  phone: text('phone'),
  isPrimary: boolean('is_primary').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('practice_locations_organization_id_idx').on(t.organizationId),
  uniqueIndex('practice_locations_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('practice_locations_primary_active_idx')
    .on(t.organizationId)
    .where(sql`${t.isPrimary} = true AND ${t.isActive} = true`)
]);

// Practice Practitioners
export const practicePractitioners = sqliteTable('practice_practitioners', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  userId: text('user_id'),
  displayName: text('display_name').notNull(),
  profession: text('profession').notNull(),
  email: text('email'),
  phone: text('phone'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('practice_practitioners_organization_id_idx').on(t.organizationId),
  uniqueIndex('practice_practitioners_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('practice_practitioners_org_user_unique').on(t.organizationId, t.userId),
  check('practice_practitioners_profession_check', sql`${t.profession} IN ('physiotherapist', 'osteopath', 'speech_therapist', 'podiatrist', 'occupational_therapist', 'psychomotor_therapist', 'dietitian', 'psychologist', 'sport_coach', 'nutritionist', 'wellness_massage', 'naturopath', 'sophrologist', 'reflexologist', 'beautician')`),
  foreignKey({
    columns: [t.userId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'practice_practitioners_user_fk'
  })
]);

// Practitioner Locations (many-to-many)
export const practitionerLocations = sqliteTable('practitioner_locations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  practitionerId: text('practitioner_id').notNull(),
  locationId: text('location_id').notNull(),
  isPrimary: boolean('is_primary').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('practitioner_locations_org_practitioner_idx').on(t.organizationId, t.practitionerId),
  index('practitioner_locations_org_location_idx').on(t.organizationId, t.locationId),
  uniqueIndex('practitioner_locations_assignment_unique').on(t.organizationId, t.practitionerId, t.locationId),
  uniqueIndex('practitioner_locations_primary_active_idx')
    .on(t.organizationId, t.practitionerId)
    .where(sql`${t.isPrimary} = true AND ${t.isActive} = true`),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'practitioner_locations_practitioner_fk'
  }),
  foreignKey({
    columns: [t.locationId, t.organizationId],
    foreignColumns: [practiceLocations.id, practiceLocations.organizationId],
    name: 'practitioner_locations_location_fk'
  })
]);

// Practice Rooms
export const practiceRooms = sqliteTable('practice_rooms', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  locationId: text('location_id').notNull(),
  name: text('name').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('practice_rooms_organization_id_idx').on(t.organizationId),
  index('practice_rooms_location_id_idx').on(t.locationId),
  uniqueIndex('practice_rooms_location_name_unique').on(t.locationId, t.name),
  uniqueIndex('practice_rooms_org_location_id_unique').on(t.id, t.locationId, t.organizationId),
  foreignKey({
    columns: [t.locationId, t.organizationId],
    foreignColumns: [practiceLocations.id, practiceLocations.organizationId],
    name: 'practice_rooms_location_fk'
  })
]);

// Practice Resources
export const practiceResources = sqliteTable('practice_resources', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  locationId: text('location_id').notNull(),
  roomId: text('room_id'),
  name: text('name').notNull(),
  description: text('description'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('practice_resources_organization_id_idx').on(t.organizationId),
  index('practice_resources_location_id_idx').on(t.locationId),
  index('practice_resources_room_id_idx').on(t.roomId),
  foreignKey({
    columns: [t.locationId, t.organizationId],
    foreignColumns: [practiceLocations.id, practiceLocations.organizationId],
    name: 'practice_resources_location_fk'
  }),
  foreignKey({
    columns: [t.roomId, t.locationId, t.organizationId],
    foreignColumns: [practiceRooms.id, practiceRooms.locationId, practiceRooms.organizationId],
    name: 'practice_resources_room_fk'
  })
]);

// ---------------------------------------------------------------------------
// PATIENT REGISTRY (Paramedical / Identity & Representatives)
// ---------------------------------------------------------------------------

// Patient Profiles
export const patientProfiles = sqliteTable('patient_profiles', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  birthName: text('birth_name').notNull(),
  firstBirthName: text('first_birth_name').notNull(),
  birthFirstNames: text('birth_first_names'),
  usedName: text('used_name'),
  usedFirstName: text('used_first_name'),
  birthDate: date('birth_date').notNull(),
  sex: text('sex').notNull(),
  birthPlace: text('birth_place'),
  birthPlaceCode: text('birth_place_code'),
  birthCountry: text('birth_country'),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  country: text('country'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('patient_profiles_organization_id_idx').on(t.organizationId),
  uniqueIndex('patient_profiles_org_id_unique').on(t.id, t.organizationId),
  index('patient_profiles_org_birth_name_idx').on(t.organizationId, t.birthName),
  index('patient_profiles_org_birth_date_idx').on(t.organizationId, t.birthDate),
  check('patient_profiles_sex_check', sql`${t.sex} IN ('female', 'male', 'indeterminate', 'unknown')`),
]);

// Patient Representatives
export const patientRepresentatives = sqliteTable('patient_representatives', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  firstName: text('first_name').notNull(),
  lastName: text('last_name').notNull(),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  postalCode: text('postal_code'),
  country: text('country'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('patient_representatives_organization_id_idx').on(t.organizationId),
  uniqueIndex('patient_representatives_org_id_unique').on(t.id, t.organizationId),
]);

// Patient Representative Links (many-to-many with roles/metadata)
export const patientRepresentativeLinks = sqliteTable('patient_representative_links', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  representativeId: text('representative_id').notNull(),
  relationship: text('relationship').notNull(),
  isLegalRepresentative: boolean('is_legal_representative').notNull().default(false),
  isPrimaryContact: boolean('is_primary_contact').notNull().default(false),
  isEmergencyContact: boolean('is_emergency_contact').notNull().default(false),
  isBillingContact: boolean('is_billing_contact').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('patient_rep_links_org_patient_idx').on(t.organizationId, t.patientId),
  index('patient_rep_links_org_representative_idx').on(t.organizationId, t.representativeId),
  uniqueIndex('patient_rep_links_assignment_unique').on(t.organizationId, t.patientId, t.representativeId),
  uniqueIndex('patient_rep_links_primary_active_idx')
    .on(t.organizationId, t.patientId)
    .where(sql`${t.isPrimaryContact} = true AND ${t.isActive} = true`),
  check('patient_rep_links_relationship_check', sql`${t.relationship} IN ('parent', 'legal_guardian', 'spouse_partner', 'adult_child', 'sibling', 'caregiver', 'other')`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'patient_rep_links_patient_fk'
  }),
  foreignKey({
    columns: [t.representativeId, t.organizationId],
    foreignColumns: [patientRepresentatives.id, patientRepresentatives.organizationId],
    name: 'patient_rep_links_representative_fk'
  })
]);

// ---------------------------------------------------------------------------
// RBAC Roles
// ---------------------------------------------------------------------------

export const roles = sqliteTable('roles', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(), // 'admin', 'manager', 'user', 'viewer'
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const permissions = sqliteTable('permissions', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(), // 'clients:read', 'clients:write', etc.
  description: text('description'),
  resource: text('resource').notNull(), // 'clients', 'invoices', 'deals', etc.
  action: text('action').notNull(), // 'read', 'write', 'delete', 'manage'
});

export const rolePermissions = sqliteTable('role_permissions', {
  id: text('id').primaryKey(),
  roleId: text('role_id').notNull().references(() => roles.id),
  permissionId: text('permission_id').notNull().references(() => permissions.id),
});

export const userRoles = sqliteTable('user_roles', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  roleId: text('role_id').notNull().references(() => roles.id),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
});

// ---------------------------------------------------------------------------
// PARAMEDICAL SCHEDULING FOUNDATION (Session 09)
// ---------------------------------------------------------------------------

// Appointment Types
export const appointmentTypes = sqliteTable('appointment_types', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  name: text('name').notNull(),
  description: text('description'),
  durationMinutes: integer('duration_minutes').notNull(),
  bufferBeforeMinutes: integer('buffer_before_minutes').notNull().default(0),
  bufferAfterMinutes: integer('buffer_after_minutes').notNull().default(0),
  slotStepMinutes: integer('slot_step_minutes').notNull().default(15),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('appointment_types_organization_id_idx').on(t.organizationId),
  uniqueIndex('appointment_types_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('appointment_types_org_name_unique').on(t.organizationId, t.name),
  check('appointment_types_duration_check', sql`${t.durationMinutes} >= 5 AND ${t.durationMinutes} <= 480`),
  check('appointment_types_buffer_before_check', sql`${t.bufferBeforeMinutes} >= 0 AND ${t.bufferBeforeMinutes} <= 240`),
  check('appointment_types_buffer_after_check', sql`${t.bufferAfterMinutes} >= 0 AND ${t.bufferAfterMinutes} <= 240`),
  check('appointment_types_slot_step_check', sql`${t.slotStepMinutes} >= 5 AND ${t.slotStepMinutes} <= 120`),
]);

// Practitioner Availability Rules
export const practitionerAvailabilityRules = sqliteTable('practitioner_availability_rules', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  practitionerId: text('practitioner_id').notNull(),
  locationId: text('location_id').notNull(),
  weekday: integer('weekday').notNull(),
  startTime: time('start_time').notNull(),
  endTime: time('end_time').notNull(),
  validFrom: date('valid_from').notNull(),
  validUntil: date('valid_until'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('availability_rules_org_practitioner_idx').on(t.organizationId, t.practitionerId),
  index('availability_rules_org_location_idx').on(t.organizationId, t.locationId),
  index('availability_rules_lookup_idx').on(t.organizationId, t.practitionerId, t.locationId, t.weekday),
  uniqueIndex('availability_rules_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('availability_rules_unique_slot').on(t.organizationId, t.practitionerId, t.locationId, t.weekday, t.validFrom, t.startTime, t.endTime),
  check('availability_rules_weekday_check', sql`${t.weekday} BETWEEN 0 AND 6`),
  check('availability_rules_time_check', sql`${t.startTime} < ${t.endTime}`),
  check('availability_rules_valid_until_check', sql`${t.validUntil} IS NULL OR ${t.validUntil} >= ${t.validFrom}`),
  foreignKey({
    columns: [t.organizationId, t.practitionerId, t.locationId],
    foreignColumns: [practitionerLocations.organizationId, practitionerLocations.practitionerId, practitionerLocations.locationId],
    name: 'availability_rules_practitioner_location_fk'
  }),
]);

// Practitioner Availability Exceptions
export const practitionerAvailabilityExceptions = sqliteTable('practitioner_availability_exceptions', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  practitionerId: text('practitioner_id').notNull(),
  locationId: text('location_id').notNull(),
  localDate: date('local_date').notNull(),
  kind: text('kind').notNull(),
  startTime: time('start_time'),
  endTime: time('end_time'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('availability_exceptions_org_practitioner_date_idx').on(t.organizationId, t.practitionerId, t.localDate),
  index('availability_exceptions_org_location_date_idx').on(t.organizationId, t.locationId, t.localDate),
  uniqueIndex('availability_exceptions_org_id_unique').on(t.id, t.organizationId),
  check('availability_exceptions_kind_check', sql`${t.kind} IN ('open', 'closed')`),
  check('availability_exceptions_time_check', sql`(${t.startTime} IS NULL AND ${t.endTime} IS NULL) OR (${t.startTime} IS NOT NULL AND ${t.endTime} IS NOT NULL AND ${t.startTime} < ${t.endTime})`),
  foreignKey({
    columns: [t.organizationId, t.practitionerId, t.locationId],
    foreignColumns: [practitionerLocations.organizationId, practitionerLocations.practitionerId, practitionerLocations.locationId],
    name: 'availability_exceptions_practitioner_location_fk'
  }),
]);

// Appointments
export const appointments = sqliteTable('appointments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  appointmentTypeId: text('appointment_type_id').notNull(),
  locationId: text('location_id').notNull(),
  roomId: text('room_id'),
  createdByUserId: text('created_by_user_id').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  occupancyStartsAt: timestamp('occupancy_starts_at', { withTimezone: true }).notNull(),
  occupancyEndsAt: timestamp('occupancy_ends_at', { withTimezone: true }).notNull(),
  timezone: text('timezone').notNull(),
  status: text('status').notNull().default('scheduled'),
  cancellationReasonCode: text('cancellation_reason_code'),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  noShowAt: timestamp('no_show_at', { withTimezone: true }),
  // Séances répétées (0029) : même identifiant pour toute la série.
  seriesId: text('series_id'),
  // Forfait décompté par cette séance (0030).
  packageId: text('package_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t): PgTableExtraConfigValue[] => [
  index('appointments_organization_start_idx').on(t.organizationId, t.startsAt),
  index('appointments_practitioner_start_idx').on(t.organizationId, t.practitionerId, t.startsAt),
  index('appointments_patient_start_idx').on(t.organizationId, t.patientId, t.startsAt),
  index('appointments_location_start_idx').on(t.organizationId, t.locationId, t.startsAt),
  index('appointments_room_start_idx').on(t.organizationId, t.roomId, t.startsAt),
  index('appointments_series_idx').on(t.organizationId, t.seriesId, t.startsAt).where(sql`series_id IS NOT NULL`),
  index('appointments_package_idx').on(t.organizationId, t.packageId).where(sql`package_id IS NOT NULL`),
  uniqueIndex('appointments_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('appointments_id_org_patient_practitioner_unique').on(t.id, t.organizationId, t.patientId, t.practitionerId),
  check('appointments_status_check', sql`${t.status} IN ('scheduled', 'cancelled', 'no_show')`),
  check('appointments_cancellation_reason_check', sql`${t.cancellationReasonCode} IS NULL OR ${t.cancellationReasonCode} IN ('patient_request', 'practitioner_request', 'practice_unavailable', 'scheduling_error', 'duplicate', 'other')`),
  check('appointments_status_metadata_check', sql`(${t.status} = 'scheduled' AND ${t.cancellationReasonCode} IS NULL AND ${t.cancelledAt} IS NULL AND ${t.noShowAt} IS NULL) OR (${t.status} = 'cancelled' AND ${t.cancellationReasonCode} IS NOT NULL AND ${t.cancelledAt} IS NOT NULL AND ${t.noShowAt} IS NULL) OR (${t.status} = 'no_show' AND ${t.cancellationReasonCode} IS NULL AND ${t.cancelledAt} IS NULL AND ${t.noShowAt} IS NOT NULL)`),
  check('appointments_time_check', sql`${t.startsAt} < ${t.endsAt}`),
  check('appointments_occupancy_starts_check', sql`${t.occupancyStartsAt} <= ${t.startsAt}`),
  check('appointments_occupancy_ends_check', sql`${t.occupancyEndsAt} >= ${t.endsAt}`),
  check('appointments_occupancy_order_check', sql`${t.occupancyStartsAt} < ${t.occupancyEndsAt}`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'appointments_patient_fk'
  }),
  foreignKey({
    columns: [t.packageId, t.organizationId, t.patientId],
    foreignColumns: [sessionPackages.id, sessionPackages.organizationId, sessionPackages.patientId],
    name: 'appointments_package_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'appointments_practitioner_fk'
  }),
  foreignKey({
    columns: [t.appointmentTypeId, t.organizationId],
    foreignColumns: [appointmentTypes.id, appointmentTypes.organizationId],
    name: 'appointments_appointment_type_fk'
  }),
  foreignKey({
    columns: [t.locationId, t.organizationId],
    foreignColumns: [practiceLocations.id, practiceLocations.organizationId],
    name: 'appointments_location_fk'
  }),
  foreignKey({
    columns: [t.organizationId, t.practitionerId, t.locationId],
    foreignColumns: [practitionerLocations.organizationId, practitionerLocations.practitionerId, practitionerLocations.locationId],
    name: 'appointments_practitioner_location_fk'
  }),
  foreignKey({
    columns: [t.roomId, t.locationId, t.organizationId],
    foreignColumns: [practiceRooms.id, practiceRooms.locationId, practiceRooms.organizationId],
    name: 'appointments_room_fk'
  }),
  foreignKey({
    columns: [t.createdByUserId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'appointments_created_by_user_fk'
  }),
]);

// Appointment Waitlist Entries
export const appointmentWaitlistEntries = sqliteTable('appointment_waitlist_entries', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  appointmentTypeId: text('appointment_type_id').notNull(),
  locationId: text('location_id').notNull(),
  practitionerId: text('practitioner_id'),
  preferredDateFrom: date('preferred_date_from').notNull(),
  preferredDateUntil: date('preferred_date_until'),
  preferredStartTime: time('preferred_start_time'),
  preferredEndTime: time('preferred_end_time'),
  timezone: text('timezone').notNull(),
  status: text('status').notNull().default('waiting'),
  resolutionCode: text('resolution_code'),
  resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  resolvedAppointmentId: text('resolved_appointment_id'),
  createdByUserId: text('created_by_user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('waitlist_org_status_idx').on(t.organizationId, t.status),
  index('waitlist_patient_idx').on(t.organizationId, t.patientId),
  index('waitlist_practitioner_idx').on(t.organizationId, t.practitionerId),
  index('waitlist_match_idx').on(t.organizationId, t.locationId, t.appointmentTypeId, t.status, t.preferredDateFrom),
  uniqueIndex('appointment_waitlist_entries_org_id_unique').on(t.id, t.organizationId),
  check('waitlist_status_check', sql`${t.status} IN ('waiting', 'resolved')`),
  check('waitlist_resolution_code_check', sql`${t.resolutionCode} IS NULL OR ${t.resolutionCode} IN ('booked', 'withdrawn', 'not_needed', 'other')`),
  check('waitlist_date_check', sql`${t.preferredDateUntil} IS NULL OR ${t.preferredDateUntil} >= ${t.preferredDateFrom}`),
  check('waitlist_time_check', sql`(${t.preferredStartTime} IS NULL AND ${t.preferredEndTime} IS NULL) OR (${t.preferredStartTime} IS NOT NULL AND ${t.preferredEndTime} IS NOT NULL AND ${t.preferredStartTime} < ${t.preferredEndTime})`),
  check('waitlist_state_check', sql`(${t.status} = 'waiting' AND ${t.resolutionCode} IS NULL AND ${t.resolvedAt} IS NULL AND ${t.resolvedAppointmentId} IS NULL) OR (${t.status} = 'resolved' AND ${t.resolutionCode} = 'booked' AND ${t.resolvedAt} IS NOT NULL AND ${t.resolvedAppointmentId} IS NOT NULL) OR (${t.status} = 'resolved' AND ${t.resolutionCode} IN ('withdrawn', 'not_needed', 'other') AND ${t.resolvedAt} IS NOT NULL AND ${t.resolvedAppointmentId} IS NULL)`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'waitlist_patient_fk'
  }),
  foreignKey({
    columns: [t.appointmentTypeId, t.organizationId],
    foreignColumns: [appointmentTypes.id, appointmentTypes.organizationId],
    name: 'waitlist_appointment_type_fk'
  }),
  foreignKey({
    columns: [t.locationId, t.organizationId],
    foreignColumns: [practiceLocations.id, practiceLocations.organizationId],
    name: 'waitlist_location_fk'
  }),
  foreignKey({
    columns: [t.organizationId, t.practitionerId, t.locationId],
    foreignColumns: [practitionerLocations.organizationId, practitionerLocations.practitionerId, practitionerLocations.locationId],
    name: 'waitlist_practitioner_location_fk'
  }),
  foreignKey({
    columns: [t.resolvedAppointmentId, t.organizationId],
    foreignColumns: [appointments.id, appointments.organizationId],
    name: 'waitlist_resolved_appointment_fk'
  }),
  foreignKey({
    columns: [t.createdByUserId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'waitlist_created_by_user_fk'
  }),
]);

// Care Episodes
export const careEpisodes = sqliteTable('care_episodes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  title: text('title'),
  status: text('status').notNull().default('active'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('care_episodes_organization_patient_idx').on(t.organizationId, t.patientId),
  index('care_episodes_organization_practitioner_idx').on(t.organizationId, t.practitionerId),
  index('care_episodes_org_status_idx').on(t.organizationId, t.status),
  uniqueIndex('care_episodes_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('care_episodes_org_patient_practitioner_id_unique').on(t.id, t.organizationId, t.patientId, t.practitionerId),
  check('care_episodes_status_check', sql`${t.status} IN ('active', 'closed')`),
  check('care_episodes_status_metadata_check', sql`(${t.status} = 'active' AND ${t.closedAt} IS NULL) OR (${t.status} = 'closed' AND ${t.closedAt} IS NOT NULL)`),
  check('care_episodes_title_length_check', sql`${t.title} IS NULL OR (char_length(trim(${t.title})) >= 1 AND char_length(${t.title}) <= 160)`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'care_episodes_patient_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'care_episodes_practitioner_fk'
  }),
]);

// Clinical Encounters
export const clinicalEncounters = sqliteTable('clinical_encounters', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  careEpisodeId: text('care_episode_id').notNull(),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  appointmentId: text('appointment_id'),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_encounters_org_patient_occurred_idx').on(t.organizationId, t.patientId, t.occurredAt),
  index('clinical_encounters_org_practitioner_occurred_idx').on(t.organizationId, t.practitionerId, t.occurredAt),
  index('clinical_encounters_org_episode_idx').on(t.organizationId, t.careEpisodeId),
  index('clinical_encounters_org_appointment_idx').on(t.organizationId, t.appointmentId),
  uniqueIndex('clinical_encounters_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('clinical_encounters_org_patient_practitioner_id_unique').on(t.id, t.organizationId, t.patientId, t.practitionerId),
  uniqueIndex('clinical_encounters_id_org_episode_patient_practitioner_unique').on(t.id, t.organizationId, t.careEpisodeId, t.patientId, t.practitionerId),
  uniqueIndex('clinical_encounters_org_appointment_unique').on(t.organizationId, t.appointmentId).where(sql`appointment_id IS NOT NULL`),
  foreignKey({
    columns: [t.careEpisodeId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [careEpisodes.id, careEpisodes.organizationId, careEpisodes.patientId, careEpisodes.practitionerId],
    name: 'clinical_encounters_episode_fk'
  }),
  foreignKey({
    columns: [t.appointmentId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [appointments.id, appointments.organizationId, appointments.patientId, appointments.practitionerId],
    name: 'clinical_encounters_appointment_fk'
  }),
]);

// Clinical Notes
export const clinicalNotes = sqliteTable('clinical_notes', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  encounterId: text('encounter_id').notNull(),
  patientId: text('patient_id').notNull(),
  authorPractitionerId: text('author_practitioner_id').notNull(),
  content: text('content').notNull(),
  status: text('status').notNull().default('draft'),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_notes_org_patient_created_idx').on(t.organizationId, t.patientId, t.createdAt),
  index('clinical_notes_org_encounter_idx').on(t.organizationId, t.encounterId),
  index('clinical_notes_org_author_idx').on(t.organizationId, t.authorPractitionerId),
  uniqueIndex('clinical_notes_org_id_unique').on(t.id, t.organizationId),
  check('clinical_notes_status_check', sql`${t.status} IN ('draft', 'finalized')`),
  check('clinical_notes_status_metadata_check', sql`(${t.status} = 'draft' AND ${t.finalizedAt} IS NULL) OR (${t.status} = 'finalized' AND ${t.finalizedAt} IS NOT NULL)`),
  check('clinical_notes_content_length_check', sql`char_length(trim(${t.content})) >= 1 AND char_length(${t.content}) <= 50000`),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.patientId, t.authorPractitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_notes_encounter_fk'
  }),
]);

// Clinical Documents
export const clinicalDocuments = sqliteTable('clinical_documents', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  careEpisodeId: text('care_episode_id'),
  encounterId: text('encounter_id'),
  title: text('title').notNull(),
  category: text('category').notNull(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  storagePath: text('storage_path').notNull(),
  isArchived: boolean('is_archived').notNull().default(false),
  patientVisible: boolean('patient_visible').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_documents_org_patient_created_idx').on(t.organizationId, t.patientId, t.createdAt),
  index('clinical_documents_org_practitioner_created_idx').on(t.organizationId, t.practitionerId, t.createdAt),
  index('clinical_documents_org_episode_idx').on(t.organizationId, t.careEpisodeId),
  index('clinical_documents_org_encounter_idx').on(t.organizationId, t.encounterId),
  uniqueIndex('clinical_documents_org_id_unique').on(t.id, t.organizationId),
  check('clinical_documents_category_check', sql`${t.category} IN ('report', 'assessment', 'prescription', 'referral', 'result', 'consent', 'correspondence', 'administrative', 'other')`),
  check('clinical_documents_mime_type_check', sql`${t.mimeType} IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')`),
  check('clinical_documents_size_check', sql`${t.sizeBytes} > 0 AND ${t.sizeBytes} <= 10485760`),
  check('clinical_documents_title_check', sql`char_length(trim(${t.title})) >= 1 AND char_length(${t.title}) <= 200`),
  check('clinical_documents_file_name_check', sql`char_length(trim(${t.fileName})) >= 1 AND char_length(${t.fileName}) <= 255`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'clinical_documents_patient_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'clinical_documents_practitioner_fk'
  }),
  foreignKey({
    columns: [t.careEpisodeId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [careEpisodes.id, careEpisodes.organizationId, careEpisodes.patientId, careEpisodes.practitionerId],
    name: 'clinical_documents_episode_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_documents_encounter_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.careEpisodeId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.careEpisodeId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_documents_encounter_episode_fk'
  }),
]);

// Clinical Form Templates
export const clinicalFormTemplates = sqliteTable('clinical_form_templates', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  practitionerId: text('practitioner_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
  description: text('description'),
  schemaJson: jsonb('schema_json').$type<ClinicalFormTemplateSchema>().notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_form_templates_org_practitioner_idx').on(t.organizationId, t.practitionerId),
  uniqueIndex('clinical_form_templates_org_id_unique').on(t.id, t.organizationId),
  uniqueIndex('clinical_form_templates_org_practitioner_id_unique').on(t.id, t.organizationId, t.practitionerId),
  check('clinical_form_templates_kind_check', sql`${t.kind} IN ('assessment', 'questionnaire', 'intake', 'follow_up', 'outcome', 'other')`),
  check('clinical_form_templates_name_check', sql`char_length(trim(${t.name})) >= 1 AND char_length(${t.name}) <= 200`),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'clinical_form_templates_practitioner_fk'
  }),
]);

// Clinical Form Responses
export const clinicalFormResponses = sqliteTable('clinical_form_responses', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  templateId: text('template_id').notNull(),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  careEpisodeId: text('care_episode_id'),
  encounterId: text('encounter_id'),
  answersJson: jsonb('answers_json').$type<ClinicalFormAnswers>().notNull(),
  status: text('status').notNull().default('draft'),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_form_responses_org_patient_created_idx').on(t.organizationId, t.patientId, t.createdAt),
  index('clinical_form_responses_org_practitioner_created_idx').on(t.organizationId, t.practitionerId, t.createdAt),
  index('clinical_form_responses_org_template_idx').on(t.organizationId, t.templateId),
  index('clinical_form_responses_org_episode_idx').on(t.organizationId, t.careEpisodeId),
  index('clinical_form_responses_org_encounter_idx').on(t.organizationId, t.encounterId),
  uniqueIndex('clinical_form_responses_org_id_unique').on(t.id, t.organizationId),
  check('clinical_form_responses_status_check', sql`${t.status} IN ('draft', 'finalized')`),
  check('clinical_form_responses_status_metadata_check', sql`(${t.status} = 'draft' AND ${t.finalizedAt} IS NULL) OR (${t.status} = 'finalized' AND ${t.finalizedAt} IS NOT NULL)`),
  foreignKey({
    columns: [t.templateId, t.organizationId, t.practitionerId],
    foreignColumns: [clinicalFormTemplates.id, clinicalFormTemplates.organizationId, clinicalFormTemplates.practitionerId],
    name: 'clinical_form_responses_template_fk'
  }),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'clinical_form_responses_patient_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'clinical_form_responses_practitioner_fk'
  }),
  foreignKey({
    columns: [t.careEpisodeId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [careEpisodes.id, careEpisodes.organizationId, careEpisodes.patientId, careEpisodes.practitionerId],
    name: 'clinical_form_responses_episode_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_form_responses_encounter_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.careEpisodeId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.careEpisodeId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_form_responses_encounter_episode_fk'
  }),
]);

// Clinical Measurements
export const clinicalMeasurements = sqliteTable('clinical_measurements', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  careEpisodeId: text('care_episode_id'),
  encounterId: text('encounter_id'),
  code: text('code').notNull(),
  label: text('label').notNull(),
  valueNumeric: numeric('value_numeric'),
  valueText: text('value_text'),
  unit: text('unit'),
  observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('clinical_measurements_org_patient_observed_idx').on(t.organizationId, t.patientId, t.observedAt),
  index('clinical_measurements_org_practitioner_observed_idx').on(t.organizationId, t.practitionerId, t.observedAt),
  index('clinical_measurements_org_patient_code_idx').on(t.organizationId, t.patientId, t.code, t.observedAt),
  index('clinical_measurements_org_episode_idx').on(t.organizationId, t.careEpisodeId),
  index('clinical_measurements_org_encounter_idx').on(t.organizationId, t.encounterId),
  uniqueIndex('clinical_measurements_org_id_unique').on(t.id, t.organizationId),
  check('clinical_measurements_value_xor_check', sql`(${t.valueNumeric} IS NOT NULL AND ${t.valueText} IS NULL) OR (${t.valueNumeric} IS NULL AND ${t.valueText} IS NOT NULL)`),
  check('clinical_measurements_code_format_check', sql`${t.code} ~ '^[a-z0-9][a-z0-9_.-]{0,99}$'`),
  check('clinical_measurements_label_check', sql`char_length(trim(${t.label})) >= 1 AND char_length(${t.label}) <= 160`),
  check('clinical_measurements_unit_check', sql`${t.unit} IS NULL OR char_length(${t.unit}) <= 40`),
  check('clinical_measurements_value_text_check', sql`${t.valueText} IS NULL OR char_length(${t.valueText}) <= 500`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'clinical_measurements_patient_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'clinical_measurements_practitioner_fk'
  }),
  foreignKey({
    columns: [t.careEpisodeId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [careEpisodes.id, careEpisodes.organizationId, careEpisodes.patientId, careEpisodes.practitionerId],
    name: 'clinical_measurements_episode_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_measurements_encounter_fk'
  }),
  foreignKey({
    columns: [t.encounterId, t.organizationId, t.careEpisodeId, t.patientId, t.practitionerId],
    foreignColumns: [clinicalEncounters.id, clinicalEncounters.organizationId, clinicalEncounters.careEpisodeId, clinicalEncounters.patientId, clinicalEncounters.practitionerId],
    name: 'clinical_measurements_encounter_episode_fk'
  }),
]);

// ---------------------------------------------------------------------------
// SESSION 14 : PATIENT PORTAL ACCESS, QUESTIONNAIRES, BILLING & REMINDERS
// ---------------------------------------------------------------------------

// Patient Portal Access
export const patientPortalAccess = sqliteTable('patient_portal_access', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  userId: text('user_id').notNull().references(() => users.id),
  accessType: text('access_type').notNull(), // 'patient' | 'representative'
  representativeId: text('representative_id'),
  isActive: boolean('is_active').notNull().default(true),
  createdByUserId: text('created_by_user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('patient_portal_access_user_idx').on(t.userId),
  index('patient_portal_access_org_patient_idx').on(t.organizationId, t.patientId),
  uniqueIndex('patient_portal_access_org_patient_user_unique').on(t.organizationId, t.patientId, t.userId),
  check('patient_portal_access_type_check', sql`${t.accessType} IN ('patient', 'representative')`),
  check('patient_portal_access_type_representative_check', sql`(${t.accessType} = 'patient' AND ${t.representativeId} IS NULL) OR (${t.accessType} = 'representative' AND ${t.representativeId} IS NOT NULL)`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'patient_portal_access_patient_fk'
  }),
  foreignKey({
    columns: [t.representativeId, t.organizationId],
    foreignColumns: [patientRepresentatives.id, patientRepresentatives.organizationId],
    name: 'patient_portal_access_representative_fk'
  }),
  foreignKey({
    columns: [t.organizationId, t.patientId, t.representativeId],
    foreignColumns: [patientRepresentativeLinks.organizationId, patientRepresentativeLinks.patientId, patientRepresentativeLinks.representativeId],
    name: 'patient_portal_access_rep_link_fk'
  })
]);

// Patient Questionnaire Assignments
export const patientQuestionnaireAssignments = sqliteTable('patient_questionnaire_assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  practitionerId: text('practitioner_id').notNull(),
  templateId: text('template_id').notNull(),
  careEpisodeId: text('care_episode_id'),
  status: text('status').notNull().default('assigned'), // 'assigned' | 'submitted' | 'cancelled'
  answersJson: jsonb('answers_json').notNull().default('{}').$type<ClinicalFormAnswers>(),
  dueAt: timestamp('due_at', { withTimezone: true }),
  submittedAt: timestamp('submitted_at', { withTimezone: true }),
  clinicalResponseId: text('clinical_response_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('patient_questionnaires_org_patient_idx').on(t.organizationId, t.patientId),
  index('patient_questionnaires_org_practitioner_idx').on(t.organizationId, t.practitionerId),
  index('patient_questionnaires_org_status_idx').on(t.organizationId, t.status),
  uniqueIndex('patient_questionnaires_org_id_unique').on(t.id, t.organizationId),
  check('patient_questionnaires_status_check', sql`${t.status} IN ('assigned', 'submitted', 'cancelled')`),
  check('patient_questionnaires_submission_check', sql`(${t.status} = 'submitted' AND ${t.submittedAt} IS NOT NULL AND ${t.clinicalResponseId} IS NOT NULL) OR (${t.status} != 'submitted')`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'patient_questionnaires_patient_fk'
  }),
  foreignKey({
    columns: [t.practitionerId, t.organizationId],
    foreignColumns: [practicePractitioners.id, practicePractitioners.organizationId],
    name: 'patient_questionnaires_practitioner_fk'
  }),
  foreignKey({
    columns: [t.templateId, t.organizationId, t.practitionerId],
    foreignColumns: [clinicalFormTemplates.id, clinicalFormTemplates.organizationId, clinicalFormTemplates.practitionerId],
    name: 'patient_questionnaires_template_fk'
  }),
  foreignKey({
    columns: [t.careEpisodeId, t.organizationId, t.patientId, t.practitionerId],
    foreignColumns: [careEpisodes.id, careEpisodes.organizationId, careEpisodes.patientId, careEpisodes.practitionerId],
    name: 'patient_questionnaires_episode_fk'
  }),
  foreignKey({
    columns: [t.clinicalResponseId, t.organizationId],
    foreignColumns: [clinicalFormResponses.id, clinicalFormResponses.organizationId],
    name: 'patient_questionnaires_response_fk'
  })
]);

// Patient Billing Links
export const patientBillingLinks = sqliteTable('patient_billing_links', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  clientId: text('client_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('patient_billing_links_org_patient_unique').on(t.organizationId, t.patientId),
  index('patient_billing_links_org_client_idx').on(t.organizationId, t.clientId),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'patient_billing_links_patient_fk'
  }),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'patient_billing_links_client_fk'
  })
]);

// Forfaits et carnets de séances (0030). Le nombre utilisé se compte sur les rendez-vous.
export const sessionPackages = sqliteTable('session_packages', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  patientId: text('patient_id').notNull(),
  label: text('label').notNull(),
  totalSessions: integer('total_sessions').notNull(),
  alreadyUsed: integer('already_used').notNull().default(0),
  invoiceId: text('invoice_id'),
  status: text('status').$type<'active' | 'closed'>().notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('session_packages_org_patient_idx').on(t.organizationId, t.patientId),
  uniqueIndex('session_packages_id_org_patient_unique').on(t.id, t.organizationId, t.patientId),
  check('session_packages_label_check', sql`char_length(btrim(${t.label})) BETWEEN 1 AND 120`),
  check('session_packages_total_check', sql`${t.totalSessions} BETWEEN 1 AND 200`),
  check('session_packages_already_used_check', sql`${t.alreadyUsed} >= 0 AND ${t.alreadyUsed} < ${t.totalSessions}`),
  check('session_packages_status_check', sql`${t.status} IN ('active', 'closed')`),
  foreignKey({
    columns: [t.patientId, t.organizationId],
    foreignColumns: [patientProfiles.id, patientProfiles.organizationId],
    name: 'session_packages_patient_fk'
  }),
  foreignKey({
    columns: [t.invoiceId, t.organizationId],
    foreignColumns: [invoices.id, invoices.organizationId],
    name: 'session_packages_invoice_fk'
  }).onDelete('set null'),
]);

// Appointment Reminder Deliveries
export const appointmentReminderDeliveries = sqliteTable('appointment_reminder_deliveries', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  appointmentId: text('appointment_id').notNull(),
  channel: text('channel').notNull().default('email'),
  offsetMinutes: integer('offset_minutes').notNull(),
  recipientEmailHash: text('recipient_email_hash'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  status: text('status').notNull(), // 'pending' | 'sent' | 'failed'
  providerMessageId: text('provider_message_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('appointment_reminders_delivery_unique').on(t.appointmentId, t.channel, t.offsetMinutes),
  index('appointment_reminders_org_sent_idx').on(t.organizationId, t.sentAt),
  check('appointment_reminders_channel_check', sql`${t.channel} = 'email'`),
  check('appointment_reminders_status_check', sql`${t.status} IN ('pending', 'sent', 'failed')`),
  check('appointment_reminders_sent_at_check', sql`(${t.status} = 'sent' AND ${t.sentAt} IS NOT NULL) OR (${t.status} IN ('pending', 'failed') AND ${t.sentAt} IS NULL)`),
  foreignKey({
    columns: [t.appointmentId, t.organizationId],
    foreignColumns: [appointments.id, appointments.organizationId],
    name: 'appointment_reminders_appointment_fk'
  })
]);

// ============================================================================
// Field Service Operations Tables (Session 17 & Session 18)
// ============================================================================

// 1. Field Service Work Orders
export const fieldServiceWorkOrders = sqliteTable('field_service_work_orders', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(),
  siteId: text('site_id'),
  sourceQuoteId: text('source_quote_id'),
  createdByUserId: text('created_by_user_id').notNull(),
  reference: text('reference').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  workType: text('work_type').notNull().default('intervention'),
  status: text('status').notNull().default('draft'),
  priority: text('priority').notNull().default('medium'),
  scheduledStart: timestamp('scheduled_start', { withTimezone: true }),
  scheduledEnd: timestamp('scheduled_end', { withTimezone: true }),
  actualStart: timestamp('actual_start', { withTimezone: true }),
  actualEnd: timestamp('actual_end', { withTimezone: true }),
  cancellationReasonCode: text('cancellation_reason_code'),
  cancellationNotes: text('cancellation_notes'),
  // Interventions répétées (0031) : même identifiant pour toute la série.
  seriesId: text('series_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_work_orders_org_ref_unique').on(t.organizationId, t.reference),
  uniqueIndex('field_service_work_orders_id_org_unique').on(t.id, t.organizationId),
  uniqueIndex('field_service_work_orders_id_org_client_unique').on(t.id, t.organizationId, t.clientId),
  index('field_service_work_orders_org_status_idx').on(t.organizationId, t.status),
  index('field_service_work_orders_org_sched_start_idx').on(t.organizationId, t.scheduledStart),
  index('field_service_work_orders_org_client_idx').on(t.organizationId, t.clientId),
  index('field_service_work_orders_org_site_idx').on(t.organizationId, t.siteId),
  index('field_service_work_orders_org_source_quote_idx').on(t.organizationId, t.sourceQuoteId),
  index('field_service_work_orders_series_idx').on(t.organizationId, t.seriesId, t.scheduledStart).where(sql`series_id IS NOT NULL`),
  index('field_service_work_orders_org_priority_idx').on(t.organizationId, t.priority),
  check('field_service_work_orders_reference_check', sql`char_length(trim(${t.reference})) >= 1 AND char_length(trim(${t.reference})) <= 64`),
  check('field_service_work_orders_title_check', sql`char_length(trim(${t.title})) >= 1 AND char_length(trim(${t.title})) <= 200`),
  check('field_service_work_orders_work_type_check', sql`${t.workType} IN ('job', 'intervention', 'installation', 'maintenance', 'repair', 'inspection', 'project', 'other')`),
  check('field_service_work_orders_status_check', sql`${t.status} IN ('draft', 'scheduled', 'in_progress', 'paused', 'completed', 'cancelled')`),
  check('field_service_work_orders_priority_check', sql`${t.priority} IN ('low', 'medium', 'high', 'urgent')`),
  check('field_service_work_orders_cancellation_reason_check', sql`(${t.status} != 'cancelled' AND ${t.cancellationReasonCode} IS NULL) OR (${t.status} = 'cancelled' AND ${t.cancellationReasonCode} IN ('customer_request', 'unavailable', 'duplicate', 'quote_not_accepted', 'scheduling_issue', 'technical_impossibility', 'other'))`),
  check('field_service_work_orders_schedule_dates_check', sql`${t.scheduledStart} IS NULL OR ${t.scheduledEnd} IS NULL OR ${t.scheduledEnd} > ${t.scheduledStart}`),
  check('field_service_work_orders_actual_dates_check', sql`${t.actualEnd} IS NULL OR (${t.actualStart} IS NOT NULL AND ${t.actualEnd} >= ${t.actualStart})`),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'field_service_work_orders_client_fk'
  }),
  foreignKey({
    columns: [t.createdByUserId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'field_service_work_orders_created_by_user_fk'
  }),
  foreignKey({
    columns: [t.siteId, t.organizationId, t.clientId],
    foreignColumns: [fieldServiceSites.id, fieldServiceSites.organizationId, fieldServiceSites.clientId],
    name: 'field_service_work_orders_site_fk'
  }),
  foreignKey({
    columns: [t.sourceQuoteId, t.organizationId],
    foreignColumns: [invoices.id, invoices.organizationId],
    name: 'field_service_work_orders_source_quote_fk'
  })
]);

// 3. Field Service Work Order Assignments
export const fieldServiceWorkOrderAssignments = sqliteTable('field_service_work_order_assignments', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  workOrderId: text('work_order_id').notNull(),
  userId: text('user_id').notNull(),
  role: text('role').notNull().default('technician'),
  isActive: boolean('is_active').notNull().default(true),
  assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp('removed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_assignments_active_user_unique')
    .on(t.workOrderId, t.userId)
    .where(sql`${t.isActive} = true`),
  index('field_service_assignments_org_wo_idx').on(t.organizationId, t.workOrderId),
  index('field_service_assignments_org_user_idx').on(t.organizationId, t.userId),
  index('field_service_assignments_wo_active_idx').on(t.workOrderId, t.isActive),
  check('field_service_assignments_role_check', sql`${t.role} IN ('lead', 'technician', 'assistant', 'observer')`),
  check('field_service_assignments_active_removed_check', sql`(${t.isActive} = true AND ${t.removedAt} IS NULL) OR (${t.isActive} = false AND ${t.removedAt} IS NOT NULL)`),
  foreignKey({
    columns: [t.workOrderId, t.organizationId],
    foreignColumns: [fieldServiceWorkOrders.id, fieldServiceWorkOrders.organizationId],
    name: 'field_service_assignments_work_order_fk'
  }),
  foreignKey({
    columns: [t.userId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'field_service_assignments_user_fk'
  })
]);

// 4. Field Service Work Reports
export const fieldServiceWorkReports = sqliteTable('field_service_work_reports', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  workOrderId: text('work_order_id').notNull(),
  authorUserId: text('author_user_id').notNull(),
  status: text('status').notNull().default('draft'),
  summary: text('summary').notNull(),
  workPerformed: text('work_performed'),
  issuesFound: text('issues_found'),
  recommendations: text('recommendations'),
  customerNotes: text('customer_notes'),
  finalizedAt: timestamp('finalized_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('field_service_reports_org_wo_idx').on(t.organizationId, t.workOrderId),
  index('field_service_reports_org_author_idx').on(t.organizationId, t.authorUserId),
  index('field_service_reports_wo_status_idx').on(t.workOrderId, t.status),
  check('field_service_reports_summary_check', sql`char_length(trim(${t.summary})) >= 1 AND char_length(trim(${t.summary})) <= 2000`),
  check('field_service_reports_status_check', sql`${t.status} IN ('draft', 'finalized')`),
  check('field_service_reports_status_metadata_check', sql`(${t.status} = 'draft' AND ${t.finalizedAt} IS NULL) OR (${t.status} = 'finalized' AND ${t.finalizedAt} IS NOT NULL)`),
  foreignKey({
    columns: [t.workOrderId, t.organizationId],
    foreignColumns: [fieldServiceWorkOrders.id, fieldServiceWorkOrders.organizationId],
    name: 'field_service_reports_work_order_fk'
  }),
  foreignKey({
    columns: [t.authorUserId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'field_service_reports_author_user_fk'
  })
]);

// 5. Field Service Work Order Status History
export const fieldServiceWorkOrderStatusHistory = sqliteTable('field_service_work_order_status_history', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  workOrderId: text('work_order_id').notNull(),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  changedByUserId: text('changed_by_user_id'),
  reason: text('reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('field_service_status_history_org_wo_created_idx').on(t.organizationId, t.workOrderId, t.createdAt),
  check('field_service_status_history_to_status_check', sql`${t.toStatus} IN ('draft', 'scheduled', 'in_progress', 'paused', 'completed', 'cancelled')`),
  check('field_service_status_history_from_status_check', sql`${t.fromStatus} IS NULL OR ${t.fromStatus} IN ('draft', 'scheduled', 'in_progress', 'paused', 'completed', 'cancelled')`),
  foreignKey({
    columns: [t.workOrderId, t.organizationId],
    foreignColumns: [fieldServiceWorkOrders.id, fieldServiceWorkOrders.organizationId],
    name: 'field_service_status_history_work_order_fk'
  }),
  foreignKey({
    columns: [t.changedByUserId, t.organizationId],
    foreignColumns: [users.id, users.organizationId],
    name: 'field_service_status_history_changed_by_user_fk'
  })
]);

// 6. Field Service Customer Assets (Session 19)
export const fieldServiceAssets = sqliteTable('field_service_assets', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(),
  siteId: text('site_id'),
  category: text('category').$type<FieldServiceAssetCategory>().notNull().default('other'),
  label: text('label').notNull(),
  manufacturer: text('manufacturer'),
  model: text('model'),
  serialNumber: text('serial_number'),
  installedOn: date('installed_on'),
  warrantyEndsOn: date('warranty_ends_on'),
  status: text('status').$type<FieldServiceAssetStatus>().notNull().default('active'),
  notes: text('notes'),
  maintenanceIntervalMonths: integer('maintenance_interval_months'),
  nextMaintenanceOn: date('next_maintenance_on'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_assets_id_org_client_unique').on(t.id, t.organizationId, t.clientId),
  uniqueIndex('field_service_assets_org_serial_unique')
    .on(t.organizationId, t.manufacturer, t.serialNumber)
    .where(sql`${t.serialNumber} IS NOT NULL`),
  index('field_service_assets_org_client_idx').on(t.organizationId, t.clientId),
  index('field_service_assets_org_site_idx').on(t.organizationId, t.siteId),
  index('field_service_assets_org_status_idx').on(t.organizationId, t.status),
  index('field_service_assets_org_warranty_idx').on(t.organizationId, t.warrantyEndsOn),
  index('field_service_assets_org_next_maintenance_idx').on(t.organizationId, t.nextMaintenanceOn),
  check('field_service_assets_maintenance_interval_check', sql`${t.maintenanceIntervalMonths} IS NULL OR (${t.maintenanceIntervalMonths} >= 1 AND ${t.maintenanceIntervalMonths} <= 120)`),
  check('field_service_assets_label_check', sql`char_length(trim(${t.label})) >= 1 AND char_length(trim(${t.label})) <= 160`),
  check('field_service_assets_category_check', sql`${t.category} IN ('heating', 'cooling', 'ventilation', 'plumbing', 'electrical', 'appliance', 'security', 'it_equipment', 'vehicle', 'structure', 'other')`),
  check('field_service_assets_status_check', sql`${t.status} IN ('active', 'out_of_service', 'decommissioned')`),
  check('field_service_assets_serial_check', sql`${t.serialNumber} IS NULL OR (char_length(trim(${t.serialNumber})) >= 1 AND char_length(${t.serialNumber}) <= 120)`),
  check('field_service_assets_manufacturer_check', sql`${t.manufacturer} IS NULL OR char_length(${t.manufacturer}) <= 120`),
  check('field_service_assets_model_check', sql`${t.model} IS NULL OR char_length(${t.model}) <= 120`),
  check('field_service_assets_notes_check', sql`${t.notes} IS NULL OR char_length(${t.notes}) <= 4000`),
  check('field_service_assets_warranty_dates_check', sql`${t.installedOn} IS NULL OR ${t.warrantyEndsOn} IS NULL OR ${t.warrantyEndsOn} >= ${t.installedOn}`),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'field_service_assets_client_fk'
  }),
  foreignKey({
    columns: [t.siteId, t.organizationId, t.clientId],
    foreignColumns: [fieldServiceSites.id, fieldServiceSites.organizationId, fieldServiceSites.clientId],
    name: 'field_service_assets_site_fk'
  })
]);

// 8. Client acknowledgement of a finalized work report (Session 20)
export const FIELD_SERVICE_REPORT_ACK_DECISIONS = ['accepted', 'accepted_with_reservations'] as const;
export type FieldServiceReportAckDecision = (typeof FIELD_SERVICE_REPORT_ACK_DECISIONS)[number];

export const fieldServiceWorkReportAcknowledgements = sqliteTable('field_service_work_report_acknowledgements', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  workReportId: text('work_report_id').notNull().references(() => fieldServiceWorkReports.id),
  acknowledgedByUserId: text('acknowledged_by_user_id').notNull(),
  signerName: text('signer_name').notNull(),
  decision: text('decision').$type<FieldServiceReportAckDecision>().notNull().default('accepted'),
  comment: text('comment'),
  acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_report_ack_report_unique').on(t.workReportId),
  index('field_service_report_ack_org_idx').on(t.organizationId, t.acknowledgedAt),
  check('field_service_report_ack_signer_check', sql`char_length(trim(${t.signerName})) >= 2 AND char_length(${t.signerName}) <= 120`),
  check('field_service_report_ack_decision_check', sql`${t.decision} IN ('accepted', 'accepted_with_reservations')`),
  check('field_service_report_ack_comment_check', sql`${t.comment} IS NULL OR char_length(${t.comment}) <= 2000`),
  check('field_service_report_ack_reservations_check', sql`${t.decision} = 'accepted' OR (${t.comment} IS NOT NULL AND char_length(trim(${t.comment})) >= 3)`),
  foreignKey({
    columns: [t.acknowledgedByUserId],
    foreignColumns: [users.id],
    name: 'field_service_report_ack_user_fk'
  })
]);

// Invitation d'un client au portail (0017). Le jeton n'est jamais stocké :
// seule son empreinte SHA-256 l'est. Liaison via accept_client_portal_invitation.
export const clientPortalInvitations = sqliteTable('client_portal_invitations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdByUserId: text('created_by_user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  acceptedByUserId: text('accepted_by_user_id').references(() => users.id),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('client_portal_invitations_token_hash_unique').on(t.tokenHash),
  uniqueIndex('client_portal_invitations_pending_unique').on(t.clientId).where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  index('client_portal_invitations_org_client_idx').on(t.organizationId, t.clientId, t.createdAt),
  check('client_portal_invitations_email_check', sql`${t.email} = lower(btrim(${t.email})) AND char_length(${t.email}) BETWEEN 3 AND 320 AND position('@' IN ${t.email}) > 1`),
  check('client_portal_invitations_token_hash_check', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  check('client_portal_invitations_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
  check('client_portal_invitations_accepted_check', sql`(${t.acceptedAt} IS NULL) = (${t.acceptedByUserId} IS NULL)`),
  check('client_portal_invitations_final_state_check', sql`${t.acceptedAt} IS NULL OR ${t.revokedAt} IS NULL`),
  foreignKey({
    columns: [t.clientId, t.organizationId],
    foreignColumns: [clients.id, clients.organizationId],
    name: 'client_portal_invitations_client_fk'
  })
]);

// Équipe d'une organisation (0019). Invitation d'un collaborateur : le jeton
// n'est jamais stocké, seule son empreinte SHA-256. Rattachement uniquement
// via accept_organization_invitation (adresse vérifiée = adresse invitée).
export const organizationInvitations = sqliteTable('organization_invitations', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  email: text('email').notNull(),
  role: text('role').notNull().default('member'),
  tokenHash: text('token_hash').notNull(),
  createdByUserId: text('created_by_user_id').notNull().references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  acceptedByUserId: text('accepted_by_user_id').references(() => users.id),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('organization_invitations_token_hash_unique').on(t.tokenHash),
  uniqueIndex('organization_invitations_pending_unique').on(t.organizationId, t.email).where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  index('organization_invitations_email_idx').on(t.email, t.createdAt),
  check('organization_invitations_role_check', sql`${t.role} IN ('admin', 'member')`),
  check('organization_invitations_email_check', sql`${t.email} = lower(btrim(${t.email})) AND char_length(${t.email}) BETWEEN 3 AND 320 AND position('@' IN ${t.email}) > 1`),
  check('organization_invitations_token_hash_check', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  check('organization_invitations_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
  check('organization_invitations_accepted_check', sql`(${t.acceptedAt} IS NULL) = (${t.acceptedByUserId} IS NULL)`),
  check('organization_invitations_final_state_check', sql`${t.acceptedAt} IS NULL OR ${t.revokedAt} IS NULL`),
]);

// Retrait d'un membre (0019) : le compte garde son rattachement historique
// mais current_account_is_active() le refuse partout. Aucun accès runtime.
export const organizationMemberRemovals = sqliteTable('organization_member_removals', {
  userId: text('user_id').primaryKey().references(() => users.id),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  removedByUserId: text('removed_by_user_id').notNull().references(() => users.id),
  removedAt: timestamp('removed_at', { withTimezone: true }).notNull().defaultNow(),
});

// 7. Work order ↔ asset links (same organization and same client, enforced by composite FKs)
export const fieldServiceWorkOrderAssets = sqliteTable('field_service_work_order_assets', {
  id: text('id').primaryKey(),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  clientId: text('client_id').notNull(),
  workOrderId: text('work_order_id').notNull(),
  assetId: text('asset_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex('field_service_work_order_assets_wo_asset_unique').on(t.workOrderId, t.assetId),
  index('field_service_work_order_assets_org_asset_idx').on(t.organizationId, t.assetId),
  index('field_service_work_order_assets_org_wo_idx').on(t.organizationId, t.workOrderId),
  foreignKey({
    columns: [t.workOrderId, t.organizationId, t.clientId],
    foreignColumns: [fieldServiceWorkOrders.id, fieldServiceWorkOrders.organizationId, fieldServiceWorkOrders.clientId],
    name: 'field_service_work_order_assets_work_order_fk'
  }),
  foreignKey({
    columns: [t.assetId, t.organizationId, t.clientId],
    foreignColumns: [fieldServiceAssets.id, fieldServiceAssets.organizationId, fieldServiceAssets.clientId],
    name: 'field_service_work_order_assets_asset_fk'
  })
]);


// Outils de croissance (0020). Toutes les écritures passent par des fonctions
// SQL bornées ; le rôle runtime ne fait que lire, filtré par organisation.
export const organizationAutomationSettings = sqliteTable('organization_automation_settings', {
  organizationId: text('organization_id').primaryKey().references(() => organizations.id),
  invoiceRemindersEnabled: boolean('invoice_reminders_enabled').notNull().default(false),
  quoteFollowupsEnabled: boolean('quote_followups_enabled').notNull().default(false),
  quoteFollowupDays: integer('quote_followup_days').notNull().default(7),
  reviewRequestsEnabled: boolean('review_requests_enabled').notNull().default(false),
  reviewRequestDelayDays: integer('review_request_delay_days').notNull().default(3),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text('updated_by_user_id').references(() => users.id),
}, (t) => [
  check('organization_automation_settings_quote_days_check', sql`${t.quoteFollowupDays} BETWEEN 3 AND 30`),
  check('organization_automation_settings_review_delay_check', sql`${t.reviewRequestDelayDays} BETWEEN 0 AND 30`),
]);

export const automationDeliveries = sqliteTable('automation_deliveries', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  organizationId: text('organization_id').notNull(),
  documentId: text('document_id').notNull(),
  kind: text('kind').notNull(),
  level: integer('level').notNull().default(1),
  status: text('status').notNull().default('claimed'),
  claimedAt: timestamp('claimed_at', { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('automation_deliveries_once').on(t.documentId, t.kind, t.level),
  index('automation_deliveries_org_idx').on(t.organizationId, t.claimedAt),
  check('automation_deliveries_kind_check', sql`${t.kind} IN ('invoice_overdue', 'quote_followup', 'review_request')`),
  check('automation_deliveries_level_check', sql`${t.level} BETWEEN 1 AND 3`),
  check('automation_deliveries_status_check', sql`${t.status} IN ('claimed', 'sent', 'failed', 'skipped')`),
  foreignKey({ columns: [t.documentId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: 'automation_deliveries_document_fk' }),
]);

export const clientReviewRequests = sqliteTable('client_review_requests', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  invoiceId: text('invoice_id').notNull(),
  clientId: text('client_id').notNull(),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull(),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
}, (t) => [
  uniqueIndex('client_review_requests_token_unique').on(t.tokenHash),
  uniqueIndex('client_review_requests_invoice_live').on(t.invoiceId).where(sql`${t.revokedAt} IS NULL`),
  index('client_review_requests_org_idx').on(t.organizationId, t.createdAt),
  check('client_review_requests_token_hash_check', sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
  check('client_review_requests_email_check', sql`char_length(${t.email}) BETWEEN 3 AND 320 AND position('@' IN ${t.email}) > 1`),
  check('client_review_requests_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
  check('client_review_requests_final_state_check', sql`${t.usedAt} IS NULL OR ${t.revokedAt} IS NULL`),
  foreignKey({ columns: [t.invoiceId, t.organizationId, t.clientId], foreignColumns: [invoices.id, invoices.organizationId, invoices.clientId], name: 'client_review_requests_invoice_fk' }),
]);

export const clientReviews = sqliteTable('client_reviews', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  requestId: text('request_id').notNull().references(() => clientReviewRequests.id),
  invoiceId: text('invoice_id').notNull(),
  rating: smallint('rating').notNull(),
  comment: text('comment'),
  authorDisplayName: text('author_display_name').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  reply: text('reply'),
  repliedAt: timestamp('replied_at', { withTimezone: true }),
  repliedByUserId: text('replied_by_user_id').references(() => users.id),
  reportedAt: timestamp('reported_at', { withTimezone: true }),
  reportReason: text('report_reason'),
  hiddenAt: timestamp('hidden_at', { withTimezone: true }),
  hiddenReason: text('hidden_reason'),
}, (t) => [
  uniqueIndex('client_reviews_request_unique').on(t.requestId),
  index('client_reviews_org_idx').on(t.organizationId, t.createdAt),
  check('client_reviews_rating_check', sql`${t.rating} BETWEEN 1 AND 5`),
  check('client_reviews_comment_check', sql`${t.comment} IS NULL OR char_length(${t.comment}) <= 2000`),
  check('client_reviews_author_check', sql`char_length(btrim(${t.authorDisplayName})) BETWEEN 1 AND 60`),
  check('client_reviews_reply_check', sql`${t.reply} IS NULL OR char_length(${t.reply}) BETWEEN 1 AND 2000`),
  check('client_reviews_report_check', sql`${t.reportReason} IS NULL OR ${t.reportReason} IN ('abusive', 'personal_data', 'not_a_client', 'off_topic')`),
  foreignKey({ columns: [t.invoiceId, t.organizationId], foreignColumns: [invoices.id, invoices.organizationId], name: 'client_reviews_invoice_fk' }),
]);

export const organizationPublicProfiles = sqliteTable('organization_public_profiles', {
  organizationId: text('organization_id').primaryKey().references(() => organizations.id),
  slug: text('slug').notNull(),
  published: boolean('published').notNull().default(false),
  headline: text('headline'),
  about: text('about'),
  serviceArea: text('service_area'),
  interventionCities: text('intervention_cities').array().notNull().default(sql`'{}'::text[]`),
  services: text('services').array().notNull().default(sql`'{}'::text[]`),
  showPhone: boolean('show_phone').notNull().default(false),
  showEmail: boolean('show_email').notNull().default(false),
  website: text('website'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedByUserId: text('updated_by_user_id').references(() => users.id),
}, (t) => [
  uniqueIndex('organization_public_profiles_slug_unique').on(t.slug),
  check('organization_public_profiles_slug_check', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(${t.slug}) BETWEEN 3 AND 60`),
  check('organization_public_profiles_headline_check', sql`${t.headline} IS NULL OR char_length(${t.headline}) <= 120`),
  check('organization_public_profiles_about_check', sql`${t.about} IS NULL OR char_length(${t.about}) <= 4000`),
  check('organization_public_profiles_area_check', sql`${t.serviceArea} IS NULL OR char_length(${t.serviceArea}) <= 300`),
  check('organization_public_profiles_cities_check', sql`cardinality(${t.interventionCities}) <= 30`),
  check('organization_public_profiles_services_check', sql`cardinality(${t.services}) <= 20`),
  check('organization_public_profiles_website_check', sql`${t.website} IS NULL OR (${t.website} ~ '^https://[^\\s<>"]+$' AND char_length(${t.website}) <= 300)`),
]);

export const organizationPortfolioItems = sqliteTable('organization_portfolio_items', {
  id: text('id').primaryKey().default(sql`gen_random_uuid()::text`),
  organizationId: text('organization_id').notNull().references(() => organizations.id),
  title: text('title').notNull(),
  description: text('description'),
  city: text('city'),
  completedOn: date('completed_on'),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index('organization_portfolio_items_org_idx').on(t.organizationId, t.position),
  check('organization_portfolio_items_title_check', sql`char_length(btrim(${t.title})) BETWEEN 1 AND 120`),
  check('organization_portfolio_items_description_check', sql`${t.description} IS NULL OR char_length(${t.description}) <= 1000`),
  check('organization_portfolio_items_city_check', sql`${t.city} IS NULL OR char_length(${t.city}) <= 80`),
]);
