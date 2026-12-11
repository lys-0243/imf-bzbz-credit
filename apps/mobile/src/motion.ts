import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type ViewStyle } from 'react-native';

/** Mêmes valeurs que les jetons --imf-dur-* du back-office. */
export const duree = { appui: 90, rapide: 140, base: 200, fenetre: 240, sortie: 150 } as const;

/** Arrivée franche puis douce (cubic-bezier(0.16, 1, 0.3, 1)) ; sortie qui accélère. */
export const courbe = {
  entree: Easing.bezier(0.16, 1, 0.3, 1),
  sortie: Easing.bezier(0.4, 0, 1, 1),
};

/** Réglage système « Réduire les animations » : on garde les fondus, plus de glissement. */
export function useReduceMotion(): boolean {
  const [reduit, setReduit] = useState(false);
  useEffect(() => {
    let actif = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => {
      if (actif) setReduit(v);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduit);
    return () => {
      actif = false;
      sub.remove();
    };
  }, []);
  return reduit;
}

/** Ouverture d'une feuille : fond qui s'assombrit + panneau qui monte (ou simple fondu). */
export function ouvrirFeuille(
  fond: Animated.Value,
  panneau: Animated.Value,
  reduit: boolean,
): Animated.CompositeAnimation {
  if (reduit) panneau.setValue(0);
  return Animated.parallel([
    Animated.timing(fond, {
      toValue: 1,
      duration: duree.base,
      easing: courbe.entree,
      useNativeDriver: true,
    }),
    Animated.timing(panneau, {
      toValue: 0,
      duration: reduit ? 0 : duree.fenetre,
      easing: courbe.entree,
      useNativeDriver: true,
    }),
  ]);
}

/** Fermeture : plus courte que l'ouverture. */
export function fermerFeuille(
  fond: Animated.Value,
  panneau: Animated.Value,
  distance: number,
  reduit: boolean,
): Animated.CompositeAnimation {
  return Animated.parallel([
    Animated.timing(fond, {
      toValue: 0,
      duration: duree.sortie,
      easing: courbe.sortie,
      useNativeDriver: true,
    }),
    Animated.timing(panneau, {
      toValue: reduit ? 0 : distance,
      duration: reduit ? 0 : duree.sortie,
      easing: courbe.sortie,
      useNativeDriver: true,
    }),
  ]);
}

/** Retour visuel à l'appui : un bouton se tasse légèrement, une ligne s'estompe. */
export const appui: { bouton: ViewStyle; ligne: ViewStyle } = {
  bouton: { opacity: 0.88, transform: [{ scale: 0.97 }] },
  ligne: { opacity: 0.7 },
};
