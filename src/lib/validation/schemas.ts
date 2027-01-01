import { z } from 'zod';

// Client Schema
// Mêmes champs que le formulaire (`utils/validation`) : l'e-mail est facultatif.
const optionalEmail = z.union([z.string().email("Email invalide"), z.literal('')]).optional();
export const clientSchema = z.object({
  name: z.string().trim().min(1, "Le nom est requis"),
  email: optionalEmail,
  phone: z.string().optional(),
  company: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  zipCode: z.string().optional(),
  country: z.string().optional(),
  website: z.string().optional(),
  industry: z.string().optional(),
  customIndustry: z.string().optional(),
  contactFirstName: z.string().optional(),
  contactLastName: z.string().optional(),
  contactEmail: optionalEmail,
  contactPhone: z.string().optional(),
  contactPosition: z.string().optional(),
  notes: z.string().optional(),
  organizationId: z.string().min(1, "Organization ID requis")
});

// Contact Schema
export const contactSchema = z.object({
  clientId: z.string().min(1, "Client ID requis"),
  firstName: z.string().min(2, "Le prénom est requis"),
  lastName: z.string().min(2, "Le nom est requis"),
  email: z.string().email("Email invalide"),
  phone: z.string().optional(),
  role: z.string().optional(),
  isPrimary: z.boolean().default(false),
  organizationId: z.string().min(1, "Organization ID requis")
});

// Deal Schema
export const dealSchema = z.object({
  name: z.string().min(3, "Le nom est requis"),
  value: z.number().min(0, "La valeur doit être positive"),
  status: z.enum(['prospect', 'proposal', 'negotiation', 'won', 'lost', 'qualification']).default('prospect'),
  probability: z.number().min(0).max(100).default(0),
  clientId: z.string().min(1, "Client ID requis"),
  expectedCloseDate: z.string().optional(),
  notes: z.string().optional(),
  organizationId: z.string().min(1, "Organization ID requis")
});

// Product Schema
export const productSchema = z.object({
  name: z.string().min(2, "Le nom est requis"),
  description: z.string().optional(),
  unitPrice: z.number().min(0, "Le prix doit être positif"),
  taxRate: z.number().min(0).max(100).default(20),
  type: z.enum(['service', 'product']).default('service'),
  organizationId: z.string().min(1, "Organization ID requis"),
  isActive: z.boolean().default(true)
});

// Invoice Line Schema
export const invoiceLineSchema = z.object({
  productId: z.string().optional(),
  description: z.string().min(1, "La description est requise"),
  quantity: z.number().positive("La quantité doit être supérieure à 0"),
  unitPrice: z.number().min(0, "Le prix unitaire doit être positif"),
  taxRate: z.number().min(0).max(100).default(20),
  discount: z.number().min(0).max(100).optional(),
  discountRate: z.number().min(0).max(100).optional(),
  unitCode: z.string().optional(),
  lineType: z.string().optional(),
  unitCost: z.number().optional(),
});

// Invoice Schema
export const invoiceSchema = z.object({
  clientId: z.string().min(1, "Client ID requis"),
  type: z.enum(['invoice', 'quote']),
  number: z.string().optional(), // generated usually
  status: z.enum(['draft', 'sent', 'paid', 'overdue', 'cancelled', 'pending', 'accepted', 'rejected', 'unpaid', 'viewed', 'partially_paid', 'superseded']).default('draft'),
  date: z.string(),
  dueDate: z.string().optional(),
  message: z.string().optional(),
  organizationId: z.string().min(1, "Organization ID requis"),
  // Fiscal inputs
  legalEntityId: z.string().nullable().optional(),
  supplierCountry: z.string().nullable().optional(),
  supplierVatId: z.string().nullable().optional(),
  customerCountry: z.string().nullable().optional(),
  customerVatId: z.string().nullable().optional(),
  customerType: z.enum(['B2B', 'B2C']).nullable().optional(),
  productType: z.enum(['goods', 'digital_service', 'physical_service']).nullable().optional(),
  productCategory: z.string().nullable().optional(),
});

// Task Schema
export const taskSchema = z.object({
  title: z.string().min(2, "Le titre est requis"),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  status: z.enum(['pending', 'in_progress', 'completed', 'cancelled', 'todo']).default('todo'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  assignedTo: z.string().optional(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  organizationId: z.string().min(1, "Organization ID requis")
});

// Request Schema
export const requestSchema = z.object({
  title: z.string().min(5, "Le titre est requis (min 5)"),
  description: z.string().min(10, "La description est requise (min 10)"),
  category: z.string().min(2, "Catégorie requise"),
  location: z.string().max(200).optional(),
  budget: z.number().optional(),
  deadline: z.string().optional(),
  status: z.enum(['open', 'in_progress', 'completed', 'cancelled', 'draft', 'published']).default('draft'),
  visibility: z.enum(['public', 'private']).default('public'),
  clientId: z.string().min(1, "Client ID requis")
});

// Message Schema
export const messageSchema = z.object({
  senderId: z.string().min(1, "Sender ID requis"),
  receiverId: z.string().min(1, "Receiver ID requis"),
  content: z.string().min(1, "Le message ne peut pas être vide"),
  requestId: z.string().optional(),
  organizationId: z.string().min(1, "Organization ID requis")
});

// ---------------------------------------------------------------------------
// Schémas de mise à jour — listes blanches strictes
// ---------------------------------------------------------------------------
// `.strict()` rejette tout champ inconnu. C'est la contre-mesure à
// l'affectation de masse : sans elle, un appelant pouvait injecter
// `organizationId`, `subscriptionTier`, `profileType` ou `password` dans un
// simple formulaire de profil (anomalie MS-004).

/** Champs qu'un utilisateur peut modifier lui-même sur son propre profil. */
export const profileUpdateSchema = z
  .object({
    name: z.string().min(1, 'Le nom est requis').max(120).optional(),
    onboardingCompleted: z.boolean().optional(),
    onboardingStep: z.number().int().min(0).max(20).optional(),
  })
  .strict();

/**
 * Champs modifiables sur une organisation.
 *
 * Volontairement absents : `id`, `stripeAccountId`, `stripeAccountStatus`,
 * `profileType`, `createdAt`. Ils relèvent de flux serveur dédiés.
 */
export const organizationUpdateSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    slug: z
      .string()
      .regex(/^[a-z0-9-]+$/, 'Slug invalide')
      .max(80)
      .optional(),
    sector: z.string().max(120).optional(),
    industry: z.string().max(120).optional(),
    isPublic: z.boolean().optional(),
    description: z.string().max(2000).optional(),
    logo: z.string().url('URL de logo invalide').optional(),
    address: z.string().max(200).optional(),
    city: z.string().max(120).optional(),
    postalCode: z.string().max(20).optional(),
    country: z.string().max(80).optional(),
    phone: z.string().max(40).optional(),
    email: z.string().email('Email invalide').max(120).optional(),
    currency: z.string().max(10).optional(),
    legalNotice: z.string().max(2000).optional(),
    paymentTerms: z.string().max(2000).optional(),
    bankDetails: z.string().max(500).optional(),
    legalForm: z.string().trim().max(80).nullable().optional(),
    // Saisie libre (espaces, minuscules), stockage normalisé : contrôlé aussi en base (0022).
    siret: z.string().transform((value) => value.replace(/\s/g, '')).pipe(z.string().regex(/^[0-9]{14}$/, 'Le SIRET compte 14 chiffres')).nullable().optional(),
    vatNumber: z.string().transform((value) => value.replace(/\s/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z]{2}[A-Z0-9]{2,13}$/, 'Numéro de TVA invalide (ex. FR12345678901)')).nullable().optional(),
    vatExempt: z.boolean().optional(),
    iban: z.string().transform((value) => value.replace(/\s/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/, 'IBAN invalide')).nullable().optional(),
    bic: z.string().transform((value) => value.replace(/\s/g, '').toUpperCase()).pipe(z.string().regex(/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, 'BIC invalide')).nullable().optional(),
  })
  .strict();

/**
 * Politique de mot de passe des nouveaux comptes, alignée sur la recommandation
 * de la CNIL (délibération 2022-100) pour un mot de passe seul : au moins 12
 * caractères mêlant majuscules, minuscules, chiffres et caractères spéciaux.
 * Les règles sont exposées dans PASSWORD_REQUIREMENTS pour l'affichage en direct.
 */
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_REQUIREMENTS = [
  { id: 'length', label: `${PASSWORD_MIN_LENGTH} caractères minimum`, test: (value: string) => value.length >= PASSWORD_MIN_LENGTH },
  { id: 'lower', label: 'une minuscule', test: (value: string) => /[a-z]/.test(value) },
  { id: 'upper', label: 'une majuscule', test: (value: string) => /[A-Z]/.test(value) },
  { id: 'digit', label: 'un chiffre', test: (value: string) => /[0-9]/.test(value) },
  { id: 'special', label: 'un caractère spécial', test: (value: string) => /[^a-zA-Z0-9]/.test(value) },
] as const;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Le mot de passe doit contenir au moins ${PASSWORD_MIN_LENGTH} caractères`)
  .regex(/[a-z]/, 'Le mot de passe doit contenir au moins une lettre minuscule')
  .regex(/[A-Z]/, 'Le mot de passe doit contenir au moins une lettre majuscule')
  .regex(/[0-9]/, 'Le mot de passe doit contenir au moins un chiffre')
  .regex(/[^a-zA-Z0-9]/, 'Le mot de passe doit contenir au moins un caractère spécial')
  .max(128, 'Le mot de passe est trop long');

import { PARAMEDICAL_PROFESSION_CODES, isParamedicalProfessionCode } from '@/lib/workspaces/paramedical/professions';
import { FIELD_SERVICE_PROFESSION_CODES, isFieldServiceProfessionCode } from '@/lib/workspaces/field-service/professions';
import { GENERIC_PROFESSION_CODES, isGenericProfessionCode } from '@/lib/workspaces/generic/professions';
import { REGISTRATION_SECTOR_CODES } from '@/lib/registration/options';

export const ALL_REGISTRATION_PROFESSION_CODES = [
  ...PARAMEDICAL_PROFESSION_CODES,
  ...FIELD_SERVICE_PROFESSION_CODES,
  ...GENERIC_PROFESSION_CODES,
] as const;

export type RegistrationProfessionCode = typeof ALL_REGISTRATION_PROFESSION_CODES[number];

/** Inscription. */
export const registerSchema = z
  .object({
    name: z.string().min(1, 'Le nom est requis').max(120),
    email: z.string().trim().toLowerCase().email('Email invalide').max(254),
    password: passwordSchema,
    orgName: z.string().min(1).max(200).optional(),
    profileType: z.enum(['client', 'professional']).default('client'),
    sector: z.enum(REGISTRATION_SECTOR_CODES).optional(),
    profession: z.enum(ALL_REGISTRATION_PROFESSION_CODES).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.profileType === 'client') {
      if (data.orgName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Les particuliers ne peuvent pas avoir de nom d\'entreprise',
          path: ['orgName'],
        });
      }
      if (data.sector) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Les particuliers ne peuvent pas avoir de secteur',
          path: ['sector'],
        });
      }
      if (data.profession) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Les particuliers ne peuvent pas avoir de profession',
          path: ['profession'],
        });
      }
    } else if (data.profileType === 'professional') {
      if (!data.orgName) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Le nom de l'entreprise est requis",
          path: ['orgName'],
        });
      }
      if (!data.sector) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Le secteur d'activité est requis",
          path: ['sector'],
        });
      }

      if (data.sector === 'health') {
        if (!data.profession) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Veuillez sélectionner une profession',
            path: ['profession'],
          });
        } else if (!isParamedicalProfessionCode(data.profession)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "La profession sélectionnée n'est pas valide pour le secteur santé",
            path: ['profession'],
          });
        }
      } else if (data.sector === 'field_services') {
        if (!data.profession) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Veuillez sélectionner un métier',
            path: ['profession'],
          });
        } else if (!isFieldServiceProfessionCode(data.profession)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Le métier sélectionné n'est pas valide pour le secteur BTP & services techniques",
            path: ['profession'],
          });
        }
      } else if (data.sector === 'freelance') {
        if (!data.profession) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'Veuillez sélectionner votre métier',
            path: ['profession'],
          });
        } else if (!isGenericProfessionCode(data.profession)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Le métier sélectionné n'est pas valide pour ce secteur",
            path: ['profession'],
          });
        }
      } else if (data.profession) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "La profession n'est pas disponible pour ce secteur",
          path: ['profession'],
        });
      }
    }
  });
