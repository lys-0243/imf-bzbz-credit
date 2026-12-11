import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DOSSIER_ETAT_LABELS,
  ETAPES_WORKFLOW,
  ETAPE_WORKFLOW_LABELS,
  etapeDeEtat,
  type DossierEtat,
  type EtapeWorkflow,
} from '@imf/shared';
import { c, radius, size, space, type } from '../theme';

type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

const TONES: Record<Tone, { fg: string; bg: string }> = {
  info: { fg: c.infoFg, bg: c.infoBg },
  success: { fg: c.successFg, bg: c.successBg },
  warning: { fg: c.warningFg, bg: c.warningBg },
  danger: { fg: c.dangerFg, bg: c.dangerBg },
  neutral: { fg: c.neutralFg, bg: c.neutralBg },
};

const ICONS: Record<Tone, keyof typeof Ionicons.glyphMap | null> = {
  info: 'time-outline',
  success: 'checkmark',
  warning: 'arrow-undo',
  danger: 'close',
  neutral: null,
};

const ETAPE_COURTE: Record<EtapeWorkflow, string> = {
  ...ETAPE_WORKFLOW_LABELS,
  AGENT: 'Terrain',
  DIRECTION: 'Direction',
  CONSEIL: 'Conseil',
};

/** Ton, icône et libellé court d'un état — affichage seulement. */
export function statutDe(etat: DossierEtat): { tone: Tone; label: string } {
  if (etat === 'A_DECAISSER') return { tone: 'success', label: 'Accordé' };
  if (etat === 'REJETE') return { tone: 'danger', label: 'Rejeté' };
  if (etat === 'RETOUR_AGENT' || etat === 'RETOUR_ANALYSTE') {
    return { tone: 'warning', label: DOSSIER_ETAT_LABELS[etat] };
  }
  const etape = etapeDeEtat(etat);
  return { tone: 'info', label: etape ? ETAPE_COURTE[etape] : DOSSIER_ETAT_LABELS[etat] || etat };
}

export function StatusBadge({ etat }: { etat: DossierEtat }) {
  const { tone, label } = statutDe(etat);
  const t = TONES[tone];
  const icon = ICONS[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Text style={[styles.badgeText, { color: t.fg }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
        {label}
      </Text>
    </View>
  );
}

/** Étapes affichées : le Conseil n'apparaît que lorsque le dossier y est. */
function etapesAffichees(etat: DossierEtat): readonly EtapeWorkflow[] {
  return etat === 'CONSEIL' ? ETAPES_WORKFLOW : ETAPES_WORKFLOW.filter((e) => e !== 'CONSEIL');
}

/** Position dans le circuit : nombre d'étapes franchies et index courant (-1 si clôturé). */
export function positionCircuit(etat: DossierEtat) {
  const etapes = etapesAffichees(etat);
  if (etat === 'A_DECAISSER') return { etapes, courant: -1, franchies: etapes.length };
  const etape = etapeDeEtat(etat);
  const courant = etape ? etapes.indexOf(etape) : -1;
  return { etapes, courant, franchies: Math.max(courant, 0) };
}

/** Version compacte : un trait par étape (cartes de liste). */
export function CircuitTicks({ etat }: { etat: DossierEtat }) {
  if (etat === 'REJETE') return null;
  const { etapes, courant, franchies } = positionCircuit(etat);
  return (
    <View style={styles.ticks} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {etapes.map((e, i) => (
        <View
          key={e}
          style={[
            styles.tick,
            i < franchies && styles.tickDone,
            i === courant && styles.tickNow,
          ]}
        />
      ))}
    </View>
  );
}

/** Le circuit du crédit en ligne à stations (écran de détail). */
export function CircuitTrack({
  etat,
  titulaire,
}: {
  etat: DossierEtat;
  /** Nom court de la personne qui tient le dossier, si connu. */
  titulaire?: string | null;
}) {
  if (etat === 'REJETE') return null;
  const { etapes, courant, franchies } = positionCircuit(etat);
  const retour = etat === 'RETOUR_AGENT' || etat === 'RETOUR_ANALYSTE';
  const resume =
    courant >= 0 ? `Étape ${courant + 1} sur ${etapes.length}` : 'Circuit terminé';
  return (
    <View accessibilityLabel={`Circuit du crédit, ${resume}`}>
      <Text style={styles.trackHead}>{resume}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.track}>
          {etapes.map((e, i) => {
            const done = i < franchies && i !== courant;
            const now = i === courant;
            const last = i === etapes.length - 1;
            return (
              <View key={e} style={styles.station}>
                <View style={styles.stationRail}>
                  <View
                    style={[
                      styles.dot,
                      done && styles.dotDone,
                      now && styles.dotNow,
                      now && retour && { borderColor: c.warningFg },
                    ]}
                  />
                  {!last ? (
                    <View style={[styles.rail, i < franchies - (now ? 1 : 0) && styles.railDone]} />
                  ) : null}
                </View>
                <Text
                  style={[styles.stationLabel, done && styles.stationLabelDone, now && styles.stationLabelNow]}
                  numberOfLines={1}
                >
                  {ETAPE_COURTE[e]}
                </Text>
                {now && titulaire ? (
                  <Text style={styles.stationWho} numberOfLines={1}>
                    {titulaire}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const STATION_W = 92;

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 22,
    paddingVertical: 2,
    paddingHorizontal: space[2],
    borderRadius: radius.xs,
    maxWidth: 200,
  },
  badgeText: {
    ...type.caption,
    fontFamily: type.overline.fontFamily,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    lineHeight: 14,
  },
  ticks: { flexDirection: 'row', gap: 3 },
  tick: { flex: 1, height: size.markerWeight, backgroundColor: c.borderControl },
  tickDone: { backgroundColor: c.brandBlue },
  tickNow: { backgroundColor: c.brandBlue, height: 5, marginTop: -1 },
  trackHead: { ...type.overline, color: c.inkMuted, marginBottom: space[3] },
  track: { flexDirection: 'row' },
  station: { width: STATION_W, paddingRight: space[2] },
  stationRail: { height: 14, justifyContent: 'center', marginBottom: 6 },
  dot: {
    position: 'absolute',
    left: 0,
    width: 12,
    height: 12,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: c.borderControl,
    backgroundColor: c.surface,
    zIndex: 1,
  },
  dotDone: { backgroundColor: c.brandBlue, borderColor: c.brandBlue },
  dotNow: { width: 14, height: 14, borderWidth: 3, borderColor: c.markerOnLight, left: -1 },
  rail: {
    position: 'absolute',
    left: 6,
    width: STATION_W,
    height: 2,
    backgroundColor: c.borderControl,
  },
  railDone: { backgroundColor: c.brandBlue },
  stationLabel: { ...type.caption, color: c.inkSubtle },
  stationLabelDone: { color: c.inkMuted },
  stationLabelNow: { color: c.ink, fontFamily: type.title.fontFamily },
  stationWho: { ...type.caption, fontFamily: type.small.fontFamily, color: c.inkMuted },
});
