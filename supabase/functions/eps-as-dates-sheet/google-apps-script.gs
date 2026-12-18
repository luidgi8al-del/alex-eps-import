/** @OnlyCurrentDoc */

/**
 * Script a coller dans le Google Sheet « Sorties AS » partage avec l'administration.
 * (Sheet > Extensions > Apps Script, remplacer tout le contenu, puis Enregistrer.)
 *
 * Ce que fait ce script :
 *   - toutes les 15 minutes, il relit les dates AS de la base et reecrit deux onglets :
 *     « À venir » et « Passées » ;
 *   - un menu « Sorties AS > Actualiser maintenant » le fait tout de suite ;
 *   - une sortie supprimee dans l'application ou le site reste affichee, rayee.
 *
 * Sens unique : rien de ce qui est tape dans le Sheet ne part vers la base, et tout est
 * reecrit a chaque actualisation. Une sortie se corrige depuis l'application ou le site.
 *
 * Avant la premiere utilisation, poser deux reglages dans
 * Apps Script > Parametres du projet > Proprietes du script :
 *   URL_PASSERELLE  https://<votre-projet>.supabase.co/functions/v1/eps-as-dates-sheet
 *   SECRET          le meme mot de passe que le secret EPS_AS_SHEET_SECRET cote Supabase
 *
 * Le secret n'est volontairement pas ecrit dans ce fichier : il resterait visible dans
 * l'historique du script. Partager le Sheet en LECTURE SEULE (« Lecteur ») : un lecteur ne
 * peut pas ouvrir l'editeur de script, donc ne voit pas le secret.
 */

var ONGLET_A_VENIR = 'À venir';
var ONGLET_PASSEES = 'Passées';
var GRIS_SUPPRIME = '#80868b';

var COLONNES = [
  ['Date', 'date'],
  ['Jusqu’au', 'dateFin'],
  ['Intitulé', 'intitule'],
  ['Encadrant(s) de la sortie', 'accompagnants'],
  ['Activité', 'activite'],
  ['Lieu', 'lieu'],
  ['Déplacement', 'deplacement'],
  ['Lieu de départ', 'lieuDepart'],
  ['Départ / RDV', 'heureDebut'],
  ['Retour / fin', 'heureFin'],
  ['Transport', 'transport'],
  ['Besoins (établissement)', 'besoinsEtablissement'],
  ['Nb d’élèves', 'nombreEleves'],
  ['Fiche', 'fiche']
];

function reglage_(nom) {
  var v = PropertiesService.getScriptProperties().getProperty(nom);
  if (!v) throw new Error('Réglage manquant : ' + nom + ' (Paramètres du projet > Propriétés du script)');
  return v;
}

/** Un appel a la passerelle. Le secret voyage dans le corps, jamais dans l'URL. */
function appeler_(charge) {
  charge.secret = reglage_('SECRET');
  var reponse = UrlFetchApp.fetch(reglage_('URL_PASSERELLE'), {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(charge),
    muteHttpExceptions: true
  });
  var corps = {};
  try { corps = JSON.parse(reponse.getContentText()); } catch (e) { corps = {}; }
  if (reponse.getResponseCode() >= 300) {
    throw new Error(corps.error || ('Erreur ' + reponse.getResponseCode()));
  }
  return corps;
}

function onglet_(nom, position) {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName(nom);
  if (!feuille) feuille = classeur.insertSheet(nom, position);
  return feuille;
}

function aujourdHui_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

/** Un nom ramene a une cle : casse, accents et ordre prenom/nom ne comptent pas. */
function cleNom_(nom) {
  return String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .split(/[^a-z0-9]+/).filter(String).sort().join(' ');
}

/**
 * Les accompagnants, un par ligne et sans doublon. Le referent (le professeur qui a cree la
 * sortie) n'y figure que s'il accompagne : il passe alors en premier, et la longueur de son nom
 * est rendue pour etre mise en gras. S'il n'accompagne pas, il n'apparait pas.
 */
function accompagnants_(s) {
  var referent = String(s.organisateur || '').trim();
  var cleReferent = referent ? cleNom_(referent) : '';
  var vus = {}, nomReferent = '';
  var autres = String(s.accompagnateurs || '').split(/\r?\n|;/).map(function (n) { return n.trim(); })
    .filter(function (n) {
      var k = cleNom_(n);
      if (!n || vus[k]) return false;
      vus[k] = true;
      if (cleReferent && k === cleReferent) { nomReferent = n; return false; }
      return true;
    });
  return { texte: (nomReferent ? [nomReferent] : []).concat(autres).join('\n'), gras: nomReferent.length };
}

/** « 2027-01-06 » devient une vraie date de cellule, triable et lisible. */
function cellule_(cle, valeur) {
  if ((cle === 'date' || cle === 'dateFin') && /^\d{4}-\d{2}-\d{2}$/.test(String(valeur || ''))) {
    var p = String(valeur).split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  if (cle === 'accompagnants') return accompagnants_(valeur).texte;
  return valeur === undefined || valeur === null ? '' : valeur;
}

function ecrire_(feuille, sorties, couleur, miseAJour) {
  feuille.clear();
  feuille.getRange(1, 1).setValue('Mis à jour le ' + miseAJour + ' — ce tableau se réécrit tout seul : ne pas y saisir.')
    .setFontStyle('italic').setFontColor('#5f6368');
  var entete = COLONNES.map(function (c) { return c[0]; });
  feuille.getRange(2, 1, 1, entete.length).setValues([entete])
    .setFontWeight('bold').setBackground(couleur).setFontColor('#ffffff');
  feuille.setFrozenRows(2);
  if (sorties.length) {
    var lignes = sorties.map(function (s) {
      return COLONNES.map(function (c) {
        if (c[1] === 'fiche' && s.supprimee) return 'Supprimée' + (s.supprimeeLe ? ' le ' + s.supprimeeLe.split('-').reverse().join('/') : '');
        return cellule_(c[1], c[1] === 'accompagnants' ? s : s[c[1]]);
      });
    });
    feuille.getRange(3, 1, lignes.length, entete.length).setValues(lignes).setVerticalAlignment('top');
    feuille.getRange(3, 1, lignes.length, 2).setNumberFormat('ddd dd/mm/yyyy');
    feuille.getRange(3, 1, lignes.length, entete.length).setWrap(true);
    // Le referent en gras dans la colonne des accompagnants.
    var colAcc = COLONNES.map(function (c) { return c[1]; }).indexOf('accompagnants') + 1;
    feuille.getRange(3, colAcc, lignes.length, 1).setRichTextValues(sorties.map(function (s) {
      var a = accompagnants_(s);
      var riche = SpreadsheetApp.newRichTextValue().setText(a.texte);
      // Une sortie supprimee est rayee jusque dans cette cellule, dont le texte est mis en forme a part.
      var style = function (gras) {
        var st = SpreadsheetApp.newTextStyle().setBold(gras);
        if (s.supprimee) st.setStrikethrough(true).setForegroundColor(GRIS_SUPPRIME);
        return st.build();
      };
      if (a.texte) riche.setTextStyle(0, a.texte.length, style(false));
      if (a.gras) riche.setTextStyle(0, a.gras, style(true));
      return [riche.build()];
    }));
    // Une sortie supprimee reste visible, rayee et grisee.
    sorties.forEach(function (s, i) {
      if (s.supprimee) feuille.getRange(3 + i, 1, 1, entete.length)
        .setFontLine('line-through').setFontColor(GRIS_SUPPRIME);
    });
    var regles = [
      SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('À compléter')
        .setBackground('#fde7e9').setFontColor('#a50e0e')
        .setRanges([feuille.getRange(3, entete.length, lignes.length, 1)]).build()
    ];
    feuille.setConditionalFormatRules(regles);
  } else {
    feuille.getRange(3, 1).setValue('Aucune sortie.');
  }
  var larges = ['accompagnants', 'lieu', 'besoinsEtablissement', 'intitule'];
  COLONNES.forEach(function (c, i) { feuille.setColumnWidth(i + 1, larges.indexOf(c[1]) >= 0 ? 200 : 120); });
}

/** Relit les sorties et reecrit les deux onglets. */
function actualiser() {
  var reponse = appeler_({ action: 'lister' });
  var sorties = reponse.sorties || [];
  var jour = aujourdHui_();
  // Une sortie sur plusieurs jours reste « à venir » jusqu'a son dernier jour.
  var aVenir = sorties.filter(function (s) { return (s.dateFin || s.date) >= jour; });
  var passees = sorties.filter(function (s) { return (s.dateFin || s.date) < jour; }).reverse();
  var miseAJour = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy à HH:mm');
  ecrire_(onglet_(ONGLET_A_VENIR, 0), aVenir, '#1a73e8', miseAJour);
  ecrire_(onglet_(ONGLET_PASSEES, 1), passees, '#5f6368', miseAJour);
}

/** Actualisation automatique toutes les 15 minutes. A lancer une seule fois depuis l'editeur. */
function installerDeclencheurs() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'actualiser') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('actualiser').timeBased().everyMinutes(15).create();
  actualiser();
}

/**
 * Verification de la mise en place, a lancer une fois depuis l'editeur (bouton Executer).
 * Elle dit dans le journal ce qui va et ce qui manque.
 */
function verifier() {
  ['URL_PASSERELLE', 'SECRET'].forEach(function (nom) {
    var v = PropertiesService.getScriptProperties().getProperty(nom);
    Logger.log((v ? 'OK      ' : 'MANQUE  ') + nom);
  });
  try {
    var n = (appeler_({ action: 'lister' }).sorties || []).length;
    Logger.log('OK      passerelle joignable : ' + n + ' sortie(s) AS');
  } catch (e) {
    Logger.log('ERREUR  ' + e.message);
  }
  var declencheurs = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === 'actualiser';
  }).length;
  Logger.log((declencheurs ? 'OK      ' : 'MANQUE  ') + 'actualisation automatique'
    + (declencheurs ? '' : ' (lancer installerDeclencheurs)'));
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sorties AS')
    .addItem('Actualiser maintenant', 'actualiser')
    .addToUi();
}
