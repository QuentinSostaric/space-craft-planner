import { Box, Typography, ButtonBase, useMediaQuery, alpha, useTheme, motion } from '../ui/system';
import { Avatar, Badge } from './ui/primitives';
import { AppMenu } from './ui/overlays';
import { PersonOutlineOutlinedIcon, DescriptionOutlinedIcon, FlagIcon, AssignmentIcon, GroupsOutlinedIcon, MoreHorizIcon, ScienceOutlinedIcon, DifferenceOutlinedIcon, TravelExploreOutlinedIcon } from '../ui/icons';
import { useCallback, useMemo } from 'react';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { useCraft } from '../store/CraftContext';
import { FONT_BODY, FONT_MONO, TEXT_LABEL_SM } from '../theme';
import { shouldHandleInternalLinkClick } from '../utils/spaLinks';
import { useSlidingIndicator } from './ui/controls/useSlidingIndicator';

export type MainView =
  | 'fabricator'
  | 'blueprints'
  | 'missions'
  | 'resources'
  | 'organizations'
  | 'marketplace'
  | 'planner'
  | 'changelog'
  | 'account'
  | 'privacy';

export const NAV_RAIL_DESKTOP_WIDTH = 184;
const DESKTOP_WIDTH = NAV_RAIL_DESKTOP_WIDTH;
const DESKTOP_ICON_SIZE = 19;
const MOBILE_ICON_SIZE = 20;
const DESKTOP_LABEL_FONT_SIZE = '0.8125rem'; // 13px — full-width sidebar rows
const MOBILE_LABEL_FONT_SIZE = TEXT_LABEL_SM;

interface NavRailProps {
  mainView: MainView;
  onChangeView: (view: MainView) => void;
}

interface NavItemProps {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  href: string;
  onNavigate: () => void;
}

function NavItem({ active, label, icon, href, onNavigate }: NavItemProps) {
  return (
    <ButtonBase
      component="a"
      href={href}
      onClick={(event) => {
        if (!shouldHandleInternalLinkClick(event)) return;
        event.preventDefault();
        onNavigate();
      }}
      aria-current={active ? 'page' : undefined}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-start',
        flexDirection: 'row',
        gap: 1.25,
        width: 'calc(100% - 16px)',
        mx: 1,
        // One cue for the current page: the sliding bar and a tint, no extra border.
        border: '1px solid transparent',
        borderRadius: 'var(--sc-radius-control)',
        minHeight: 36,
        px: 1.5,
        py: 0.75,
        position: 'relative',
        textAlign: 'left',
        transition: motion(['background-color', 'color']),
        color: active ? 'primary.main' : 'text.secondary',
        backgroundColor: active ? (theme) => alpha(theme.palette.primary.main, 0.08) : 'transparent',
        '&:hover': {
          backgroundColor: active
            ? (theme) => alpha(theme.palette.primary.main, 0.12)
            : (theme) => alpha(theme.palette.text.primary, 0.04),
          color: active ? 'primary.main' : 'text.primary',
        },
        zIndex: 1,
      }}
    >
      <Box sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 22,
          height: 22,
          flexShrink: 0,
      }}>
        {icon}
      </Box>
      <Typography
        sx={{
          fontFamily: FONT_BODY,
          fontWeight: 600,
          fontSize: DESKTOP_LABEL_FONT_SIZE,
          lineHeight: 1.2,
          textTransform: 'none',
          letterSpacing: '0.01em',
          pointerEvents: 'none',
          flex: 1,
          minWidth: 0,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </Typography>
    </ButtonBase>
  );
}

function NavSectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      component="div"
      sx={{
        fontFamily: FONT_MONO,
        fontSize: '0.6875rem',
        fontWeight: 600,
        letterSpacing: '0.14em',
        textTransform: 'uppercase',
        color: 'text.secondary',
        px: 2,
        pt: 2.25,
        pb: 0.5,
        userSelect: 'none',
      }}
    >
      {children}
    </Typography>
  );
}

function MobileNavItem({
  active,
  label,
  icon,
  href,
  onNavigate,
}: Omit<NavItemProps, 'collapsed'>) {
  return (
    <ButtonBase
      component="a"
      href={href}
      onClick={(event) => {
        if (!shouldHandleInternalLinkClick(event)) return;
        event.preventDefault();
        onNavigate();
      }}
      aria-current={active ? 'page' : undefined}
      sx={{
        minWidth: 0,
        minHeight: 58,
        px: 0.5,
        py: 0.75,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems: 'center',
        gap: 0.45,
        position: 'relative',
        color: active ? 'primary.main' : 'text.secondary',
        backgroundColor: active ? (theme) => alpha(theme.palette.primary.main, 0.08) : 'transparent',
        // The bar sits at the bottom of the screen, so the active indicator
        // hugs its top edge.
        '&::after': {
          content: '""',
          position: 'absolute',
          left: 8,
          right: 8,
          top: 0,
          height: 2,
          borderRadius: '0 0 2px 2px',
          backgroundColor: 'primary.main',
          opacity: active ? 1 : 0,
          transform: active ? 'scaleX(1)' : 'scaleX(0.6)',
          transition: motion(['opacity', 'transform']),
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: 24,
          minWidth: 44,
          px: 1,
          borderRadius: 999,
          // Pill behind the active icon: a clearer cue than the 2 px line alone.
          backgroundColor: active ? (theme) => alpha(theme.palette.primary.main, 0.16) : 'transparent',
          transition: motion('background-color', 'state'),
        }}
      >
        {icon}
      </Box>
      <Typography
        sx={{
          fontFamily: FONT_BODY,
          fontWeight: 600,
          fontSize: MOBILE_LABEL_FONT_SIZE,
          lineHeight: 1.1,
          letterSpacing: '0.01em',
          textTransform: 'none',
          textAlign: 'center',
          maxWidth: '100%',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {label}
      </Typography>
    </ButtonBase>
  );
}

export function NavRail({ mainView, onChangeView }: NavRailProps) {
  const { t } = useI18n();
  const { user, account } = useAuth();
  const { plannerTodoItems } = useCraft();
  const theme = useTheme();
  const isCompactLayout = useMediaQuery(theme.breakpoints.down('md'));
  // One bar for the whole rail, gliding to the current page instead of appearing on it.
  const railIndicator = useSlidingIndicator<HTMLDivElement>('a[aria-current="page"]', [mainView, isCompactLayout]);
  // Only open tasks: an actionable number, unlike the old goals+tasks+resources
  // aggregate whose meaning was impossible to read from the badge alone.
  const plannerBadgeCount = useMemo(
    () => plannerTodoItems.filter((todo) => !todo.completed).length,
    [plannerTodoItems],
  );
  const pendingIncomingCraftRequestCount = useMemo(
    () =>
      (account?.incomingCraftRequests ?? []).filter((request) => request.status === 'pending').length,
    [account?.incomingCraftRequests],
  );

  const goToFabricator = useCallback(() => onChangeView('fabricator'), [onChangeView]);
  const goToBlueprints = useCallback(() => onChangeView('blueprints'), [onChangeView]);
  const goToMissions = useCallback(() => onChangeView('missions'), [onChangeView]);
  const goToResources = useCallback(() => onChangeView('resources'), [onChangeView]);
  const goToMarketplace = useCallback(() => onChangeView('marketplace'), [onChangeView]);
  const goToOrganizations = useCallback(() => onChangeView('organizations'), [onChangeView]);
  const goToPlanner = useCallback(() => onChangeView('planner'), [onChangeView]);
  const goToChangelog = useCallback(() => onChangeView('changelog'), [onChangeView]);
  const goToAccount = useCallback(() => onChangeView('account'), [onChangeView]);
  const canAccessOrganizations = Boolean(user);
  const accountIcon = useCallback(
    (size: number) =>
      (
        <Badge
          badgeContent={pendingIncomingCraftRequestCount}
          color="error"
          invisible={pendingIncomingCraftRequestCount === 0}
        >
          {user ? (
            <Avatar
              src={user.avatarUrl ?? undefined}
              alt={user.displayName}
              sx={{
                width: size,
                height: size,
                fontSize: Math.max(11, Math.round(size * 0.48)),
                border: (theme) => `1px solid ${alpha(theme.palette.primary.main, 0.22)}`,
                backgroundColor: (theme) => alpha(theme.palette.primary.main, 0.12),
                color: 'primary.main',
              }}
            >
              {user.displayName.charAt(0).toUpperCase()}
            </Avatar>
          ) : (
            <PersonOutlineOutlinedIcon sx={{ fontSize: `${size}px` }} />
          )}
        </Badge>
      ),
    [pendingIncomingCraftRequestCount, user],
  );
  // Bottom bar keeps four core destinations + "More"; the planner and the
  // secondary views live in the overflow menu so labels are never truncated.
  const mobileItems = [
    {
      key: 'fabricator',
      active: mainView === 'fabricator',
      label: t('Workbench', 'Atelier', 'Werkbank'),
      icon: <TravelExploreOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
      href: '/',
      onNavigate: goToFabricator,
    },
    {
      key: 'blueprints',
      active: mainView === 'blueprints',
      label: t('Blueprints', 'Blueprints', 'Blueprints'),
      icon: <DescriptionOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
      href: '/blueprints',
      onNavigate: goToBlueprints,
    },
    {
      key: 'missions',
      active: mainView === 'missions',
      label: t('Missions', 'Missions', 'Missionen'),
      icon: <FlagIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
      href: '/missions',
      onNavigate: goToMissions,
    },
    {
      key: 'resources',
      active: mainView === 'resources',
      label: t('Resources', 'Ressources', 'Ressourcen'),
      icon: <ScienceOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
      href: '/resources',
      onNavigate: goToResources,
    },
  ];

  const moreItems = [
    {
      key: 'planner',
      active: mainView === 'planner',
      label: t('Planner', 'Planificateur', 'Planer'),
      icon: (
        <Badge
          badgeContent={plannerBadgeCount}
          color="primary"
          invisible={plannerBadgeCount === 0}
        >
          <AssignmentIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />
        </Badge>
      ),
      onNavigate: goToPlanner,
    },
    { key: 'marketplace', active: mainView === 'marketplace', label: t('Marketplace', 'Marketplace', 'Marktplatz'), icon: <TravelExploreOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />, onNavigate: goToMarketplace },
    {
      key: 'account',
      active: mainView === 'account',
      label: t('Account', 'Compte', 'Konto'),
      icon: accountIcon(MOBILE_ICON_SIZE),
      onNavigate: goToAccount,
    },
    {
      key: 'changelog',
      active: mainView === 'changelog',
      label: t('Changelog', 'Changelog', 'Änderungen'),
      icon: <DifferenceOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
      onNavigate: goToChangelog,
    },
    ...(canAccessOrganizations
      ? [{
          key: 'organizations',
          active: mainView === 'organizations',
          label: t('Organizations', 'Organisations', 'Organisationen'),
          icon: <GroupsOutlinedIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />,
          onNavigate: goToOrganizations,
        }]
      : []),
  ];
  const moreActive = moreItems.some((item) => item.active);

  if (isCompactLayout) {
    return (
      <Box
        component="nav"
        aria-label={t('Main navigation', 'Navigation principale', 'Hauptnavigation')}
        sx={{
          width: '100%',
          backgroundColor: 'background.paper',
          borderTop: (theme) => `1px solid ${theme.palette.divider}`,
          display: 'grid',
          gridTemplateColumns: `repeat(${mobileItems.length + 1}, minmax(0, 1fr))`,
          pb: 'env(safe-area-inset-bottom)',
        }}
      >
        <Box sx={{ display: 'contents' }}>
          {mobileItems.map((item) => (
            <MobileNavItem
              key={item.key}
              active={item.active}
              label={item.label}
              icon={item.icon}
              href={item.href}
              onNavigate={item.onNavigate}
            />
          ))}
          <AppMenu
            items={moreItems.map((item) => ({
              key: item.key,
              label: item.label,
              icon: item.icon,
              active: item.active,
              onSelect: item.onNavigate,
            }))}
            sx={{ minWidth: 220 }}
            partSx={{
              action: { minHeight: 44, gap: 1.25 },
              menuitem: { '&.app-menu-item-active': { backgroundColor: 'brand.accentSoft' } },
            }}
          >
            <ButtonBase
              aria-label={t('More', 'Plus', 'Mehr')}
              sx={{
                minWidth: 0,
                minHeight: 58,
                px: 0.5,
                py: 0.75,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 0.45,
                position: 'relative',
                color: moreActive ? 'primary.main' : 'text.secondary',
                backgroundColor: moreActive ? (theme) => alpha(theme.palette.primary.main, 0.08) : 'transparent',
                '&::after': {
                  content: '""',
                  position: 'absolute',
                  left: 8,
                  right: 8,
                  top: 0,
                  height: 2,
                  borderRadius: '0 0 2px 2px',
                  backgroundColor: 'primary.main',
                  opacity: moreActive ? 1 : 0,
                  transition: motion('opacity'),
                },
              }}
            >
              <Badge
                variant="dot"
                color={pendingIncomingCraftRequestCount > 0 ? 'error' : 'primary'}
                invisible={pendingIncomingCraftRequestCount === 0 && plannerBadgeCount === 0}
              >
                <MoreHorizIcon sx={{ fontSize: MOBILE_ICON_SIZE }} />
              </Badge>
              <Typography
                sx={{
                  fontFamily: FONT_BODY,
                  fontWeight: 600,
                  fontSize: MOBILE_LABEL_FONT_SIZE,
                  lineHeight: 1.1,
                  letterSpacing: '0.01em',
                }}
              >
                {t('More', 'Plus', 'Mehr')}
              </Typography>
            </ButtonBase>
          </AppMenu>
        </Box>
      </Box>
    );
  }

  return (
    <Box
      component="nav"
      aria-label={t('Main navigation', 'Navigation principale', 'Hauptnavigation')}
      sx={{
        width: DESKTOP_WIDTH,
        minWidth: DESKTOP_WIDTH,
        alignSelf: 'stretch',
        minHeight: 'inherit',
        backgroundColor: 'background.paper',
        borderRight: (theme) => `1px solid ${theme.palette.divider}`,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: 5,
        flexShrink: 0,
        contain: 'layout paint',
      }}
    >
      <Box
        ref={railIndicator.hostRef}
        sx={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5,
          pt: 0.5,
          pb: 1.5,
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
        }}
      >
        {railIndicator.style && (
          <span
            aria-hidden="true"
            className="sc-rail-indicator"
            style={{ height: Math.max(0, Number(railIndicator.style.height ?? 0) - 12), transform: `translateY(${Number(railIndicator.style.top ?? 0) + 6}px)`, transition: railIndicator.animated ? undefined : 'none' }}
          />
        )}
        <NavSectionLabel>{t('Craft', 'Fabrication', 'Fertigung')}</NavSectionLabel>
        <NavItem
          active={mainView === 'fabricator'}
          label={t('Workbench', 'Atelier', 'Werkbank')}
          icon={<TravelExploreOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
          href="/"
          onNavigate={goToFabricator}
        />
        <NavItem
          active={mainView === 'blueprints'}
          label={t('Blueprints', 'Blueprints', 'Blueprints')}
          icon={<DescriptionOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
          href="/blueprints"
          onNavigate={goToBlueprints}
        />
        <NavItem
          active={mainView === 'planner'}
          label={t('Planner', 'Planificateur', 'Planer')}
          icon={
            <Badge
              badgeContent={plannerBadgeCount}
              color="primary"
              invisible={plannerBadgeCount === 0}
            >
              <AssignmentIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />
            </Badge>
          }
          href="/planner"
          onNavigate={goToPlanner}
        />

        <NavSectionLabel>{t('Universe', 'Univers', 'Universum')}</NavSectionLabel>
        <NavItem
          active={mainView === 'missions'}
          label={t('Missions', 'Missions', 'Missionen')}
          icon={<FlagIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
          href="/missions"
          onNavigate={goToMissions}
        />
        <NavItem
          active={mainView === 'resources'}
          label={t('Resources', 'Ressources', 'Ressourcen')}
          icon={<ScienceOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
          href="/resources"
          onNavigate={goToResources}
        />

        <NavSectionLabel>{t('Community', 'Communauté', 'Community')}</NavSectionLabel>
        <NavItem active={mainView === 'marketplace'} label={t('Marketplace', 'Marketplace', 'Marktplatz')} icon={<TravelExploreOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />} href="/marketplace" onNavigate={goToMarketplace} />
        {canAccessOrganizations && (
          <>
            <NavItem
              active={mainView === 'organizations'}
              label={t('Organizations', 'Organisations', 'Organisationen')}
              icon={<GroupsOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
              href="/organizations"
              onNavigate={goToOrganizations}
            />
          </>
        )}

        <NavSectionLabel>{t('Reference', 'Référence', 'Referenz')}</NavSectionLabel>
        <NavItem
          active={mainView === 'changelog'}
          label={t('Changelog', 'Changelog', 'Änderungen')}
          icon={<DifferenceOutlinedIcon sx={{ fontSize: DESKTOP_ICON_SIZE }} />}
          href="/changelog"
          onNavigate={goToChangelog}
        />
      </Box>

      {/* Profile row pinned at the bottom of the sidebar */}
      <Box
        sx={{
          flexShrink: 0,
          borderTop: (theme) => `1px solid ${theme.palette.divider}`,
          backgroundColor: 'background.paper',
        }}
      >
        <ButtonBase
          component="a"
          href="/account"
          onClick={(event) => {
            if (!shouldHandleInternalLinkClick(event)) return;
            event.preventDefault();
            goToAccount();
          }}
          aria-current={mainView === 'account' ? 'page' : undefined}
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            gap: 1.25,
            width: '100%',
            px: 2,
            py: 1.25,
            textAlign: 'left',
            transition: motion('background-color'),
            backgroundColor: mainView === 'account'
              ? (theme) => alpha(theme.palette.primary.main, 0.08)
              : 'transparent',
            '&:hover': {
              backgroundColor: (theme) => alpha(theme.palette.text.primary, 0.04),
            },
          }}
        >
          {accountIcon(24)}
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography
              sx={{
                fontFamily: FONT_BODY,
                fontWeight: 600,
                fontSize: '0.8125rem',
                lineHeight: 1.2,
                color: mainView === 'account' ? 'primary.main' : 'text.primary',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {user ? user.displayName : t('Account', 'Compte', 'Konto')}
            </Typography>
            <Typography
              sx={{
                fontFamily: FONT_MONO,
                fontSize: '0.6875rem',
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'text.disabled',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {user ? t('Account', 'Compte', 'Konto') : t('Sign in', 'Connexion', 'Anmelden')}
            </Typography>
          </Box>
        </ButtonBase>
      </Box>
    </Box>
  );
}
