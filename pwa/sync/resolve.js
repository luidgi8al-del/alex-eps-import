import { SYNC_STATE } from "../core/constants.js";
import { publishSyncState } from "../core/events.js";
import { saveLocalRecord } from "../storage/records.js";
import { enqueueOperation, countPendingOperations } from "./outbox.js";
import { countConflicts, listConflicts, removeConflict } from "./conflicts.js";
import { changedFieldsBetween, chooseConflictVersion } from "./merge.js";
import { generationLocale, assertGeneration } from "../storage/database.js";
import { normalizeRecordShape } from './record-shape.js';

/**
 * Applique la decision prise sur un conflit et remet la version choisie en route.
 *
 * Sans ce module, un conflit etait un cul-de-sac : le moteur retirait l'operation de la file, si
 * bien que la saisie hors ligne n'etait jamais renvoyee. Elle survivait dans la fiche de conflit,
 * mais rien ne pouvait l'en sortir - une modification faite dans le gymnase disparaissait sans que
 * personne ne s'en apercoive.
 *
 * La nouvelle operation part de la version du serveur : c'est ce qui empeche le meme conflit de se
 * redeclencher indefiniment au prochain envoi.
 */
export async function resolveConflict(conflictId, choice, customData, generation = generationLocale()) {
  assertGeneration(generation);
  const conflit = (await listConflicts()).find(item => item.conflictId === conflictId);
  assertGeneration(generation);
  if (!conflit) throw new Error("Conflit introuvable : il a peut-être déjà été résolu.");

  const candidate = chooseConflictVersion(conflit, choice, customData);
  const deleted = choice === "local" ? (conflit.localDeleted ?? candidate == null)
    : choice === "server" ? Boolean(conflit.serverDeleted || candidate?.deleted) : Boolean(candidate?.deleted);
  const retenue = { ...(candidate || conflit.baseData || conflit.serverData || {}) };
  if (deleted || conflit.overlappingFields.includes("__deleted__") || "deleted" in retenue) retenue.deleted = deleted;

  // Garder la version du serveur ne demande aucun envoi : elle y est deja.
  if (choice === "server") {
    await saveLocalRecord({
      entity: conflit.entity, id: conflit.id, data: conflit.serverData,
      version: conflit.serverVersion, updatedAt: conflit.serverModifiedAt, deleted
    }, generation);
    await removeConflict(conflictId, generation);
    return publierEtat({ resolu: conflictId, envoye: false }, generation);
  }

  const champsModifies = changedFieldsBetween(conflit.serverData, retenue);
  await saveLocalRecord({
    entity: conflit.entity, id: conflit.id, data: retenue,
    version: conflit.serverVersion, updatedAt: new Date().toISOString(), deleted
  }, generation);
  // Rien ne differe de ce que le serveur porte deja : inutile de lui renvoyer la meme chose.
  if (champsModifies.length === 0) {
    await removeConflict(conflictId, generation);
    return publierEtat({ resolu: conflictId, envoye: false }, generation);
  }

  await enqueueOperation({
    entity: conflit.entity, id: conflit.id, action: deleted ? "delete" : "upsert",
    baseVersion: conflit.serverVersion, baseData: conflit.serverData, data: retenue,
    changedFields: champsModifies, authorId: conflit.localAuthorId
  }, generation);
  await removeConflict(conflictId, generation);
  return publierEtat({ resolu: conflictId, envoye: true }, generation);
}

/**
 * Resolution champ par champ : pour chaque champ en desaccord, "local" ou "server".
 * Les champs hors conflit gardent la valeur du serveur, deja fusionnee par le moteur.
 */
export function buildFieldChoice(conflit, choixParChamp = {}) {
  const resultat = { ...conflit.serverData };
  // Les modifications locales sans désaccord ne doivent pas disparaître lors de l'arbitrage.
  for (const champ of changedFieldsBetween(conflit.baseData || {}, conflit.localData || {})) {
    if (["id", "version", "created_at", "updated_at"].includes(champ) || conflit.overlappingFields.includes(champ)) continue;
    if (Object.prototype.hasOwnProperty.call(conflit.localData || {}, champ)) resultat[champ] = conflit.localData[champ];
    else delete resultat[champ];
  }
  conflit.overlappingFields.forEach(champ => {
    if (champ === "__deleted__") {
      resultat.deleted = choixParChamp[champ] === "local"
        ? (conflit.localDeleted ?? conflit.localData == null) : Boolean(conflit.serverDeleted || conflit.serverData?.deleted);
      return;
    }
    if (choixParChamp[champ] !== "local") return;
    if (Object.prototype.hasOwnProperty.call(conflit.localData, champ)) resultat[champ] = conflit.localData[champ];
    else delete resultat[champ];
  });
  return resultat;
}

/**
 * Prend acte d'un refus definitif.
 *
 * Il n'y a rien a decider : le serveur n'acceptera pas cette saisie de ce compte. Reste a remettre
 * la fiche dans un etat honnete. Quand le serveur porte une version, elle fait foi. Quand il n'en
 * porte aucune - creation refusee, ou ligne rendue invisible par les regles de securite - la fiche
 * locale est marquee supprimee : la laisser affichee ferait croire a une donnee partagee qui
 * n'existe pour personne d'autre.
 */
export async function acknowledgeRejection(conflictId) {
  const generation = generationLocale();
  const refus = (await listConflicts()).find(item => item.conflictId === conflictId);
  assertGeneration(generation);
  if (!refus) throw new Error("Refus introuvable : il a peut-être déjà été traité.");

  if (refus.serverData) {
    await saveLocalRecord({
      entity: refus.entity, id: refus.id, data: refus.serverData,
      version: refus.serverVersion, updatedAt: refus.serverModifiedAt, deleted: Boolean(refus.serverDeleted || refus.serverData?.deleted)
    }, generation);
  } else {
    await saveLocalRecord({
      entity: refus.entity, id: refus.id, data: refus.localData,
      version: refus.baseVersion, updatedAt: new Date().toISOString(), deleted: true
    }, generation);
  }
  await removeConflict(conflictId, generation);
  return publierEtat({ refusPrisEnCompte: conflictId, envoye: false }, generation);
}

/** Remet une saisie refusée dans la file après correction d'une règle serveur. */
export async function retryRejection(conflictId, generation = generationLocale()) {
  assertGeneration(generation);
  const refus = (await listConflicts()).find(item => item.conflictId === conflictId && item.kind === "refus");
  assertGeneration(generation);
  if (!refus) throw new Error("Refus introuvable : il a peut-être déjà été traité.");
  const data = normalizeRecordShape(refus.entity, refus.entity === "evaluation_scores"
    ? { ...refus.baseData, ...refus.serverData, ...refus.localData }
    : refus.localData);
  const baseData = normalizeRecordShape(refus.entity, refus.serverData || refus.baseData || null);
  if (refus.entity === "evaluation_scores") {
    for (const field of ["user_id", "criterion_id", "student_id"]) {
      if (!data[field]) throw new Error(`Impossible de relancer la note : ${field} manque dans les versions conservées.`);
    }
  }
  const deleted = Boolean(refus.localDeleted || data?.deleted);
  await saveLocalRecord({
    entity: refus.entity, id: refus.id, data,
    version: refus.serverVersion || refus.baseVersion || 0,
    updatedAt: new Date().toISOString(), deleted
  }, generation);
  await enqueueOperation({
    entity: refus.entity, id: refus.id, action: deleted ? "delete" : "upsert",
    baseVersion: refus.serverVersion || refus.baseVersion || 0,
    baseData,
    data,
    changedFields: ["evaluation_scores", "period_activities"].includes(refus.entity)
      ? changedFieldsBetween(baseData || {}, data)
      : refus.overlappingFields || Object.keys(refus.localData || {}),
    authorId: refus.localAuthorId
  }, generation);
  await removeConflict(conflictId, generation);
  return publierEtat({ refusRelance: conflictId, envoye: true }, generation);
}

/** Relance tous les refus en respectant leurs dépendances : séance avant présences. */
export async function retryAllRejections() {
  const generation = generationLocale();
  const refus = (await listConflicts()).filter(item => item.kind === "refus").sort((a, b) => {
    const priorite = entity => ["unss_sessions", "eps_test_sessions"].includes(entity) ? 0 : ["unss_attendance", "eps_test_results"].includes(entity) ? 1 : 2;
    return priorite(a.entity) - priorite(b.entity) || String(a.detectedAt).localeCompare(String(b.detectedAt));
  });
  assertGeneration(generation);
  for (const item of refus) await retryRejection(item.conflictId, generation);
  return { relances: refus.length };
}

/** Abandonne un conflit sans rien renvoyer : la version du serveur fait foi. */
export async function discardConflict(conflictId) {
  return resolveConflict(conflictId, "server");
}

/**
 * Tranche d'un coup toutes les fiches a arbitrer, avec le meme choix ("local" ou "server").
 *
 * Reste une decision explicite - un seul geste, mais pris consciemment, pas une case cochee
 * d'avance qui filerait en silence. Utile quand une meme cause (ex. un appareil qui n'avait pas
 * synchronise depuis un moment) fait apparaitre plusieurs fiches a trancher d'un coup : les
 * reprendre une par une n'apporte rien de plus qu'un choix repete identique a chaque fois.
 */
export async function resolveAllConflicts(choice) {
  const generation = generationLocale();
  const items = (await listConflicts()).filter(item => item.kind !== "refus");
  assertGeneration(generation);
  for (const item of items) await resolveConflict(item.conflictId, choice, undefined, generation);
  return { resolus: items.length };
}

async function publierEtat(detail, generation) {
  const conflicts = await countConflicts();
  const pending = await countPendingOperations();
  assertGeneration(generation);
  const etat = conflicts ? SYNC_STATE.CONFLICT : pending ? SYNC_STATE.PENDING : SYNC_STATE.SYNCED;
  return publishSyncState(etat, { conflicts, pending, ...detail });
}
