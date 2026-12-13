import { z } from 'zod';

/**
 * Texte de l'acte d'engagement signé par l'agent de crédit pour chaque dossier
 * attribué. Paramètre IMF éditable dans Admin › Paramètres.
 */
export const acteEngagementTexteSchema = z.object({
  engagements: z
    .array(z.object({ titre: z.string().trim().min(1), texte: z.string().trim().min(1) }))
    .min(1),
  sanction: z.string().trim().min(1),
});

export type ActeEngagementTexte = z.infer<typeof acteEngagementTexteSchema>;

export const DEFAULT_ACTE_ENGAGEMENT: ActeEngagementTexte = {
  engagements: [
    {
      titre: 'Indépendance',
      texte:
        'n’avoir avec le client aucun lien familial, commercial ou financier, et signaler sans délai tout conflit d’intérêts qui apparaîtrait en cours d’instruction.',
    },
    {
      titre: 'Intégrité',
      texte:
        'ne solliciter ni accepter du client ou de ses garants aucune somme, aucun cadeau ni aucun avantage, sous quelque forme que ce soit.',
    },
    {
      titre: 'Sincérité',
      texte:
        'effectuer moi-même la visite terrain et rapporter fidèlement les constats, les pièces et les informations recueillies (formulaires, check-list, rapport agent).',
    },
    {
      titre: 'Confidentialité',
      texte: 'ne divulguer aucune information sur le client en dehors du circuit de crédit de l’IMF.',
    },
    {
      titre: 'Conformité',
      texte:
        'respecter les procédures internes de l’IMF et les instructions de la BCC applicables à l’octroi de crédit.',
    },
    { titre: 'Diligence', texte: 'traiter le dossier dans les délais fixés par l’IMF.' },
  ],
  sanction:
    'Je reconnais que tout manquement à ces engagements m’expose aux sanctions prévues par le règlement intérieur.',
};
