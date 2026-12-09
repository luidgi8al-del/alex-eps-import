/** Les noms internes du formulaire ne sont pas des colonnes de la base. */
export function normalizeRecordShape(entity, data) {
  if (entity === 'eps_test_sessions' && data && typeof data === 'object') {
    const normalized = { ...data };
    if (typeof normalized.created_at === 'string' && !/^\d+$/.test(normalized.created_at)) {
      const timestamp = Date.parse(normalized.created_at);
      if (Number.isFinite(timestamp)) normalized.created_at = timestamp;
    }
    return normalized;
  }
  if (entity !== 'period_activities' || !data || typeof data !== 'object') return data;
  const normalized = { ...data };
  for (const [alias, column] of [['activity', 'apsa_name'], ['installation', 'installation_name']]) {
    if (!Object.prototype.hasOwnProperty.call(normalized, column) && Object.prototype.hasOwnProperty.call(normalized, alias)) normalized[column] = normalized[alias];
    delete normalized[alias];
  }
  return normalized;
}
