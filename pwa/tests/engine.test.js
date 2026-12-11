/**
 * Tests du moteur hors connexion : file d'attente, reprises, fusion, conflits.
 *
 * Ce que merge.test.mjs couvrait tenait en deux cas de fusion. Ici on exerce le chemin complet -
 * une saisie hors ligne, son envoi, son echec, sa reprise, sa fusion avec le serveur - parce que
 * c'est la que se perdent les donnees, pas dans une comparaison de champs.
 */
import { test, assert, assertEgal, assertRejette, lancer } from "./harness.js";
import { STORES, SYNC_STATE } from "../core/constants.js";
import { transaction, getMeta, setMeta } from "../storage/database.js";
import { listLocalRecords, readLocalRecord, saveLocalRecord, removeAllLocalData, countLocalRecords } from "../storage/records.js";
import { saveOfflineEdit, saveOfflineDeletion } from "../sync/local-edits.js";
import { countPendingOperations, pendingOperations, operationsForRecord, deferOperation } from "../sync/outbox.js";
import { countConflicts, listConflicts, storeRejection, storeConflict, listResolvedConflicts } from "../sync/conflicts.js";
import { resolveConflict, buildFieldChoice, acknowledgeRejection, retryRejection, resolveAllConflicts } from "../sync/resolve.js";
import { OfflineSyncEngine, serverIsClearlyOlder } from "../sync/engine.js";
import { currentSyncState } from "../core/events.js";
import { serverIsClearlyOlderThanStoredConflict, mountConflictDialog } from "../ui/conflict-dialog.js";

/** Table rase entre deux cas : un reste de file d'attente fausserait le suivant. */
export async function viderTout() {
  await transaction(Object.values(STORES), "readwrite", stores =>
    Object.values(STORES).forEach(nom => stores[nom].clear()));
}

/** Serveur simule : on lui dicte ce qu'il renvoie, et on lit ce qu'il a recu. */
function serveurFactice({ pages = [], reponsePush } = {}) {
  const recu = [];
  let index = 0;
  return {
    recu,
    async pullChanges() { return pages[index++] || { records: [], hasMore: false }; },
    async pushOperation(operation) {
      recu.push(operation);
      return reponsePush ? reponsePush(operation) : { status: "ok", record: null };
    }
  };
}

const eleve = { nom: "Dupont", division: "2.1", mail: "d@ex.fr" };

test("inscription AS : certificat et paiement manquants ne sont pas de faux conflits", async () => {
  const original = { id: "1", version: 4, licensed: false, medical_certificate_missing: false, payment_missing: false };
  await saveOfflineEdit({ entity: "unss_students", id: "1", originalData: original,
    data: { ...original, licensed: true, medical_certificate_missing: true, payment_missing: true } });
  const serverRecord = { entity: "unss_students", id: "1", version: 5,
    data: { ...original, version: 5 }, updatedAt: "2026-09-15T20:49:00Z" };
  const serveur = serveurFactice({ pages: [{ records: [serverRecord], hasMore: false }] });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 0, "inscription simple sans conflit");
  assertEgal(serveur.recu[0].data.licensed, true, "licence conservée");
  assertEgal(serveur.recu[0].data.medical_certificate_missing, true, "certificat manquant conservé");
  assertEgal(serveur.recu[0].data.payment_missing, true, "paiement manquant conservé");
});

test("fiche ouverte avant le cache : une modification simple ne crée aucun conflit", async () => {
  const original = { id: "1", version: 4, host_available: false, division: "2.1" };
  await saveOfflineEdit({ entity: "unss_students", id: "1", originalData: original,
    data: { ...original, host_available: true } });
  const [operation] = await pendingOperations();
  assertEgal(operation.baseVersion, 4, "version réellement affichée");
  assertEgal(operation.baseData, original, "référence conservée sans cache initial");
  assertEgal(operation.changedFields, ["host_available"], "seul le champ saisi change");
  const serverRecord = { entity: "unss_students", id: "1", version: 5,
    data: { ...original, version: 5 }, updatedAt: "2026-09-15T20:50:00Z" };
  const serveur = serveurFactice({ pages: [{ records: [serverRecord], hasMore: false }] });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 0, "aucun faux conflit");
  assertEgal(serveur.recu[0].data.host_available, true, "modification envoyée");
});

test("formulaire ouvert pendant une réception : conserve la modification du collègue", async () => {
  const original = { id: "1", version: 1, host_available: false, division: "2.1" };
  const distant = { ...original, version: 2, division: "2.2" };
  await saveLocalRecord({ entity: "unss_students", id: "1", version: 2, data: distant });
  await saveOfflineEdit({ entity: "unss_students", id: "1", originalData: original,
    data: { ...original, host_available: true } });
  const serveur = serveurFactice({ pages: [{ records: [{ entity: "unss_students", id: "1", version: 2,
    data: distant }], hasMore: false }] });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 0, "champs différents fusionnés");
  assertEgal(serveur.recu[0].data.division, "2.2", "division du collègue conservée");
  assertEgal(serveur.recu[0].data.host_available, true, "hébergement local conservé");
});

test("référence du formulaire : deux divisions incompatibles demandent un choix", async () => {
  const original = { id: "1", version: 1, division: "2.1" };
  const distant = { ...original, version: 2, division: "2.2" };
  await saveLocalRecord({ entity: "unss_students", id: "1", version: 2, data: distant });
  await saveOfflineEdit({ entity: "unss_students", id: "1", originalData: original,
    data: { ...original, division: "2.3" } });
  const serveur = serveurFactice({ pages: [{ records: [{ entity: "unss_students", id: "1", version: 2,
    data: distant }], hasMore: false }] });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 1, "vrai désaccord protégé");
  assertEgal(serveur.recu.length, 0, "aucune version écrasée");
});

test("une ancienne date sans changement métier ne crée pas de faux conflit", async () => {
  const now = Date.parse("2026-10-02T00:30:00Z");
  assert(serverIsClearlyOlder(
    { baseVersion: 1, baseData: {value:0}, data:{value:1}, createdAt: "2026-10-02T00:27:00Z" },
    { version: 1, data:{value:0}, updatedAt: "2026-09-15T22:47:00Z" },
    now
  ), "la révision de base connue ne comporte aucun changement concurrent");
  assert(!serverIsClearlyOlder(
    { baseVersion:1,baseData:{value:0},data:{value:1},createdAt:"2026-10-02T00:27:00Z" },
    { version:2,data:{value:2},updatedAt:"2026-09-15T22:47:00Z" }, now
  ), "une nouvelle révision à date ancienne n'est pas une vieille réponse");
  assert(!serverIsClearlyOlder({createdAt:"2026-10-02T00:27:00Z"}, {updatedAt:"2026-09-15T22:47:00Z"}, now),
    "les dates seules ne prouvent jamais l'absence de conflit");

  const original = { id: "1", version: 1, host_available: false };
  await saveOfflineEdit({ entity: "unss_students", id: "1", originalData: original,
    data: { ...original, host_available: true } });
  const serveur = serveurFactice({ pages: [{ records: [{
    entity: "unss_students", id: "1", version: 2,
    updatedAt: "2026-09-15T22:47:00Z",
    data: { ...original, version: 2 }
  }], hasMore: false }] });

  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 0, "l'ancienne copie serveur ne doit plus ouvrir la fenêtre");
  assertEgal(serveur.recu[0].data.host_available, true, "la saisie récente doit être envoyée");
});

test("une version serveur récente conserve la protection contre les vrais conflits", async () => {
  const now = Date.parse("2026-10-02T00:30:00Z");
  assert(!serverIsClearlyOlder(
    { createdAt: "2026-10-02T00:27:00Z" },
    { updatedAt: "2026-10-02T00:29:00Z" },
    now
  ), "une modification serveur récente ne doit pas être écrasée automatiquement");
});

test("un faux conflit déjà enregistré est reconnu au prochain affichage", async () => {
  const now = Date.parse("2026-10-02T00:35:00Z");
  assert(serverIsClearlyOlderThanStoredConflict({
    kind: "conflict",
    baseVersion:1,serverVersion:2,baseData:{value:0},localData:{value:1},serverData:{value:0},
    localModifiedAt: "2026-10-02T00:31:00Z",
    serverModifiedAt: "2026-09-15T22:47:00Z"
  }, now), "l'ancien conflit conservé dans la PWA doit être résolu automatiquement");
});

test("nouvelle révision à vieille date : collision préservée à la descente et dans le panneau", async () => {
  const base={id:'late-collision',version:1,points:4};
  await saveOfflineEdit({entity:'test',id:base.id,originalData:base,data:{...base,points:7}});
  const distant={entity:'test',id:base.id,version:2,updatedAt:'2020-01-01T00:00:00Z',data:{...base,version:2,points:9}};
  const adapter=serveurFactice({pages:[{records:[distant],hasMore:false}]});
  await new OfflineSyncEngine({adapter}).sync();
  assertEgal(adapter.recu.length,0,'aucun écrasement automatique');
  const [conflict]=await listConflicts();
  assertEgal(conflict.localData.points,7,'version locale conservée');
  assertEgal(conflict.serverData.points,9,'version distante conservée');
  assert(!serverIsClearlyOlderThanStoredConflict(conflict),'le panneau ne contourne pas la protection du moteur');
  const panel=document.createElement('div');
  await mountConflictDialog(panel)();
  assertEgal(await countConflicts(),1,'ouvrir le panneau ne tranche pas une collision');
  assertEgal(await countPendingOperations(),0,'pas de renvoi silencieux après ouverture');
});

test("nouvelle révision à vieille date : collision préservée après refus 409", async () => {
  const base={id:'late-409',version:1,points:4};
  await saveOfflineEdit({entity:'test',id:base.id,originalData:base,data:{...base,points:7}});
  const adapter=serveurFactice({reponsePush:()=>({status:'conflict',serverRecord:{entity:'test',id:base.id,version:2,updatedAt:'2020-01-01T00:00:00Z',data:{...base,version:2,points:9}}})});
  await new OfflineSyncEngine({adapter}).sync();
  assertEgal(adapter.recu.length,1,'pas de deuxième tentative écrasant la nouvelle révision');
  const [conflict]=await listConflicts();
  assertEgal([conflict.localData.points,conflict.serverData.points],[7,9],'les deux notes survivent au 409');
});

test("ancienne réponse : une révision connue ne recule jamais", async () => {
  const known={id:'known',version:3,points:4,comment:'dernier commentaire'};
  await saveLocalRecord({entity:'test',id:known.id,version:3,data:known});
  await saveOfflineEdit({entity:'test',id:known.id,data:{...known,points:7}});
  const adapter=serveurFactice({pages:[{records:[{entity:'test',id:known.id,version:2,updatedAt:'2020-01-01T00:00:00Z',data:{...known,version:2,comment:'ancien commentaire'}}],hasMore:false}]});
  await new OfflineSyncEngine({adapter}).sync();
  assertEgal(adapter.recu[0].baseVersion,3,'la version de base reste la dernière connue');
  assertEgal(adapter.recu[0].data.comment,'dernier commentaire','un champ non modifié ne revient pas en arrière');
});

test("faux conflit ancien : fusion automatique conserve aussi les champs serveur non concurrents", async () => {
  const base={id:'false-conflict',value:0,comment:'base'};
  await storeConflict({operation:{entity:'test',id:base.id,recordKey:'test:'+base.id,opId:'false-conflict',baseVersion:1,baseData:base,data:{...base,value:1},changedFields:['value'],createdAt:new Date().toISOString()},
    serverRecord:{version:2,updatedAt:'2020-01-01T00:00:00Z',data:{...base,comment:'serveur'}},overlappingFields:['version']});
  const panel=document.createElement('div');
  await mountConflictDialog(panel)();
  assertEgal(await countConflicts(),0,'le faux conflit ne demande pas de choix inutile');
  const [op]=await pendingOperations();
  assertEgal([op.data.value,op.data.comment],[1,'serveur'],'valeur locale et champ serveur tous deux conservés');
  const [archive]=await listResolvedConflicts();
  assertEgal([archive.localData.value,archive.serverData.comment],[1,'serveur'],'les versions originales restent récupérables');
});

// ---------------------------------------------------------------- file d'attente

test("une saisie hors ligne est conservee et mise en attente", async () => {
  const { changed, operation } = await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve, authorId: "moi" });
  assert(changed, "la saisie aurait du etre retenue");
  assertEgal(operation.changedFields, ["division", "mail", "nom"], "champs modifies");
  assertEgal(await countPendingOperations(), 1, "une operation en attente");
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data, eleve, "la fiche doit etre lisible hors connexion");
});

test("resaisir la meme valeur ne cree pas d'operation", async () => {
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  const seconde = await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve } });
  assert(!seconde.changed, "aucun changement ne devait etre detecte");
  assertEgal(await countPendingOperations(), 1, "la file ne doit pas grossir pour rien");
});

test("les donnees sont rangees en clair, comme decide", async () => {
  // Choix assume : le chiffrement precedent gardait sa cle dans la meme base que les donnees, donc
  // ne protegeait de rien, et coutait un dechiffrement par fiche a chaque affichage. Ce test fige
  // la decision, pour qu'un retour en arriere soit delibere et non accidentel.
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  const lignes = await new Promise(resolve => {
    const requete = indexedDB.open("eps-lvh-offline");
    requete.onsuccess = () => {
      const tx = requete.result.transaction(STORES.RECORDS, "readonly");
      tx.objectStore(STORES.RECORDS).getAll().onsuccess = e => resolve(e.target.result);
    };
  });
  assert(JSON.stringify(lignes).includes("Dupont"), "la fiche doit etre rangee telle quelle");
  const relue = await readLocalRecord("eleve", "1");
  assertEgal(relue.data, eleve, "et rester relisible par le moteur");
});

// ---------------------------------------------------------------- envoi et reprises

test("un envoi reussi vide la file", async () => {
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  const serveur = serveurFactice({ reponsePush: () => ({ status: "ok" }) });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countPendingOperations(), 0, "la file doit etre vide apres envoi");
  assertEgal(serveur.recu.length, 1, "une operation envoyee");
  assertEgal(currentSyncState().state, SYNC_STATE.SYNCED, "etat final");
});

test("un envoi qui echoue garde la saisie et la reporte", async () => {
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  const serveur = serveurFactice({ reponsePush: () => { throw new Error("reseau coupe"); } });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countPendingOperations(), 1, "la saisie ne doit pas disparaitre");
  const [operation] = await operationsForRecord("eleve:1");
  assertEgal(operation.attempts, 1, "une tentative comptee");
  assert(Date.parse(operation.retryAt) > Date.now(), "la reprise doit etre repoussee dans le futur");
  assertEgal(currentSyncState().state, SYNC_STATE.PENDING, "etat final");
});

test("une operation reportee n'est pas reprise avant l'heure", async () => {
  const { operation } = await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  await deferOperation({ ...operation, baseData: {}, data: eleve }, new Error("coupure"));
  const pretes = await pendingOperations();
  assertEgal(pretes.length, 0, "rien ne doit etre pret tout de suite");
  assertEgal(await countPendingOperations(), 1, "mais l'operation reste en file");
});

test("le report s'allonge a chaque echec, sans depasser le plafond", async () => {
  const { operation } = await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve });
  let courante = { ...operation, baseData: {}, data: eleve };
  const attentes = [];
  for (let i = 0; i < 12; i++) {
    const avant = Date.now();
    await deferOperation(courante, new Error("coupure"));
    [courante] = await operationsForRecord("eleve:1");
    courante = { ...courante, baseData: {}, data: eleve };
    attentes.push(Date.parse(courante.retryAt) - avant);
  }
  assert(attentes[1] > attentes[0], "le delai doit croitre");
  assert(Math.max(...attentes) <= 5 * 60 * 1000 + 1500, "le delai ne doit pas s'envoler");
});

// ---------------------------------------------------------------- fusion au retour

test("une modification du serveur sur un autre champ fusionne sans conflit", async () => {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, mail: "nouveau@ex.fr" } });
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(),
                          data: { ...eleve, division: "2.4" } }], hasMore: false }],
    reponsePush: () => ({ status: "ok" })
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data.mail, "nouveau@ex.fr", "ma saisie doit survivre");
  assertEgal(local.data.division, "2.4", "la modification du collegue doit survivre");
  assertEgal(await countConflicts(), 0, "aucun conflit attendu");
});

test("une version perimee sans desaccord de contenu se renvoie toute seule", async () => {
  // C'est le cas courant quand l'application Android ecrit les memes tables : elle n'annonce pas
  // de version, chacune de ses synchronisations incremente le compteur, et la saisie faite
  // ensuite sur le site arrive perimee. Tant que le champ modifie n'a pas bouge cote serveur,
  // rien ne doit etre demande au professeur.
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, mail: "nouveau@ex.fr" }, authorId: "moi" });
  let premiere = true;
  const serveur = serveurFactice({
    reponsePush: () => {
      if (premiere) {
        premiere = false;
        // Le serveur a bouge : version 3, mais sur un autre champ que le mien.
        return { status: "conflict", serverRecord: { entity: "eleve", id: "1", version: 3,
          updatedAt: new Date().toISOString(), deleted: false, data: { ...eleve, division: "2.9" } } };
      }
      return { status: "ok", record: { entity: "eleve", id: "1", version: 4,
        updatedAt: new Date().toISOString(), deleted: false, data: { ...eleve, division: "2.9", mail: "nouveau@ex.fr" } } };
    }
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 0, "rien a trancher : les champs ne se recouvrent pas");
  assertEgal(serveur.recu.length, 2, "la saisie doit etre renvoyee une fois, avec la version fraiche");
  assertEgal(serveur.recu[1].baseVersion, 3, "et repartir de la version du serveur");
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data.mail, "nouveau@ex.fr", "ma saisie est conservee");
  assertEgal(local.data.division, "2.9", "celle du serveur aussi");
  assertEgal(await countPendingOperations(), 0, "et la file se vide");
});

test("une version perimee avec le meme champ modifie reste a trancher", async () => {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, division: "2.4" }, authorId: "moi" });
  const serveur = serveurFactice({
    reponsePush: () => ({ status: "conflict", serverRecord: { entity: "eleve", id: "1", version: 3,
      updatedAt: new Date().toISOString(), deleted: false, data: { ...eleve, division: "2.9" } } })
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 1, "le meme champ des deux cotes : la question se pose");
  const [conflit] = await listConflicts();
  assertEgal(conflit.overlappingFields, ["division"], "et elle porte sur le bon champ");
});

test("une modification du serveur sur le meme champ leve un conflit", async () => {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, division: "2.4" } });
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(),
                          authorId: "collegue", data: { ...eleve, division: "2.9" } }], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 1, "un conflit attendu");
  const [conflit] = await listConflicts();
  assertEgal(conflit.overlappingFields, ["division"], "le champ en cause");
  assertEgal(conflit.localData.division, "2.4", "ma version doit rester consultable");
  assertEgal(conflit.serverData.division, "2.9", "celle du collegue aussi");
  assertEgal(currentSyncState().state, SYNC_STATE.CONFLICT, "etat final");
});

test("un conflit vide la file : la saisie ne repartira jamais seule", async () => {
  // Comportement actuel, teste pour qu'il soit visible : la donnee survit dans la fiche de
  // conflit, mais plus rien ne la renverra tant qu'aucun ecran ne la resout.
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, division: "2.4" } });
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(),
                          data: { ...eleve, division: "2.9" } }], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countPendingOperations(), 0, "la file est videe par le conflit");
  assertEgal(serveur.recu.length, 0, "et rien n'a ete envoye");
});

test("une suppression locale face a une modification distante leve un conflit", async () => {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineDeletion({ entity: "eleve", id: "1" });
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(),
                          data: { ...eleve, mail: "change@ex.fr" } }], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await countConflicts(), 1, "supprimer ici et modifier ailleurs doit se signaler");
});

test("un enregistrement distant sans saisie locale s'applique tel quel", async () => {
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "9", version: 3, updatedAt: new Date().toISOString(),
                          data: { nom: "Martin" } }], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  const local = await readLocalRecord("eleve", "9");
  assertEgal(local.data, { nom: "Martin" }, "la fiche distante doit etre posee localement");
  assertEgal(local.version, 3, "avec sa version");
});

// ---------------------------------------------------------------- lecture et reprise

test("le curseur est retenu d'une synchro a l'autre", async () => {
  const serveur = serveurFactice({ pages: [{ records: [], cursor: "2026-09-02T10:00:00Z", hasMore: false }] });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(await getMeta("last-server-cursor"), "2026-09-02T10:00:00Z", "le curseur doit survivre");
});

test("les fiches supprimees sont masquees de la liste", async () => {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve });
  await saveLocalRecord({ entity: "eleve", id: "2", data: { nom: "Parti" }, deleted: true });
  assertEgal((await listLocalRecords("eleve")).length, 1, "seule la fiche vivante");
  assertEgal((await listLocalRecords("eleve", { includeDeleted: true })).length, 2, "les deux si demande");
});

test("un adaptateur incomplet est refuse a la construction", async () => {
  let refuse = false;
  try { new OfflineSyncEngine({ adapter: {} }); } catch { refuse = true; }
  assert(refuse, "un adaptateur sans pullChanges ni pushOperation doit etre refuse");
});

// ---------------------------------------------------------------- resolution des conflits

/** Amene le moteur dans un etat de conflit sur la division, point de depart des cas suivants. */
async function provoquerUnConflit() {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, division: "2.4" }, authorId: "moi" });
  const serveur = serveurFactice({
    pages: [{ records: [{ entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(),
                          data: { ...eleve, division: "2.9", mail: "serveur@ex.fr" } }], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  const [conflit] = await listConflicts();
  return conflit;
}

test("garder ma version remet la saisie dans la file", async () => {
  const conflit = await provoquerUnConflit();
  await resolveConflict(conflit.conflictId, "local");
  assertEgal(await countConflicts(), 0, "le conflit doit etre clos");
  assertEgal(await countPendingOperations(), 1, "et ma saisie repartir");
  const [operation] = await operationsForRecord("eleve:1");
  assertEgal(operation.baseVersion, 2, "elle doit partir de la version du serveur");
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data.division, "2.4", "ma valeur est conservee localement");
});

test("garder la version enregistree n'envoie rien", async () => {
  const conflit = await provoquerUnConflit();
  await resolveConflict(conflit.conflictId, "server");
  assertEgal(await countConflicts(), 0, "le conflit doit etre clos");
  assertEgal(await countPendingOperations(), 0, "rien a renvoyer : le serveur l'a deja");
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data.division, "2.9", "la version du serveur fait foi");
  assertEgal(local.version, 2, "avec sa version");
});

test("le choix champ par champ ne retient que ce qui est coche", async () => {
  const conflit = await provoquerUnConflit();
  const retenu = buildFieldChoice(conflit, { division: "local" });
  assertEgal(retenu.division, "2.4", "ma division");
  assertEgal(retenu.mail, "serveur@ex.fr", "mais le reste vient du serveur");
  await resolveConflict(conflit.conflictId, "merged", retenu);
  const local = await readLocalRecord("eleve", "1");
  assertEgal(local.data, { ...eleve, division: "2.4", mail: "serveur@ex.fr" }, "fiche resultante");
});

/** Deux fiches en conflit d'un coup : le cas qui rend le tranchage un par un fastidieux. */
async function provoquerDeuxConflits() {
  await saveLocalRecord({ entity: "eleve", id: "1", data: eleve, version: 1 });
  await saveLocalRecord({ entity: "eleve", id: "2", data: eleve, version: 1 });
  await saveOfflineEdit({ entity: "eleve", id: "1", data: { ...eleve, division: "2.4" }, authorId: "moi" });
  await saveOfflineEdit({ entity: "eleve", id: "2", data: { ...eleve, division: "3.1" }, authorId: "moi" });
  const serveur = serveurFactice({
    pages: [{ records: [
      { entity: "eleve", id: "1", version: 2, updatedAt: new Date().toISOString(), data: { ...eleve, division: "2.9" } },
      { entity: "eleve", id: "2", version: 2, updatedAt: new Date().toISOString(), data: { ...eleve, division: "3.9" } }
    ], hasMore: false }]
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  return listConflicts();
}

test("garder ma version pour toutes les fiches tranche chacune sans en oublier", async () => {
  await provoquerDeuxConflits();
  assertEgal(await countConflicts(), 2, "les deux fiches attendent un choix");
  const { resolus } = await resolveAllConflicts("local");
  assertEgal(resolus, 2, "les deux ont ete tranchees");
  assertEgal(await countConflicts(), 0, "plus rien a trancher");
  const un = await readLocalRecord("eleve", "1"), deux = await readLocalRecord("eleve", "2");
  assertEgal(un.data.division, "2.4", "ma version pour la premiere");
  assertEgal(deux.data.division, "3.1", "ma version pour la seconde aussi");
  assertEgal(await countPendingOperations(), 2, "les deux repartent vers le serveur");
});

test("garder la version enregistree pour toutes les fiches n'envoie rien", async () => {
  await provoquerDeuxConflits();
  const { resolus } = await resolveAllConflicts("server");
  assertEgal(resolus, 2, "les deux ont ete tranchees");
  assertEgal(await countConflicts(), 0, "plus rien a trancher");
  assertEgal(await countPendingOperations(), 0, "rien a renvoyer : le serveur les a deja");
  const un = await readLocalRecord("eleve", "1"), deux = await readLocalRecord("eleve", "2");
  assertEgal(un.data.division, "2.9", "la version du serveur fait foi pour la premiere");
  assertEgal(deux.data.division, "3.9", "et pour la seconde");
});

test("la saisie resolue part vraiment au serveur, sans reconflit", async () => {
  const conflit = await provoquerUnConflit();
  await resolveConflict(conflit.conflictId, "local");
  const serveur = serveurFactice({ reponsePush: () => ({ status: "ok" }) });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(serveur.recu.length, 1, "l'operation resolue doit etre envoyee");
  assertEgal(serveur.recu[0].data.division, "2.4", "avec ma valeur");
  assertEgal(await countPendingOperations(), 0, "et la file se vider");
  assertEgal(await countConflicts(), 0, "sans nouveau conflit");
});

test("resoudre en retenant exactement la version du serveur n'envoie rien", async () => {
  const conflit = await provoquerUnConflit();
  await resolveConflict(conflit.conflictId, "merged", { ...conflit.serverData });
  assertEgal(await countPendingOperations(), 0, "inutile de renvoyer une valeur identique");
  assertEgal(await countConflicts(), 0, "le conflit est clos malgre tout");
});

test("un conflit deja resolu ne peut pas l'etre deux fois", async () => {
  const conflit = await provoquerUnConflit();
  await resolveConflict(conflit.conflictId, "server");
  await assertRejette(() => resolveConflict(conflit.conflictId, "local"),
    "resoudre un conflit disparu doit echouer clairement");
});

test("un choix inconnu est refuse plutot que devine", async () => {
  const conflit = await provoquerUnConflit();
  await assertRejette(() => resolveConflict(conflit.conflictId, "peut-etre"),
    "un choix invalide doit lever une erreur");
  assertEgal(await countConflicts(), 1, "et laisser le conflit intact");
});

export { lancer };

// ---------------------------------------------------------------- refus de droits

test("une saisie refusee sort de la file au lieu d'etre rejouee", async () => {
  // Sans cela, un professeur non administrateur verrait "1 en attente" indefiniment : le moteur
  // reproposerait la meme saisie a chaque synchronisation, et le serveur la refuserait a chaque
  // fois. C'est le cas normal des que les eleves seront raccordes.
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve, authorId: "moi" });
  const serveur = serveurFactice({
    reponsePush: () => ({
      status: "rejected", reason: "droits insuffisants",
      serverRecord: { entity: "eleve", id: "1", version: 4, updatedAt: "2026-09-03T10:00:00Z",
                      deleted: false, data: { nom: "Dupond", division: "2.1", mail: "d@ex.fr" } }
    })
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();

  assertEgal(await countPendingOperations(), 0, "la file doit etre vidée");
  assertEgal(await countConflicts(), 1, "le refus doit rester visible");
  const [refus] = await listConflicts();
  assertEgal(refus.kind, "refus", "range comme un refus, pas comme un conflit a arbitrer");
  const fiche = await readLocalRecord("eleve", "1");
  assertEgal(fiche.data.nom, "Dupond", "la fiche revient dans l'etat du serveur");
});

test("prendre acte d'un refus n'envoie rien et libere l'ecran", async () => {
  await saveOfflineEdit({ entity: "eleve", id: "1", data: eleve, authorId: "moi" });
  const serveur = serveurFactice({
    reponsePush: () => ({
      status: "rejected", reason: "droits insuffisants",
      serverRecord: { entity: "eleve", id: "1", version: 4, updatedAt: "2026-09-03T10:00:00Z",
                      deleted: false, data: { nom: "Dupond", division: "2.1", mail: "d@ex.fr" } }
    })
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  const [refus] = await listConflicts();
  await acknowledgeRejection(refus.conflictId);

  assertEgal(await countConflicts(), 0, "le refus est traite");
  assertEgal(await countPendingOperations(), 0, "et rien n'est renvoye");
  assertEgal((await readLocalRecord("eleve", "1")).data.nom, "Dupond", "la version du serveur reste");
});

test("une creation refusee ne laisse pas une fiche fantome a l'ecran", async () => {
  // Le serveur n'a rien : la fiche n'existe pour personne d'autre. La laisser affichee ferait
  // croire a une donnee partagee, et le professeur la chercherait en vain sur son telephone.
  await saveOfflineEdit({ entity: "eleve", id: "9", data: eleve, authorId: "moi" });
  const serveur = serveurFactice({
    reponsePush: () => ({ status: "rejected", reason: "droits insuffisants", serverRecord: null })
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  const [refus] = await listConflicts();
  await acknowledgeRejection(refus.conflictId);

  const visibles = await listLocalRecords("eleve");
  assertEgal(visibles.filter(r => r.id === "9").length, 0, "la fiche refusee disparait de la liste");
});

test("un curseur de l'ancienne forme est ignore", async () => {
  // Les copies locales existantes portent un curseur unique. Le reprendre tel quel laisserait
  // les tables incompletes le rester : on repart de zero une fois.
  const recu = [];
  const adaptateur = {
    tables: ["eleve"],
    async pullChanges({ cursor }) {
      recu.push(cursor);
      return { records: [], cursor: { eleve: { updatedAt: "2026-09-03T08:00:00Z", id: "x" } }, hasMore: false };
    },
    async pushOperation() { return { status: "ok" }; }
  };
  await setMeta("last-server-cursor", { updatedAt: "2026-09-03T08:00:00Z", id: "vieux" });
  await new OfflineSyncEngine({ adapter: adaptateur }).sync();
  assert(recu.length > 0, "la lecture doit avoir eu lieu");
});

test("chaque table garde son propre repere", async () => {
  // Le defaut d'origine : avec un curseur unique, une table dont les lignes sont plus anciennes
  // que celles d'une autre etait sautee pour toujours. Un etablissement entier de creneaux
  // disparaissait ainsi du planning partage.
  const rendus = [];
  const adaptateur = {
    tables: ["eleve", "creneau"],
    async pullChanges({ cursor }) {
      rendus.push(cursor);
      return {
        records: [],
        cursor: {
          eleve: { updatedAt: "2026-01-01T08:00:00Z", id: "e1" },
          creneau: { updatedAt: "2026-09-03T08:00:00Z", id: "c1" }
        },
        hasMore: false
      };
    },
    async pushOperation() { return { status: "ok" }; }
  };
  await new OfflineSyncEngine({ adapter: adaptateur }).sync();
  const dernier = await getMeta("last-server-cursor");
  assertEgal(dernier.eleve.updatedAt, "2026-01-01T08:00:00Z", "l'eleve garde sa date ancienne");
  assertEgal(dernier.creneau.updatedAt, "2026-09-03T08:00:00Z", "sans etre entraine par le creneau plus recent");
});

// ---------------------------------------------------------------- effacement et curseur

test("un curseur sans copie locale est abandonne", async () => {
  // C'est l'etat dans lequel un changement de compte pouvait laisser l'application : plus une
  // seule fiche, mais un curseur affirmant que tout avait ete lu. Plus rien ne redescendait, et
  // l'ecran restait vide indefiniment.
  // Etat exact laisse par la version precedente : un curseur, et aucun repere du nombre de
  // fiches - le banc d'essai ne vide pas les metadonnees entre deux cas, il faut donc le poser.
  await setMeta("last-server-cursor", { eleve: { updatedAt: "2026-09-03T08:00:00Z", id: "x" } });
  await setMeta("records-at-cursor", undefined);
  const recu = [];
  const adaptateur = {
    tables: ["eleve"],
    async pullChanges({ cursor }) {
      recu.push(cursor);
      return { records: [{ entity: "eleve", id: "1", version: 1, updatedAt: "2026-01-01T08:00:00Z",
                           deleted: false, data: { nom: "Dupont" } }],
               cursor: { eleve: { updatedAt: "2026-01-01T08:00:00Z", id: "1" } }, hasMore: false };
    },
    async pushOperation() { return { status: "ok" }; }
  };
  await new OfflineSyncEngine({ adapter: adaptateur }).sync();

  assertEgal(recu[0], undefined, "la lecture doit repartir de zero");
  assert(await readLocalRecord("eleve", "1"), "et la fiche doit etre redescendue");
});

test("un effacement pendant une synchronisation n'avance pas le curseur", async () => {
  // La course qui a casse l'application : le changement de compte efface la copie locale pendant
  // qu'une lecture est en cours. Si cette lecture enregistre son curseur apres l'effacement, la
  // copie reste vide pour toujours.
  const adaptateur = {
    tables: ["eleve"],
    async pullChanges() {
      // L'effacement tombe pendant la lecture, comme au changement de compte.
      await removeAllLocalData();
      return { records: [{ entity: "eleve", id: "1", version: 1, updatedAt: "2026-09-03T08:00:00Z",
                           deleted: false, data: { nom: "Dupont" } }],
               cursor: { eleve: { updatedAt: "2026-09-03T08:00:00Z", id: "1" } }, hasMore: false };
    },
    async pushOperation() { return { status: "ok" }; }
  };
  await setMeta("records-at-cursor", 12);   // la copie contenait des fiches avant l'effacement
  await new OfflineSyncEngine({ adapter: adaptateur }).sync();

  assertEgal(await getMeta("last-server-cursor"), undefined,
    "aucun curseur ne doit survivre a l'effacement");
  assertEgal(await countLocalRecords(), 0, "et la copie reste vide, prete a etre relue entierement");
});

/**
 * Une base locale par compte.
 *
 * La copie etait unique et effacee a chaque bascule : preparer trois comptes de collegues
 * d'affilee, c'etait trois rapatriements complets de l'etablissement. Chaque compte a desormais
 * sa base. Ce test couvre les deux garanties qui comptent : un compte ne voit jamais les donnees
 * d'un autre, et revenir sur un compte deja visite retrouve sa copie intacte.
 */
test("chaque compte a sa propre copie locale", async () => {
  const { utiliserCompte } = await import("../storage/database.js");
  try {
    utiliserCompte("prof-a");
    await viderTout();
    await saveLocalRecord({ entity: "classes", id: "c-a", data: { id: "c-a", name: "6e1" } });
    assertEgal((await listLocalRecords("classes")).length, 1, "le compte A a bien sa classe");

    utiliserCompte("prof-b");
    await viderTout();
    assertEgal((await listLocalRecords("classes")).length, 0,
      "le compte B ne doit rien voir de ce qu'a saisi le compte A");
    await saveLocalRecord({ entity: "classes", id: "c-b", data: { id: "c-b", name: "5e2" } });

    utiliserCompte("prof-a");
    const retour = await listLocalRecords("classes");
    assertEgal(retour.length, 1, "revenir sur A retrouve sa copie, sans tout retelecharger");
    assertEgal(retour[0].data.name, "6e1", "et c'est bien la sienne");
  } finally {
    // Sans quoi les cas suivants tourneraient sur la base d'un compte fictif.
    utiliserCompte(null);
  }
});

test("une bascule de compte interrompt la synchronisation en cours", async () => {
  const { utiliserCompte, generationLocale } = await import("../storage/database.js");
  try {
    utiliserCompte("prof-a");
    const avant = generationLocale();
    utiliserCompte("prof-b");
    assert(generationLocale() !== avant,
      "la generation doit avancer : une lecture commencee sur A ne doit rien ecrire chez B");
  } finally { utiliserCompte(null); }
});

test("modifier une note déjà saisie conserve élève, critère et propriétaire", async () => {
  const complete = { id: "score-identite", user_id: "prof-test", criterion_id: "crit-1", student_id: "el-1", points: 4, deleted: false };
  await saveLocalRecord({ entity: "evaluation_scores", id: complete.id, data: complete, version: 0, updatedAt: new Date().toISOString() });
  await saveOfflineEdit({ entity: "evaluation_scores", id: complete.id, data: { id: complete.id, points: 6, deleted: false } });
  const saved = await readLocalRecord("evaluation_scores", complete.id);
  assertEgal(saved.data.user_id, complete.user_id, "le propriétaire reste dans la note");
  assertEgal(saved.data.criterion_id, complete.criterion_id, "le critère reste dans la note");
  assertEgal(saved.data.student_id, complete.student_id, "l'élève reste dans la note");
  assertEgal(saved.data.points, 6, "la correction est conservée");
  const [pending] = await pendingOperations();
  assert(!pending.changedFields.includes("user_id") && !pending.changedFields.includes("criterion_id") && !pending.changedFields.includes("student_id"), "les identifiants ne doivent pas être effacés");
});

test("une note déjà refusée peut être relancée avec ses identifiants restaurés", async () => {
  const baseData = { id: "score-refuse", user_id: "prof-test", criterion_id: "crit-2", student_id: "el-2", points: 4, deleted: false };
  const operation = { entity: "evaluation_scores", id: baseData.id, recordKey: "evaluation_scores:score-refuse", opId: "refus-note", action: "upsert", baseVersion: 0, baseData,
    data: { id: baseData.id, points: 7, deleted: false }, changedFields: ["user_id", "criterion_id", "student_id", "points"], authorId: "prof-test", createdAt: new Date().toISOString() };
  const refusal = await storeRejection({ operation, serverRecord: null, reason: "droits insuffisants" });
  await retryRejection(refusal.conflictId);
  const [pending] = await pendingOperations();
  assertEgal(pending.data.user_id, baseData.user_id, "le propriétaire est restauré");
  assertEgal(pending.data.criterion_id, baseData.criterion_id, "le critère est restauré");
  assertEgal(pending.data.student_id, baseData.student_id, "l'élève est restauré");
  assertEgal(pending.data.points, 7, "la nouvelle note reste intacte");
  assertEgal(await countConflicts(), 0, "le refus traité quitte la fenêtre");
});

test("parcours croise APK site APK : dispense, evaluation et document restent coherents", async () => {
  const dateApk = "2026-10-06T08:00:00.000Z";
  const dispenseApk = {
    entity: "health_dispensations", id: "disp-apk", version: 1, updatedAt: dateApk,
    data: {
      id: "disp-apk", version: 1, class_id: "cl-2nde1", student_id: "el-8",
      start_date: "2026-10-06", end_date: "2026-10-20", reason_kind: "BLESSURE",
      deleted: false, updated_at: dateApk
    }
  };
  const noteInitiale = {
    entity: "evaluation_scores", id: "score-croise", version: 1, updatedAt: dateApk,
    data: { id: "score-croise", version: 1, user_id: "prof-test", criterion_id: "crit-1", student_id: "el-8", points: null, deleted: false }
  };
  const documentInitial = {
    entity: "class_documents", id: "doc-croise", version: 1, updatedAt: dateApk,
    data: { id: "doc-croise", version: 1, class_id: "cl-2nde1", title: "Autorisation", archived: false, deleted: false }
  };

  // Le site recoit d'abord ce qui a ete cree sur l'APK.
  await new OfflineSyncEngine({ adapter: serveurFactice({
    pages: [{ records: [dispenseApk, noteInitiale, documentInitial], hasMore: false }]
  }) }).sync();
  assertEgal((await readLocalRecord("health_dispensations", "disp-apk")).data.reason_kind,
    "BLESSURE", "la dispense APK arrive sur le site");

  // Le site evalue l'eleve et modifie le document.
  await saveOfflineEdit({ entity: "evaluation_scores", id: "score-croise",
    originalData: noteInitiale.data, data: { ...noteInitiale.data, points: 14 } });
  await saveOfflineEdit({ entity: "class_documents", id: "doc-croise",
    originalData: documentInitial.data,
    data: { ...documentInitial.data, title: "Autorisation signee", archived: true } });
  const serveur = serveurFactice({
    pages: [{ records: [dispenseApk, noteInitiale, documentInitial], hasMore: false }],
    reponsePush(operation) {
      return { status: "ok", record: {
        entity: operation.entity, id: operation.id, version: 2,
        updatedAt: "2026-10-06T08:05:00.000Z", data: { ...operation.data, version: 2 }
      } };
    }
  });
  await new OfflineSyncEngine({ adapter: serveur }).sync();
  assertEgal(serveur.recu.length, 2, "la note et le document partent ensemble");
  const noteEnvoyee = serveur.recu.find(r => r.entity === "evaluation_scores");
  const documentEnvoye = serveur.recu.find(r => r.entity === "class_documents");
  assertEgal(noteEnvoyee.data.points, 14, "la note est conservee");
  assertEgal(documentEnvoye.data.title, "Autorisation signee", "le titre est conserve");
  assertEgal(documentEnvoye.data.archived, true, "l'archivage est conserve");

  // Une copie vierge, comme un autre appareil, retrouve exactement ces valeurs.
  await viderTout();
  const retourApk = [dispenseApk,
    { entity: "evaluation_scores", id: "score-croise", version: 2,
      updatedAt: "2026-10-06T08:05:00.000Z", data: { ...noteEnvoyee.data, version: 2 } },
    { entity: "class_documents", id: "doc-croise", version: 2,
      updatedAt: "2026-10-06T08:05:00.000Z", data: { ...documentEnvoye.data, version: 2 } }
  ];
  await new OfflineSyncEngine({ adapter: serveurFactice({ pages: [{ records: retourApk, hasMore: false }] }) }).sync();
  assertEgal((await readLocalRecord("evaluation_scores", "score-croise")).data.points, 14,
    "l'autre appareil retrouve la note");
  const documentRecu = await readLocalRecord("class_documents", "doc-croise");
  assertEgal(documentRecu.data.title, "Autorisation signee", "l'autre appareil retrouve le titre");
  assertEgal(documentRecu.data.archived, true, "l'autre appareil retrouve l'archivage");
});

test("une ligne effacée physiquement sur le serveur disparaît de la copie locale, jamais une saisie en attente", async () => {
  const date = "2026-12-10T23:19:33.000Z";
  for (const id of ["c-ok", "c-fantome", "c-attente", "c-revenue"])
    await saveLocalRecord({ entity: "classes", id, data: { id, name: id }, version: 1, updatedAt: date });
  await saveLocalRecord({ entity: "students", id: "s-hors-planning", data: { id: "s-hors-planning" }, version: 1, updatedAt: date });
  // Une saisie hors connexion pas encore partie : elle ne doit jamais être retirée.
  await saveOfflineEdit({ entity: "classes", id: "c-attente", originalData: { id: "c-attente", name: "c-attente" },
    data: { id: "c-attente", name: "renommée" }, baseVersion: 1 });
  const verifiees = [];
  const adapter = {
    async pullChanges() { return { records: [], hasMore: false }; },
    async pushOperation() { return { status: "ok", record: null }; },
    tablesRattrapables: ["classes"],
    async identifiantsRecents() { return [{ id: "c-ok", updated_at: date, version: 1 }]; },
    tablesPurgeables: ["classes"],
    // La liste complète a « raté » c-revenue (page décalée) : la vérification une par une la sauve.
    async tousLesIdentifiants() { return [{ id: "c-ok" }]; },
    async lireParIdentifiants(table, ids) {
      verifiees.push(...ids);
      return ids.filter(id => id === "c-revenue").map(id => ({ entity: table, id, version: 1, updatedAt: date, deleted: false, data: { id, name: id } }));
    }
  };
  await new OfflineSyncEngine({ adapter }).rattraper({ force: true });
  const restantes = (await listLocalRecords("classes")).map(r => r.id).sort();
  assertEgal(JSON.stringify(restantes), JSON.stringify(["c-attente", "c-ok", "c-revenue"]), "seule la ligne fantôme disparaît");
  const fantome = await readLocalRecord("classes", "c-fantome");
  assertEgal(fantome.deleted, true, "la ligne fantôme est marquée supprimée en local");
  assertEgal(fantome.data.name, "c-fantome", "son contenu est conservé (rien n'est effacé)");
  assert(!verifiees.includes("c-attente"), "une saisie en attente n'est même pas candidate");
  assertEgal(await countPendingOperations(), 1, "la saisie en attente reste dans la file");
  assert(await readLocalRecord("students", "s-hors-planning"), "les tables hors planning ne sont pas touchées");
  // Une erreur de lecture du serveur ne retire rien.
  await saveLocalRecord({ entity: "classes", id: "c-fantome-2", data: { id: "c-fantome-2" }, version: 1, updatedAt: date });
  const enPanne = { ...adapter, async tousLesIdentifiants() { throw new Error("Lecture refusée (HTTP 500)."); } };
  await assertRejette(() => new OfflineSyncEngine({ adapter: enPanne }).rattraper({ force: true }), "la panne est signalée");
  assert(!(await readLocalRecord("classes", "c-fantome-2")).deleted, "une panne serveur ne retire aucune ligne");
});
