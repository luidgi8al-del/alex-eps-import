/** Les noms internes du formulaire ne sont pas des colonnes de la base. */
export function normalizeRecordShape(entity, data) {
  if (entity !== 'period_activities' || !data || typeof data !== 'object') return data;
  const normalized = { ...data };
  for (const [alias, column] of [['activity', 'apsa_name'], ['installation', 'installation_name']]) {
    if (!Object.prototype.hasOwnProperty.call(normalized, column) && Object.prototype.hasOwnProperty.call(normalized, alias)) normalized[column] = normalized[alias];
    delete normalized[alias];
  }
  return normalized;
}
