/** The Reputation page saves numeric points, while the planners store editable input strings. */
export function readMissionRouteSettings(key: string): Record<string, unknown> {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    if (Number.isFinite(saved.current)) saved.current = String(saved.current);
    return saved;
  } catch {
    // Let the next edit replace malformed JSON instead of blocking every subsequent save.
    return {};
  }
}
