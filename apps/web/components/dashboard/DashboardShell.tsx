'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../../lib/auth';
import { useFile } from '../../lib/poste';
import { CommandPalette } from '../poste/CommandPalette';
import styles from './dashboard.module.css';

export type SidebarDossier = {
  /** Date de visite convenue avec le client (crédit AGR). */
  rendezVousVisiteAt?: string | null;
  id: string;
  reference: string;
  type: string;
  produitLabel?: string | null;
  etat: string;
  etatLabel: string;
  bucket?: string;
  updatedAt?: string;
  montantSouhaite?: number | null;
  devise?: string | null;
  client: {
    fullName: string;
    activityAddress: string;
    commune?: { name: string } | null;
    zone?: { name: string } | null;
  };
};

export function formatMontantDossier(d: SidebarDossier): string {
  if (d.montantSouhaite == null || Number.isNaN(d.montantSouhaite)) return '—';
  const n = d.montantSouhaite.toLocaleString('fr-FR', {
    maximumFractionDigits: 0,
  });
  return d.devise ? `${d.devise} ${n}` : n;
}

export type NavKey =
  | 'dashboard'
  | 'nouveaux'
  | 'file'
  | 'a_valider'
  | 'dossiers'
  | 'retournes'
  | 'termines'
  | 'soumis'
  | 'agents'
  | 'utilisateurs'
  | 'zones'
  | 'produits'
  | 'parametres'
  | 'journal'
  | 'manuels'
  | 'cbs'
  | 'profile'
  | 'alertes'
  | 'logout';

export type NavCounts = {
  nouveaux?: number;
  file?: number;
  aValider?: number;
  enCours?: number;
  retournes?: number;
  termines?: number;
  soumis?: number;
  aTraiter?: number;
};

type NavItem = {
  key: NavKey;
  label: string;
  href?: string;
  countKey?: keyof NavCounts;
};

const AGENT_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/agent' },
  {
    key: 'nouveaux',
    label: 'Nouveaux dossiers',
    href: '/agent/nouveaux',
    countKey: 'nouveaux',
  },
  {
    key: 'dossiers',
    label: 'Dossiers en cours',
    href: '/agent/dossiers-en-cours',
    countKey: 'enCours',
  },
  {
    key: 'retournes',
    label: 'Dossiers retournés',
    href: '/agent/dossiers-retournes',
    countKey: 'retournes',
  },
  {
    key: 'termines',
    label: 'Dossiers terminés',
    href: '/agent/dossiers-termines',
    countKey: 'termines',
  },
];

const ANALYSTE_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/analyste' },
  { key: 'file', label: 'File de travail', href: '/analyste/file', countKey: 'aTraiter' },
  { key: 'manuels', label: 'Manuels & procédures', href: '/analyste/manuels' },
];

const ADMIN_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/admin' },
  { key: 'dossiers', label: 'Dossiers', href: '/admin/dossiers' },
  { key: 'utilisateurs', label: 'Utilisateurs', href: '/admin/utilisateurs' },
  { key: 'zones', label: 'Zones', href: '/admin/zones' },
  { key: 'produits', label: 'Produits', href: '/admin/produits' },
  { key: 'parametres', label: 'Paramètres IMF', href: '/admin/parametres' },
  { key: 'manuels', label: 'Manuels (RAG)', href: '/admin/manuels' },
  { key: 'cbs', label: 'Envois CBS', href: '/admin/envois-cbs' },
  { key: 'journal', label: 'Journal d’activité', href: '/admin/journal' },
];

const RESPONSABLE_CREDIT_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/responsable-credit' },
  { key: 'file', label: 'File de travail', href: '/responsable-credit/file', countKey: 'aTraiter' },
  { key: 'agents', label: 'Agents', href: '/responsable-credit/agents' },
];

const CONFORMITE_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/conformite' },
  { key: 'file', label: 'File de travail', href: '/conformite/file', countKey: 'aTraiter' },
  { key: 'manuels', label: 'Manuels & procédures', href: '/conformite/manuels' },
];

const DIRECTION_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Tableau de bord', href: '/direction' },
  { key: 'file', label: 'Dossiers à décider', href: '/direction/file', countKey: 'aTraiter' },
];

const RECEPTION_NAV: NavItem[] = [
  { key: 'dashboard', label: 'Accueil', href: '/reception' },
  { key: 'dossiers', label: 'Dossiers', href: '/reception/dossiers' },
  { key: 'alertes', label: 'Alertes', href: '/reception/alertes' },
];

type ShellBase =
  | 'agent'
  | 'reception'
  | 'analyste'
  | 'admin'
  | 'responsable-credit'
  | 'conformite'
  | 'direction';

function activeKey(pathname: string, base: ShellBase): NavKey {
  if (pathname.startsWith(`/${base}/profile`)) return 'profile';
  if (base === 'reception') {
    if (pathname.startsWith('/reception/nouveau')) return 'dashboard';
    if (pathname.startsWith('/reception/alertes')) return 'alertes';
    if (pathname === '/reception' || pathname === '/reception/') return 'dashboard';
    return 'dossiers';
  }
  if (base !== 'agent' && base !== 'admin') {
    if (pathname.startsWith(`/${base}/manuels`)) return 'manuels';
    if (pathname.startsWith(`/${base}/agents`)) return 'agents';
    if (pathname === `/${base}` || pathname === `/${base}/`) return 'dashboard';
    return 'file';
  }
  if (base === 'admin') {
    if (pathname.startsWith('/admin/dossiers')) return 'dossiers';
    if (pathname.startsWith('/admin/utilisateurs')) return 'utilisateurs';
    if (pathname.startsWith('/admin/zones')) return 'zones';
    if (pathname.startsWith('/admin/produits')) return 'produits';
    if (pathname.startsWith('/admin/parametres')) return 'parametres';
    if (pathname.startsWith('/admin/journal')) return 'journal';
    if (pathname.startsWith('/admin/manuels')) return 'manuels';
    if (pathname.startsWith('/admin/envois-cbs')) return 'cbs';
    return 'dashboard';
  }
  if (pathname.startsWith(`/${base}/nouveaux`)) return 'nouveaux';
  if (pathname.startsWith(`/${base}/dossiers-en-cours`)) return 'dossiers';
  if (pathname.startsWith(`/${base}/mes-dossiers`)) return 'dossiers';
  if (pathname.startsWith(`/${base}/dossiers-retournes`)) return 'retournes';
  if (pathname.startsWith(`/${base}/dossiers-termines`)) return 'termines';
  if (pathname === `/${base}` || pathname === `/${base}/`) return 'dashboard';
  const rest = pathname.slice(`/${base}/`.length);
  if (rest && !rest.includes('/')) return 'dossiers';
  return 'dashboard';
}

/** Sans photo, on affiche le logo de l'IMF : il doit tenir entier dans le rond. */
function photoUrlEstLogo(user: unknown): boolean {
  return !(user as { photoUrl?: string | null } | null)?.photoUrl;
}

export function DashboardShell({
  base,
  counts,
  children,
}: {
  base: ShellBase;
  counts?: NavCounts;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || `/${base}`;
  const posteBase = base !== 'agent' && base !== 'admin' && base !== 'reception';
  const file = useFile(posteBase);
  const navCounts: NavCounts | undefined = posteBase ? { ...counts, aTraiter: file.data?.aTraiter } : counts;
  const nav =
    base === 'agent'
      ? AGENT_NAV
      : base === 'reception'
        ? RECEPTION_NAV
        : base === 'analyste'
        ? ANALYSTE_NAV
        : base === 'responsable-credit'
          ? RESPONSABLE_CREDIT_NAV
          : base === 'conformite'
            ? CONFORMITE_NAV
            : base === 'direction'
              ? DIRECTION_NAV
              : ADMIN_NAV;
  const current = activeKey(pathname, base);
  // Sous 900 px, la barre latérale se replie derrière un bouton « Menu ».
  const [menuOuvert, setMenuOuvert] = useState(false);
  useEffect(() => {
    setMenuOuvert(false);
  }, [pathname]);
  const labelCourant = nav.find((i) => i.key === current)?.label ?? 'Menu';
  const logoParDefaut = photoUrlEstLogo(user);
  const profileHref = `/${base}/profile`;
  const photoUrl =
    (user as { photoUrl?: string | null } | null)?.photoUrl ||
    '/images/logo.jpg';

  return (
    <div className={styles.shell}>
      <a href="#contenu" className={styles.skipLink}>
        Aller au contenu
      </a>
      <aside className={`${styles.sidebar} ${menuOuvert ? styles.sidebarOpen : ''}`}>
        <div className={styles.mobileBar}>
          <span className={styles.mobileBarTitle}>{labelCourant}</span>
          <button
            type="button"
            className={styles.mobileMenuBtn}
            aria-expanded={menuOuvert}
            aria-controls="menu-principal"
            onClick={() => setMenuOuvert((o) => !o)}
          >
            {menuOuvert ? 'Fermer' : 'Menu'}
          </button>
        </div>
        <div className={styles.sidebarBody} id="menu-principal">
        <div className={styles.profileBlock}>
          <div className={styles.avatarWrap}>
            <img
              className={`${styles.avatarImg} ${logoParDefaut ? styles.avatarLogo : ''}`}
              src={photoUrl}
              alt={user?.displayName || 'Profil'}
            />
            <Link
              href={profileHref}
              className={styles.avatarEdit}
              aria-label="Modifier le profil"
            >
              <PencilIcon />
            </Link>
          </div>
          <p className={styles.profileName}>{user?.displayName || '—'}</p>
          <p className={styles.profileEmail}>{user?.email || '—'}</p>
        </div>

        <nav className={styles.nav}>
          <p className={styles.menuLabel}>Menu</p>
          <ul className={styles.menu}>
            {nav.map((item) => {
              const active = item.key === current;
              const count =
                item.countKey && navCounts
                  ? navCounts[item.countKey]
                  : undefined;
              return (
                <li key={item.key}>
                  {item.href ? (
                    <Link
                      href={item.href}
                      className={`${styles.menuItem} ${active ? styles.menuItemActive : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                    <span className={styles.menuIcon} aria-hidden>
                      <NavIcon name={item.key} />
                    </span>
                    <span className={styles.menuText}>{item.label}</span>
                    {typeof count === 'number' && count > 0 ? (
                      <span
                        className={
                          item.key === 'retournes'
                            ? styles.menuBadgeWarn
                            : styles.menuBadge
                        }
                      >
                        {count}
                      </span>
                    ) : (
                      <span className={styles.menuChevron} aria-hidden>
                        <ChevronIcon />
                      </span>
                    )}
                    </Link>
                  ) : (
                    <span
                      className={`${styles.menuItem} ${active ? styles.menuItemActive : ''}`}
                      aria-current={active ? 'page' : undefined}
                    >
                    <span className={styles.menuIcon} aria-hidden>
                      <NavIcon name={item.key} />
                    </span>
                    <span className={styles.menuText}>{item.label}</span>
                    {typeof count === 'number' && count > 0 ? (
                      <span
                        className={
                          item.key === 'retournes'
                            ? styles.menuBadgeWarn
                            : styles.menuBadge
                        }
                      >
                        {count}
                      </span>
                    ) : (
                      <span className={styles.menuChevron} aria-hidden>
                        <ChevronIcon />
                      </span>
                    )}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={styles.footerActions}>
          <Link href={profileHref} className={styles.profileBtn}>
            Modifier le profil
          </Link>
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={() => {
              logout();
              router.replace('/login');
            }}
          >
            Déconnexion
          </button>
        </div>
        </div>
      </aside>

      <main className={styles.main} id="contenu">
        {/* Clé = chemin : le fondu rejoue à chaque changement de page de l'espace. */}
        <div key={pathname} className="imf-page-enter">
          {children}
        </div>
      </main>
      {/* La palette lit /workflow/file, réservé aux rôles du circuit interne. */}
      {base !== 'reception' ? (
        <CommandPalette
          base={base === 'admin' ? 'admin/dossiers' : base}
          navigation={nav.filter((n) => n.href).map((n) => ({ label: n.label, href: n.href!, groupe: 'Navigation' }))}
        />
      ) : null}
    </div>
  );
}

export function etatBadgeClass(etat: string) {
  if (
    etat === 'ANALYSTE' ||
    etat === 'DESCENTE' ||
    etat === 'EN_ATTENTE_VALIDATION_RC'
  ) {
    return styles.badgeOk;
  }
  if (etat === 'REJETE' || etat === 'RETOUR_AGENT' || etat === 'RETOUR_ANALYSTE') {
    return `${styles.badge} ${styles.badgeWarn}`;
  }
  return styles.badge;
}

export function ChevronIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

function PencilIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

export function NavIcon({ name }: { name: NavKey }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
  } as const;
  switch (name) {
    case 'dashboard':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="9" />
          <rect x="14" y="3" width="7" height="5" />
          <rect x="14" y="12" width="7" height="9" />
          <rect x="3" y="16" width="7" height="5" />
        </svg>
      );
    case 'nouveaux':
      return (
        <svg {...props}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case 'file':
      return (
        <svg {...props}>
          <path d="M8 6h13M8 12h13M8 18h13" />
          <path d="M3 6h.01M3 12h.01M3 18h.01" />
        </svg>
      );
    case 'alertes':
      return (
        <svg {...props}>
          <path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15L6 16z" />
          <path d="M10 20a2 2 0 004 0" />
        </svg>
      );
    case 'a_valider':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l3 2" />
        </svg>
      );
    case 'soumis':
      return (
        <svg {...props}>
          <path d="M12 19V5M5 12l7-7 7 7" />
        </svg>
      );
    case 'agents':
      return (
        <svg {...props}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3 19a6 6 0 0112 0" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M15 19a4.5 4.5 0 016 0" />
        </svg>
      );
    case 'dossiers':
      return (
        <svg {...props}>
          <path d="M3 7h6l2 2h10v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
        </svg>
      );
    case 'retournes':
      return (
        <svg {...props}>
          <path d="M9 14l-4-4 4-4" />
          <path d="M5 10h11a4 4 0 010 8h-1" />
        </svg>
      );
    case 'termines':
      return (
        <svg {...props}>
          <path d="M20 6L9 17l-5-5" />
        </svg>
      );
    case 'utilisateurs':
      return (
        <svg {...props}>
          <circle cx="9" cy="8" r="3.2" />
          <path d="M3 19a6 6 0 0112 0" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M15 19a4.5 4.5 0 016 0" />
        </svg>
      );
    case 'zones':
      return (
        <svg {...props}>
          <path d="M12 21s7-4.5 7-11a7 7 0 10-14 0c0 6.5 7 11 7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case 'parametres':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
        </svg>
      );
    case 'produits':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="7" height="7" rx="1.5" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" />
          <rect x="4" y="13" width="7" height="7" rx="1.5" />
          <rect x="13" y="13" width="7" height="7" rx="1.5" />
        </svg>
      );
    case 'journal':
      return (
        <svg {...props}>
          <path d="M8 4h11a2 2 0 012 2v14H8a2 2 0 01-2-2V6a2 2 0 012-2z" />
          <path d="M10 9h7M10 13h7M10 17h4" />
        </svg>
      );
    case 'manuels':
      return (
        <svg {...props}>
          <path d="M4 5a2 2 0 012-2h5v17H6a2 2 0 01-2-2V5z" />
          <path d="M20 5a2 2 0 00-2-2h-5v17h5a2 2 0 002-2V5z" />
        </svg>
      );
    case 'cbs':
      return (
        <svg {...props}>
          <path d="M3 10l9-6 9 6" />
          <path d="M5 10v8M9 10v8M15 10v8M19 10v8M3 20h18" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...props}>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 19a7 7 0 0114 0" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...props}>
          <path d="M10 5H6a2 2 0 00-2 2v10a2 2 0 002 2h4" />
          <path d="M14 12H22M19 9l3 3-3 3" />
        </svg>
      );
    default:
      return null;
  }
}

export { styles as dashStyles };
