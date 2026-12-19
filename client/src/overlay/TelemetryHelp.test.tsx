import { describe, expect, it } from 'vitest';
import { renderWithProviders, screen } from '../test/render';
import { LS_KEYS } from '../types';
import { TelemetryHelp } from './TelemetryHelp';

function row(label: string) {
  return screen.getByText(label).parentElement;
}

describe('read-only telemetry settings', () => {
  it('distinguishes setup guidance from confirmed stream evidence and clears it on disconnect', () => {
    const help = (receiving: boolean, debugInfo: boolean | null) =>
      <TelemetryHelp showPassphrase={!receiving} receiving={receiving} debugInfo={debugInfo} />;
    const page = renderWithProviders(help(false, null));
    expect(row('Local Services Access')).toHaveTextContent('Local Only suggested');
    expect(row('Game Telemetry')).toHaveTextContent('Yes required');
    expect(row('Game Telemetry Actions')).toHaveTextContent('Not reported');
    expect(row('Game Telemetry Debug Info')).toHaveTextContent('Optional');
    expect(screen.queryByText('No')).toBeNull();
    page.rerender(help(true, true));
    expect(row('Game Telemetry')).toHaveTextContent('Stream received');
    expect(row('Game Telemetry Actions')).toHaveTextContent('Not reported');
    expect(row('Game Telemetry Debug Info')).toHaveTextContent('Detected');
    expect(screen.queryByText('Game Telemetry Passphrase')).toBeNull();
    page.rerender(help(true, false));
    expect(row('Game Telemetry Debug Info')).toHaveTextContent('Not received');
    page.rerender(help(true, null));
    expect(row('Game Telemetry Debug Info')).toHaveTextContent('Optional');
    page.rerender(help(false, true));
    expect(screen.queryByText('Stream received')).toBeNull();
    expect(screen.queryByText('Detected')).toBeNull();
    expect(screen.getByText('Game Telemetry Passphrase')).toBeInTheDocument();
  });

  it.each([
    ['fr', 'Flux reçu', 'Non communiqué', 'Détecté'],
    ['de', 'Daten empfangen', 'Nicht gemeldet', 'Erkannt'],
  ])('keeps game labels and translates status to %s', (lang, stream, actions, debug) => {
    localStorage.setItem(LS_KEYS.LANG, JSON.stringify(lang));
    renderWithProviders(<TelemetryHelp showPassphrase={false} receiving debugInfo />);
    expect(row('Game Telemetry')).toHaveTextContent(stream);
    expect(row('Game Telemetry Actions')).toHaveTextContent(actions);
    expect(row('Game Telemetry Debug Info')).toHaveTextContent(debug);
  });
});
