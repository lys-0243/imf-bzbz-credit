import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BlurTargetView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '@imf/assets';
import type { ProduitCreditDto } from '@imf/shared';
import {
  getAlertesVuesJusqua,
  isNonLue,
  setAlertesVuesJusqua,
  type Alerte,
} from '../alertes';
import { api } from '../api';
import { useAuth } from '../auth';
import {
  BottomTabBar,
  TAB_BAR_BASE_HEIGHT,
  type HomeTab,
} from '../components/BottomTabBar';
import { CreditTypeSheet } from '../components/CreditTypeSheet';
import { HomeHeader } from '../components/HomeHeader';
import { AlertsTab } from './AlertsTab';
import { DetailScreen } from './DetailScreen';
import { ProfileTab } from './ProfileTab';
import { RegisterScreen } from './RegisterScreen';
import { SearchScreen } from './SearchScreen';

const COMPACT_TITLES: Record<Exclude<HomeTab, 'home'>, string> = {
  dossiers: 'Dossiers',
  alertes: 'Alertes',
  profil: 'Profil',
};

export function HomeScreen() {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const blurTargetRef = useRef<View | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [registerProduit, setRegisterProduit] =
    useState<ProduitCreditDto | null>(null);
  const [typeModal, setTypeModal] = useState(false);
  const [activeTab, setActiveTab] = useState<HomeTab>('home');
  const [q, setQ] = useState('');
  const [searchKey, setSearchKey] = useState(0);

  const userId = user?.id;
  const [alertes, setAlertes] = useState<Alerte[]>([]);
  const [alertesLoading, setAlertesLoading] = useState(false);
  const [alertesRefreshing, setAlertesRefreshing] = useState(false);
  const [alertesError, setAlertesError] = useState<string | null>(null);
  /** Dernière alerte vue (persistée sur l'appareil). */
  const [vuesJusqua, setVuesJusqua] = useState<string | null>(null);
  /** Repère figé à l'ouverture de l'onglet, pour surligner les nouvelles. */
  const [nouvellesApres, setNouvellesApres] = useState<string | null>(null);

  const loadAlertes = useCallback(async (mode: 'initial' | 'refresh') => {
    if (mode === 'refresh') setAlertesRefreshing(true);
    else setAlertesLoading(true);
    setAlertesError(null);
    try {
      setAlertes(await api<Alerte[]>('/alertes'));
    } catch (e: any) {
      setAlertesError(e.message || 'Alertes indisponibles');
    } finally {
      if (mode === 'refresh') setAlertesRefreshing(false);
      else setAlertesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    getAlertesVuesJusqua(userId)
      .then(setVuesJusqua)
      .catch(() => undefined);
  }, [userId]);

  // Recharge à l'ouverture et à chaque changement d'onglet.
  useEffect(() => {
    loadAlertes('initial');
  }, [activeTab, loadAlertes]);

  // Hors de l'onglet, le repère suit la dernière vue : au retour, seules les
  // alertes arrivées entre-temps sont surlignées.
  useEffect(() => {
    if (activeTab !== 'alertes') setNouvellesApres(vuesJusqua);
  }, [activeTab, vuesJusqua]);

  // Ouvrir l'onglet Alertes marque tout comme lu.
  useEffect(() => {
    if (activeTab !== 'alertes' || !userId) return;
    const plusRecente = alertes[0]?.createdAt;
    if (!plusRecente || (vuesJusqua && plusRecente <= vuesJusqua)) return;
    setNouvellesApres(vuesJusqua);
    setVuesJusqua(plusRecente);
    setAlertesVuesJusqua(userId, plusRecente).catch(() => undefined);
  }, [activeTab, alertes, userId, vuesJusqua]);

  const unreadCount = alertes.filter((a) => isNonLue(a, vuesJusqua)).length;

  if (registerProduit) {
    return (
      <View style={styles.root}>
        <StatusBar style="light" />
        <RegisterScreen
          produit={registerProduit}
          onCancel={() => setRegisterProduit(null)}
          onCreated={(id) => {
            setRegisterProduit(null);
            setDetailId(id);
          }}
        />
      </View>
    );
  }

  const displayName = user?.displayName || '';
  const showList = activeTab === 'home' || activeTab === 'dossiers';
  const listBottomInset = Math.max(insets.bottom, 12) + 4;
  const detailBottomInset = TAB_BAR_BASE_HEIGHT + listBottomInset;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <BlurTargetView ref={blurTargetRef} style={styles.blurTarget}>
        {detailId ? (
          <DetailScreen
            id={detailId}
            onBack={() => setDetailId(null)}
            bottomInset={detailBottomInset}
          />
        ) : (
          <>
            {activeTab === 'home' ? (
              <HomeHeader
                displayName={displayName}
                variant="home"
                searchQuery={q}
                onChangeSearch={setQ}
                onSubmitSearch={() => setSearchKey((k) => k + 1)}
                onBellPress={() => setActiveTab('alertes')}
                unreadCount={unreadCount}
              />
            ) : (
              <HomeHeader
                displayName={displayName}
                variant="compact"
                title={COMPACT_TITLES[activeTab]}
                showSearch={activeTab === 'dossiers'}
                searchQuery={q}
                onChangeSearch={setQ}
                onSubmitSearch={() => setSearchKey((k) => k + 1)}
                onBellPress={() => setActiveTab('alertes')}
                unreadCount={unreadCount}
              />
            )}

            <View style={styles.body}>
              {showList ? (
                <SearchScreen
                  onOpen={setDetailId}
                  q={q}
                  searchKey={searchKey}
                  bottomInset={listBottomInset}
                />
              ) : null}
              {activeTab === 'alertes' ? (
                <AlertsTab
                  alertes={alertes}
                  nouvellesApres={nouvellesApres}
                  loading={alertesLoading}
                  refreshing={alertesRefreshing}
                  error={alertesError}
                  onRefresh={() => loadAlertes('refresh')}
                  onOpen={setDetailId}
                  bottomInset={listBottomInset}
                />
              ) : null}
              {activeTab === 'profil' ? (
                <ProfileTab onNavigate={setActiveTab} />
              ) : null}
            </View>
          </>
        )}

        <BottomTabBar
          active={activeTab}
          onChange={(tab) => {
            setDetailId(null);
            setActiveTab(tab);
          }}
          onNouveau={() => setTypeModal(true)}
        />
      </BlurTargetView>

      <CreditTypeSheet
        visible={typeModal}
        blurTarget={blurTargetRef}
        onClose={() => setTypeModal(false)}
        onConfirm={(produit) => {
          setTypeModal(false);
          setRegisterProduit(produit);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.neutral.background },
  blurTarget: { flex: 1 },
  body: { flex: 1 },
});
