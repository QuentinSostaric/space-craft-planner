import { Box, Typography, Divider } from '../ui/system';
import { PageHeader, PageLayout } from './ui/page';
import { useI18n } from '../i18n/I18nContext';
import { AppToggleGroup } from './ui/controls';
import { readAnalyticsConsent, setAnalyticsConsent, type AnalyticsConsent } from '../analytics/posthog';
import { useState } from 'react';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box component="section" sx={{ mb: 3 }}>
      <Typography variant="h6" sx={{ fontWeight: 600, mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary', mb: 1, lineHeight: 1.7 }}>
      {children}
    </Typography>
  );
}

function Ul({ children }: { children: React.ReactNode }) {
  return (
    <Box component="ul" sx={{ m: 0, pl: 2.5, mb: 1 }}>
      {children}
    </Box>
  );
}

function Li({ children }: { children: React.ReactNode }) {
  return (
    <Typography component="li" variant="body2" sx={{ color: 'text.secondary', mb: 0.5, lineHeight: 1.7 }}>
      {children}
    </Typography>
  );
}

function AnalyticsPreference() {
  const { t } = useI18n();
  const [consent, setConsent] = useState<AnalyticsConsent>(readAnalyticsConsent);
  const choose = (next: Exclude<AnalyticsConsent, null>) => {
    setAnalyticsConsent(next);
    setConsent(next);
  };
  const status = consent === null
    ? t('Choose whether to enable optional usage analytics.', 'Choisissez si vous souhaitez activer les statistiques d’usage facultatives.', 'Wähle, ob optionale Nutzungsanalysen aktiviert werden sollen.')
    : null;
  const current = consent === 'granted'
    ? t('essential + analytics', 'essentiel + statistiques', 'erforderlich + Analysen')
    : consent === 'denied' ? t('essential only', 'essentiel uniquement', 'nur erforderlich') : null;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
      {status && <Typography variant="body2" sx={{ color: 'text.secondary', mr: 0.5 }}>{status}</Typography>}
      {/* Segmented control: the current choice is visible at a glance. */}
      <AppToggleGroup<'denied' | 'granted' | 'unset'>
        value={consent ?? 'unset'}
        options={[
          { value: 'denied', label: t('Essential only', 'Essentiel uniquement', 'Nur erforderlich') },
          { value: 'granted', label: t('Essential + analytics', 'Essentiel + statistiques', 'Erforderlich + Analysen') },
        ]}
        onValueChange={(value) => { if (value !== 'unset') choose(value); }}
        ariaLabel={t('Analytics preference', 'Préférence de statistiques', 'Analyse-Einstellung')}
        partSx={{ button: { minHeight: 34, px: 1.25, fontSize: '0.75rem', whiteSpace: 'nowrap' } }}
      />
      {current && (
        <Typography role="status" variant="body2" sx={{ color: 'text.secondary' }}>
          {t('Current choice', 'Choix actuel', 'Aktuelle Wahl')}{t(': ', '\u00a0: ', ': ')}<Box component="strong" sx={{ color: 'text.primary' }}>{current}</Box>
        </Typography>
      )}
    </Box>
  );
}

export function PrivacyPolicyPage() {
  const { t } = useI18n();

  return (
    <PageLayout width="reading" component="article">
      <PageHeader
        variant="reading"
        title={t('Privacy Policy', 'Politique de confidentialité', 'Datenschutzerklärung')}
        meta={t('Last updated: September 2026', 'Dernière mise à jour : septembre 2026', 'Letzte Aktualisierung: September 2026')}
      />

      <Divider />
      <Box>

        <Section title={t('1. Who we are', '1. Qui sommes-nous', '1. Wer wir sind')}>
          <P>
            {t(
              'Item Fabricator is an unofficial fan tool for Star Citizen players, created by ',
              'Item Fabricator est un outil de fan non officiel pour les joueurs de Star Citizen, créé par ',
              'Item Fabricator ist ein inoffizielles Fan-Tool für Star-Citizen-Spieler, erstellt von ',
            )}
            <Box component="a" sx={{ color: 'brand.blue', '&:hover': { textDecoration: 'underline' } }} href="https://x.com/ThSamon" target="_blank" rel="noopener noreferrer">@ThSamon</Box>
            {t(
              '. This site is not affiliated with Cloud Imperium Games.',
              '. Ce site n’est pas affilié à Cloud Imperium Games.',
              '. Diese Website ist nicht mit Cloud Imperium Games verbunden.',
            )}
          </P>
        </Section>

        <Section title={t('2. Data we collect', '2. Données collectées', '2. Erhobene Daten')}>
          <P>
            {t(
              'When you create an account via Discord OAuth, we collect and store:',
              'Lorsque vous créez un compte via Discord OAuth, nous collectons et stockons :',
              'Wenn Sie ein Konto über Discord OAuth erstellen, erheben und speichern wir:',
            )}
          </P>
          <Ul>
            <Li>
              <strong>{t('Discord profile', 'Profil Discord', 'Discord-Profil')}</strong>
              {t(
                ': your username, display name, and avatar URL, used solely to identify your account.',
                ' : votre nom d’utilisateur, votre nom d’affichage et l’URL de votre avatar, utilisés uniquement pour identifier votre compte.',
                ': Benutzername, Anzeigename und Avatar-URL, ausschließlich zur Kontoidentifikation.',
              )}
            </Li>
            <Li>
              <strong>{t('Game data you save', 'Données de jeu sauvegardées', 'Gespeicherte Spieldaten')}</strong>
              {t(
                ': your favorite blueprints, planner goals and tasks, resource inventory, and organization memberships.',
                ' : vos plans favoris, vos objectifs et tâches de planification, votre inventaire de ressources et vos adhésions à des organisations.',
                ': Lieblings-Blueprints, Planungsziele und -aufgaben, Ressourceninventar und Organisationsmitgliedschaften.',
              )}
            </Li>
            <Li>
              <strong>{t('RSI profile link', 'Lien de profil RSI', 'RSI-Profilverknüpfung')}</strong>
              {t(
                ': if you choose to link your RSI account (via RSI profile verification or Citizen iD), we store your RSI handle and affiliated organizations.',
                ' : si vous liez votre compte RSI (via la vérification de profil RSI ou Citizen iD), nous stockons votre pseudo RSI et vos organisations affiliées.',
                ': Wenn Sie Ihr RSI-Konto verknüpfen (über RSI-Profilverifizierung oder Citizen iD), speichern wir Ihren RSI-Handle und zugehörige Organisationen.',
              )}
            </Li>
            <Li>
              <strong>{t('Session credentials', 'Identifiants de session', 'Sitzungsdaten')}</strong>
              {t(
                ': a signed session token stored in a browser cookie (web, expires after 30 days) or in your operating system\'s secure credential store and a local file (desktop app, expires after 7 days).',
                ' : un jeton de session signé stocké dans un cookie de navigateur (web, expire après 30 jours) ou dans le magasin d’identifiants sécurisé de votre système d’exploitation et un fichier local (application desktop, expire après 7 jours).',
                ': Ein signiertes Sitzungs-Token, gespeichert in einem Browser-Cookie (Web, läuft nach 30 Tagen ab) oder im sicheren Anmeldedatenspeicher des Betriebssystems und einer lokalen Datei (Desktop-App, läuft nach 7 Tagen ab).',
              )}
            </Li>
          </Ul>
          <P>
            {t(
              'Your browser\'s local storage also holds your language preference, color theme, navigation state, and cookie/data consent acknowledgement. This data never leaves your device.',
              'Le stockage local de votre navigateur contient également votre préférence de langue, votre thème de couleur, l’état de la navigation et votre consentement. Ces données ne quittent jamais votre appareil.',
              'Im lokalen Browserspeicher werden außerdem Spracheinstellung, Farbthema, Navigationsstatus und Einwilligung gespeichert. Diese Daten verlassen Ihr Gerät nie.',
            )}
          </P>
        </Section>

        <Section title={t('3. How we use your data', '3. Utilisation des données', '3. Verwendung der Daten')}>
          <P>
            {t(
              'We use your data to provide the service: synchronising your saved preferences across your devices and sessions. We do not sell or share your data for advertising.',
              'Nous utilisons vos données pour fournir le service : synchroniser vos préférences sauvegardées entre vos appareils et vos sessions. Nous ne vendons ni ne partageons vos données à des fins publicitaires.',
              'Wir verwenden Ihre Daten, um den Dienst bereitzustellen: gespeicherte Einstellungen über Geräte und Sitzungen zu synchronisieren. Wir verkaufen oder teilen Ihre Daten nicht für Werbung.',
            )}
          </P>
          <P>
            {t(
              'Community marketplace publication is optional and separate from organization sharing. When you publish, verified app members can see your public RSI handle and name, your selected blueprints, and the quantities and qualities of selected resource lots. Your Discord identity, organization memberships and unselected inventory are not included in these listings. LIVE and PTU selections are separate. You can withdraw your listings from Marketplace → My listings.',
              'La publication dans la marketplace communautaire est facultative et séparée des partages d’organisation. Lorsque vous publiez, les membres vérifiés de l’app peuvent voir votre handle et votre nom RSI publics, vos blueprints sélectionnés, ainsi que les quantités et qualités des lots choisis. Votre identité Discord, vos organisations et votre inventaire non sélectionné ne figurent pas dans ces annonces. Les sélections LIVE et PTU sont séparées. Vous pouvez retirer vos annonces depuis Marketplace → Mes annonces.',
              'Veröffentlichungen auf dem Community-Marktplatz sind freiwillig und getrennt von Organisationsfreigaben. Verifizierte App-Mitglieder sehen dabei Ihren öffentlichen RSI-Handle und Namen, ausgewählte Blueprints sowie Menge und Qualität ausgewählter Ressourcen. Discord-Identität, Mitgliedschaften und nicht ausgewähltes Inventar werden nicht veröffentlicht. LIVE- und PTU-Auswahlen sind getrennt. Unter Marktplatz → Meine Angebote können Sie Angebote zurückziehen.',
            )}
          </P>
          <P>
            {t(
              'Craft requests store the participants, requested blueprint, optional comment, resource arrangement and status so both players can follow the request. Blocking preferences are private. Marketplace reports store the reporter, reported player, selected reason and moderation status; they are available only to app moderators, not the reported player. Deleting your account removes your identity from reports you submitted; anonymized reports can remain for moderation.',
              'Les demandes de craft enregistrent les participants, le blueprint demandé, le commentaire facultatif, l’accord sur les ressources et le statut pour permettre leur suivi par les deux joueurs. Les préférences de blocage sont privées. Les signalements de marketplace enregistrent l’auteur, le joueur signalé, le motif choisi et le statut de modération ; ils sont accessibles uniquement aux modérateurs de l’app, pas au joueur signalé. La suppression de votre compte efface votre identité des signalements déposés ; les signalements anonymisés peuvent être conservés pour la modération.',
              'Craft-Anfragen speichern Beteiligte, Blueprint, optionalen Kommentar, Ressourcenabsprache und Status, damit beide Spieler die Anfrage verfolgen können. Blockiereinstellungen sind privat. Marktplatz-Meldungen speichern meldenden und gemeldeten Spieler, ausgewählten Grund und Moderationsstatus; sie sind nur für App-Moderatoren sichtbar, nicht für den gemeldeten Spieler. Bei Kontolöschung wird Ihre Identität aus eingereichten Meldungen entfernt; anonymisierte Meldungen können für Moderation erhalten bleiben.',
            )}
          </P>
          <P>
            {t(
              'If you opt in, we also collect limited usage analytics: feature events, page paths, app version, runtime, language, and a short technical error summary. Session recording, heatmaps, autocapture, advertising, and text capture are disabled.',
              "Si vous l'autorisez, nous collectons aussi des statistiques d'usage limitées : événements de fonctionnalité, chemins de page, version de l'app, environnement, langue et bref résumé d'erreur technique. L'enregistrement de session, les heatmaps, l'autocapture, la publicité et la capture de texte sont désactivés.",
              'Wenn Sie zustimmen, erfassen wir außerdem begrenzte Nutzungsanalysen: Funktionsereignisse, Seitenpfade, App-Version, Laufzeitumgebung, Sprache und eine kurze technische Fehlerzusammenfassung. Sitzungsaufzeichnung, Heatmaps, Autocapture, Werbung und Texterfassung sind deaktiviert.',
            )}
          </P>
        </Section>

        <Section title={t('4. Third-party services', '4. Services tiers', '4. Drittanbieter')}>
          <Ul>
            <Li>
              <strong>Discord</strong>
              {t(
                ': We use Discord OAuth to authenticate you. Discord collects data as described in its ',
                ' : nous utilisons Discord OAuth pour vous authentifier. Discord collecte des données conformément à sa ',
                ': Wir verwenden Discord OAuth zur Authentifizierung. Discord erhebt Daten gemäß seiner ',
              )}
              <Box component="a" sx={{ color: 'brand.blue', '&:hover': { textDecoration: 'underline' } }} href="https://discord.com/privacy" target="_blank" rel="noopener noreferrer">
                {t('Privacy Policy', 'politique de confidentialité', 'Datenschutzrichtlinie')}
              </Box>
              {'.'}
            </Li>
            <Li>
              <strong>Cloudflare</strong>
              {t(
                ': Our backend runs on Cloudflare Workers and stores account data in Cloudflare R2. See Cloudflare\'s ',
                ' : notre backend fonctionne sur Cloudflare Workers et stocke les données de compte dans Cloudflare R2. Voir la ',
                ': Unser Backend läuft auf Cloudflare Workers und speichert Kontodaten in Cloudflare R2. Siehe die ',
              )}
              <Box component="a" sx={{ color: 'brand.blue', '&:hover': { textDecoration: 'underline' } }} href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">
                {t('Privacy Policy', 'politique de confidentialité de Cloudflare', 'Datenschutzrichtlinie von Cloudflare')}
              </Box>
              {'.'}
            </Li>
            <Li>
              <strong>PostHog</strong>
              {t(
                ': if you allow optional usage analytics, we use PostHog EU to process the limited product events described above.',
                " : si vous autorisez les statistiques d'usage optionnelles, nous utilisons PostHog EU pour traiter les événements produit limités décrits ci-dessus.",
                ': Wenn Sie optionalen Nutzungsanalysen zustimmen, verwenden wir PostHog EU zur Verarbeitung der oben beschriebenen begrenzten Produkt-Ereignisse.',
              )}
            </Li>
          </Ul>
        </Section>

        <Section title={t('5. Optional analytics', '5. Statistiques optionnelles', '5. Optionale Analysen')}>
          <P>
            {t(
              'You can change this choice at any time. Essential storage remains available whether or not you allow analytics.',
              "Vous pouvez modifier ce choix à tout moment. Le stockage essentiel reste disponible, que vous autorisiez ou non les statistiques.",
              'Sie können diese Auswahl jederzeit ändern. Wesentlicher Speicher bleibt verfügbar, unabhängig davon, ob Sie Analysen erlauben.',
            )}
          </P>
          <AnalyticsPreference />
        </Section>

        <Section title={t('6. Your rights', '6. Vos droits', '6. Ihre Rechte')}>
          <P>
            {t(
              'You can delete your account and all associated data at any time from the Account page. Deletion is immediate and permanent.',
              'Vous pouvez supprimer votre compte et toutes les données associées à tout moment depuis la page Compte. La suppression est immédiate et définitive.',
              'Sie können Ihr Konto und alle zugehörigen Daten jederzeit über die Kontoseite löschen. Die Löschung erfolgt sofort und dauerhaft.',
            )}
          </P>
          <P>
            {t(
              'You may also contact us (see below) to request access to, correction, or portability of your personal data.',
              'Vous pouvez également nous contacter (voir ci-dessous) pour demander l’accès, la correction ou la portabilité de vos données personnelles.',
              'Sie können uns auch kontaktieren (siehe unten), um Zugang zu Ihren personenbezogenen Daten, deren Berichtigung oder Übertragbarkeit zu beantragen.',
            )}
          </P>
        </Section>

        <Section title={t('7. Contact', '7. Contact', '7. Kontakt')}>
          <P>
            {t(
              'For privacy-related inquiries, open an issue on ',
              'Pour toute question relative à la vie privée, ouvrez une issue sur ',
              'Für datenschutzbezogene Anfragen öffnen Sie ein Issue auf ',
            )}
            <Box component="a" sx={{ color: 'brand.blue', '&:hover': { textDecoration: 'underline' } }} href="https://github.com/QuentinSostaric/space-craft-planner" target="_blank" rel="noopener noreferrer">
              GitHub
            </Box>
            {t(
              ' or reach out to ',
              ' ou contactez ',
              ' oder kontaktieren Sie ',
            )}
            <Box component="a" sx={{ color: 'brand.blue', '&:hover': { textDecoration: 'underline' } }} href="https://x.com/ThSamon" target="_blank" rel="noopener noreferrer">
              @ThSamon
            </Box>
            {t(' on X.', ' sur X.', ' auf X.')}
          </P>
        </Section>
      </Box>
    </PageLayout>
  );
}
