-- Retire des messages d'erreur IA déjà enregistrés toute clé d'API citée en
-- clair (cas d'une ANTHROPIC_API_KEY mal saisie, reprise dans l'erreur réseau).
-- Données uniquement : aucun changement de schéma.

UPDATE "AvisIa"
SET "erreurIa" = 'Erreur IA masquée : le message contenait un secret'
WHERE "erreurIa" ~ '\msk-ant-[A-Za-z0-9_-]+' OR "erreurIa" ~* 'Bearer\s';

UPDATE "Pronostic"
SET "erreurIa" = 'Erreur IA masquée : le message contenait un secret'
WHERE "erreurIa" ~ '\msk-ant-[A-Za-z0-9_-]+' OR "erreurIa" ~* 'Bearer\s';

UPDATE "AuditLog"
SET "payload" = jsonb_set(
  "payload",
  '{erreurIa}',
  to_jsonb('Erreur IA masquée : le message contenait un secret'::text)
)
WHERE "payload" ? 'erreurIa'
  AND ("payload"->>'erreurIa' ~ '\msk-ant-[A-Za-z0-9_-]+' OR "payload"->>'erreurIa' ~* 'Bearer\s');

-- Filet de sécurité : toute autre occurrence d'une clé dans un payload d'audit.
UPDATE "AuditLog"
SET "payload" = regexp_replace("payload"::text, '\msk-ant-[A-Za-z0-9_-]+', 'sk-ant-***', 'g')::jsonb
WHERE "payload"::text ~ '\msk-ant-[A-Za-z0-9_-]+';
