-- AlterEnum
ALTER TYPE "DossierEtat" ADD VALUE 'ENGAGEMENT';

-- CreateTable
CREATE TABLE "ActeEngagement" (
    "id" TEXT NOT NULL,
    "dossierId" TEXT NOT NULL,
    "agentId" TEXT NOT NULL,
    "contenuHtml" TEXT NOT NULL,
    "versionTexte" TEXT NOT NULL,
    "signeAt" TIMESTAMP(3) NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "retireAt" TIMESTAMP(3),
    "retireParId" TEXT,
    "motifRetrait" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ActeEngagement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ActeEngagement_dossierId_idx" ON "ActeEngagement"("dossierId");

-- CreateIndex
CREATE INDEX "ActeEngagement_agentId_idx" ON "ActeEngagement"("agentId");

-- AddForeignKey
ALTER TABLE "ActeEngagement" ADD CONSTRAINT "ActeEngagement_dossierId_fkey" FOREIGN KEY ("dossierId") REFERENCES "Dossier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActeEngagement" ADD CONSTRAINT "ActeEngagement_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActeEngagement" ADD CONSTRAINT "ActeEngagement_retireParId_fkey" FOREIGN KEY ("retireParId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
