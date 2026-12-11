# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Réception (app mobile)** : en agence, au guichet, face au client, sur téléphone Android avec un réseau parfois instable. Enregistre une demande de crédit : identité, pièces (photo de la pièce d'identité), produit, montant, durée.
- **Agents de crédit** : descente sur le terrain, rapport et scoring du client.
- **Analystes crédit, conformité** : traitent des files de dossiers toute la journée dans le back-office web.
- **Responsable crédit, direction générale (DG, DGA), Conseil d'administration** : valident ou rejettent les dossiers selon les seuils.
- **Administrateurs** : comptes, paramètres métier (seuil du Conseil, taux CDF/USD, grille de score).

## Product Purpose

Plateforme de crédit de l'IMF Bisou Bisou (microfinance, RDC). Elle fait passer chaque demande par un circuit unique et traçable, de l'enregistrement au guichet jusqu'à la décision : attribution, agent, analyse, conformité, validation du responsable crédit, direction, puis Conseil au-delà du seuil. Un dossier accordé est envoyé au core banking.

Le succès : un dossier complet dès le guichet, des décisions rapides et justifiées, et une trace auditable de qui a décidé quoi.

## Positioning

L'IA prépare un avis à l'entrée de chaque dossier dans une étape, mais n'en déclenche aucune : chaque décision est humaine et enregistre l'accord ou le désaccord avec l'avis IA. Le tout tourne sur une machine d'états unique, partagée par l'API, le web et le mobile.

## Operating Context

- Réception en agence sur téléphones Android ; réseau instable, l'API de production peut mettre une quinzaine de secondes à répondre au démarrage.
- Back-office web utilisé au bureau, un espace par rôle (réception, agent, analyste, conformité, responsable crédit, direction, admin).
- Produits de crédit : Dare-Dare, Individuel, Salaire, AGR (familles Salaire et Activité).
- Fiches CF1 à CF8 et documents générés (rapports, fiches d'historique), adossés à des modèles papier ou Excel existants.
- Manuels et procédures internes consultables (recherche plein texte).

## Capabilities and Constraints

- **L'IA conseille, l'humain décide** : un avis IA ne doit jamais ressembler à une décision ; aucune transition n'est déclenchée par l'IA. Sans clé d'API, des avis par règles prennent le relais.
- **Conformité BCC** : les exigences de la Banque Centrale du Congo et des audits doivent rester visibles : traçabilité des transitions, pièces justificatives, seuils de validation.
- **Deux devises** : montants saisis et affichés en USD et en CDF, conversion au taux paramétré.
- **Fiches CF1 à CF8 fixées** : leur contenu et leur ordre suivent des modèles existants qu'on ne change pas.
- Les données nominatives passent par un filtre avant tout envoi au LLM.
- `apps/mobile` est une app Expo / React Native pour Android (aussi compilée pour le web), avec sa propre interface, pas Material Design.
- Toute transition se déclare dans `packages/shared/src/workflow.ts`, jamais dans une interface.

## Brand Commitments

- Nom : IMF Bisou Bisou (Microfinance Bisou Bisou).
- Logo : `packages/assets/images/logo.png` (anneau rouge, « IMF » vert, flèche jaune, « Microfinance » bleu). Ne pas le recolorer ni le déformer.
- Police de marque : Neutrif Pro (`packages/assets/fonts/`).
- Langue : français, vouvoiement ; code, identifiants métier et documentation en français.

## Evidence on Hand

- Photo de connexion : `packages/assets/images/login.jpg`.
- Comptes de test fictifs du seed (README) : ils n'existent pas en production.
- Aucun témoignage, chiffre client ou statistique publiable : ne pas en inventer.

## Product Principles

1. La décision appartient à une personne identifiée, et la trace le montre.
2. Un dossier se comprend d'un coup d'œil : où il en est dans le circuit, qui le tient, depuis quand, pour quel montant.
3. Le guichet passe en premier : saisie rapide, robuste au réseau, sans perte de données.
4. Les règles métier vivent à un seul endroit et l'interface les affiche, sans les réinventer.
5. Ce que demandent le régulateur et l'audit reste visible, pas caché.
