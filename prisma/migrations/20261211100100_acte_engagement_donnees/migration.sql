-- Dossiers attribués mais pas encore ouverts : leur agent doit signer l'acte d'engagement.
-- Migration séparée : une valeur d'enum ajoutée ne peut pas être utilisée dans la même transaction.
UPDATE "Dossier" SET "etat" = 'ENGAGEMENT' WHERE "etat" = 'AFFECTE';
