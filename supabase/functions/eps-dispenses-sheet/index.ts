/*
 * Passerelle entre les dispenses et le Google Sheet partage avec l'infirmerie.
 *
 * La base reste la reference : le Sheet en est un miroir, dans les deux sens.
 *   - "lister"   : le Sheet demande l'etat des dispenses et se reecrit avec (toutes les N minutes).
 *   - "ecrire"   : l'infirmerie saisit une ligne, le Sheet l'envoie ici, elle entre dans la base.
 *   - "supprimer": une ligne retiree du Sheet efface la dispense correspondante.
 *   - "photos"   : les photos de justificatif, par petits paquets, pour le dossier Drive de
 *                  l'infirmerie ; et celles qui n'ont plus lieu d'y etre (dispense supprimee).
 *
 * Pourquoi une fonction plutot qu'un appel direct a PostgREST depuis le Sheet : une cle de base
 * collee dans un script Google serait lisible par toute personne ayant acces au fichier, et
 * donnerait bien plus que les dispenses. Ici le Sheet ne connait qu'un secret partage, qui
 * n'ouvre que cette porte, et cette porte ne sait faire que trois choses, sur les seules
 * dispenses du compte configure.
 *
 * Le motif medical fait partie de ce qui transite : c'est ce que l'infirmerie a besoin de
 * connaitre, c'est son role. Le Sheet doit donc rester partage avec elle seule.
 *
 * Le perimetre est l'etablissement, pas un professeur : les dispenses se partagent entre
 * collegues, chacun voyant celles de tous. Le Sheet couvre donc les memes eleves et les memes
 * dispenses, sinon l'infirmerie ne pourrait rien saisir pour l'eleve d'un autre professeur.
 *
 * Secrets a poser (Supabase > Edge Functions > Secrets) :
 *   EPS_SHEET_SECRET   un mot de passe long, invente, partage avec le script du Sheet
 *   EPS_SHEET_USER_ID  un compte de l'etablissement : il sert a designer lequel, rien de plus
 */
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SHEET_SECRET = Deno.env.get("EPS_SHEET_SECRET") || "";
const SHEET_USER_ID = Deno.env.get("EPS_SHEET_USER_ID") || "";

if (!SHEET_SECRET || !SHEET_USER_ID) {
  throw new Error("EPS_SHEET_SECRET et EPS_SHEET_USER_ID sont obligatoires");
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const entetes = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

/**
 * Comparaison de noms tolerante : l'infirmerie ecrit "Dupont Lea", la base connait "DUPONT Lea"
 * avec ses accents. Accents, tirets, apostrophes et casse ne doivent pas empecher de reconnaitre
 * le meme eleve.
 */
function cleNom(valeur: string) {
  return String(valeur || "")
    .normalize("NFD").replace(/\p{M}+/gu, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Les familles de motif, telles que la base les accepte (voir schema_sante_2.sql), avec le
 * libelle que voient l'application et le site.
 *
 * Le Sheet affiche et propose le libelle : "INAPTITUDE_PARTIELLE" dans une case ne veut rien
 * dire pour l'infirmerie. La conversion se fait ici, dans les deux sens.
 */
const MOTIF_LISIBLE: Record<string, string> = {
  BLESSURE: "Blessure",
  MALADIE: "Maladie",
  CERTIFICAT: "Certificat médical",
  INAPTITUDE_PARTIELLE: "Inaptitude partielle",
  AUTRE: "Autre"
};

/** Un motif saisi - libelle, code, ou texte approchant - ramene a l'une des familles. */
function familleMotif(valeur: string) {
  const v = cleNom(valeur);
  if (!v) return null;
  // Le libelle d'abord : c'est ce que le Sheet propose. Le code ensuite, pour rester tolerant
  // envers une saisie a la main ou une ancienne ligne.
  for (const [code, libelle] of Object.entries(MOTIF_LISIBLE)) {
    if (v === cleNom(libelle) || v === cleNom(code)) return code;
  }
  for (const code of Object.keys(MOTIF_LISIBLE)) {
    if (v.includes(cleNom(code))) return code;
  }
  return "AUTRE";
}

/** Idem pour l'aptitude (voir schema_sante_4_sport_adapte.sql). Vide = non renseigne. */
function aptitudeDepuis(valeur: string) {
  const v = String(valeur || "").toUpperCase();
  if (!v.trim()) return null;
  return v.includes("ADAPT") ? "SPORT_ADAPTE" : "INAPTE_TOTAL";
}
const APTITUDE_LISIBLE: Record<string, string> = {
  INAPTE_TOTAL: "Inapte à toute pratique",
  SPORT_ADAPTE: "Sport adapté possible"
};

/**
 * Le nom des professeurs, par identifiant de compte.
 *
 * Le nom vit dans teacher_profiles, l'e-mail dans profiles : on prend le premier et on retombe
 * sur le second, pour qu'une colonne "Fait par" ne reste jamais vide.
 */
async function institutionDuCompte(userId: string): Promise<string> {
  const { data, error } = await admin.from("profiles")
    .select("institution_id").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return String(data?.institution_id || "");
}

async function nomsEnseignants(institutionId: string): Promise<Map<string, string>> {
  const noms = new Map<string, string>();
  const { data: comptes } = await admin.from("profiles").select("id, email")
    .eq("institution_id", institutionId);
  (comptes || []).forEach(p => noms.set(p.id, p.email || ""));
  const { data: fiches } = await admin.from("teacher_profiles").select("user_id, profile");
  (fiches || []).forEach(f => {
    const nom = (f.profile as Record<string, unknown> | null)?.teacherName;
    if (noms.has(f.user_id) && typeof nom === "string" && nom.trim()) noms.set(f.user_id, nom.trim());
  });
  return noms;
}

/** La naissance est stockee en millisecondes : le Sheet, lui, veut une date lisible. */
function jourDepuisMillis(millis: unknown) {
  const n = Number(millis);
  if (!Number.isFinite(n) || n <= 0) return "";
  return new Date(n).toISOString().slice(0, 10);
}

/**
 * Le repertoire des eleves : tout l'etablissement, classe ou non.
 *
 * Un eleve n'entre dans "students" que le jour ou un professeur verse sa division dans sa classe.
 * Le repertoire, lui, les porte tous - avec leur division, c'est-a-dire leur vraie classe. C'est
 * donc lui qui alimente la liste deroulante.
 *
 * Lecture par tranches : PostgREST plafonne ce qu'il rend par requete, et le repertoire depasse
 * le millier de lignes. Sans cela la liste s'arreterait en silence au millieme eleve.
 */
async function repertoireComplet(institutionId: string) {
  const taille = 1000;
  // deno-lint-ignore no-explicit-any
  const tout: any[] = [];
  for (let debut = 0; ; debut += taille) {
    const { data, error } = await admin
      .from("unss_students")
      .select("id, institution_id, last_name, first_name, division, birth_date_epoch_millis")
      .eq("institution_id", institutionId)
      .eq("deleted", false)
      .order("last_name", { ascending: true }).order("first_name", { ascending: true })
      .range(debut, debut + taille - 1);
    if (error) throw new Error(error.message);
    tout.push(...(data || []));
    if (!data || data.length < taille) return tout;
  }
}

/**
 * Tous les eleves de classe, sans filtre de compte.
 *
 * Choix de l'administrateur de la base : le Sheet couvre le meme repertoire que celui qui sert
 * aux classes et aux licences AS. Les dispenses se partagent deja entre collegues - chacun voit
 * celles de tous - et l'infirmerie doit pouvoir saisir pour n'importe quel eleve, sans avoir a
 * savoir de quel professeur il depend.
 *
 * Le filtre se fait sur les comptes de l'etablissement designe par EPS_SHEET_USER_ID. Le Sheet
 * ne peut donc pas voir les eleves d'un autre etablissement heberge dans la meme base.
 */
async function tousLesEleves(institutionId: string) {
  const { data: comptes, error: erreurComptes } = await admin.from("profiles")
    .select("id").eq("institution_id", institutionId);
  if (erreurComptes) throw new Error(erreurComptes.message);
  const idsComptes = (comptes || []).map(p => p.id);
  if (!idsComptes.length) return { eleves: [], nomClasse: new Map<string, string>() };
  const { data: eleves, error } = await admin
    .from("students")
    .select("id, user_id, last_name, first_name, class_id, birth_date_epoch_millis")
    .in("user_id", idsComptes)
    .eq("deleted", false);
  if (error) throw new Error(error.message);
  const { data: classes } = await admin.from("classes")
    .select("id, name").in("user_id", idsComptes).eq("deleted", false);
  const nomClasse = new Map<string, string>((classes || []).map(c => [c.id, c.name]));
  return { eleves: eleves || [], nomClasse };
}

Deno.serve(async (req) => {
  const repondre = (corps: unknown, status = 200) =>
    new Response(JSON.stringify(corps), { status, headers: entetes });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes });
  if (req.method !== "POST") return repondre({ error: "POST requis" }, 405);

  let requete: Record<string, unknown>;
  try { requete = await req.json(); } catch { return repondre({ error: "JSON attendu" }, 400); }

  // Le secret ne circule que dans le corps, jamais dans l'URL : une URL se retrouve dans les
  // journaux d'acces, l'historique du navigateur et les captures d'ecran.
  if (String(requete.secret || "") !== SHEET_SECRET) return repondre({ error: "Secret refuse" }, 401);

  const action = String(requete.action || "");
  let institutionId: string;
  try { institutionId = await institutionDuCompte(SHEET_USER_ID); }
  catch (e) { return repondre({ error: (e as Error).message }, 500); }
  if (!institutionId) {
    return repondre({ error: "EPS_SHEET_USER_ID n'est rattache a aucun etablissement" }, 500);
  }

  // ---- Diagnostic : d'ou vient l'ecart entre ce qu'on attend et ce qu'on voit -------------------
  // PostgREST plafonne le nombre de lignes rendues par defaut : une liste incomplete ressemble
  // alors a un filtre trop strict. Ce releve separe les deux causes au lieu de les confondre.
  // Recherche ciblee : ce que la passerelle voit reellement pour un nom donne, colonne par
  // colonne. Quand un eleve parait sans classe alors que le site lui en montre une, c'est la
  // seule facon de savoir si la difference vient de la base ou de ce qui a ete ecrit dans le Sheet.
  if (action === "cherche") {
    const quoi = cleNom(String(requete.nom || ""));
    if (!quoi) return repondre({ error: "Nom attendu" }, 400);
    let repertoire;
    try { repertoire = await repertoireComplet(institutionId); }
    catch (e) { return repondre({ error: (e as Error).message }, 500); }
    const trouves = repertoire
      .filter(e => cleNom(`${e.last_name} ${e.first_name}`).includes(quoi)
        || cleNom(`${e.first_name} ${e.last_name}`).includes(quoi))
      .slice(0, 10)
      .map(e => ({
        id: e.id,
        nom: `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim(),
        division_brute: e.division === null ? "(null)" : `"${e.division}"`,
        naissance: jourDepuisMillis(e.birth_date_epoch_millis)
      }));
    return repondre({ trouves, total_repertoire: repertoire.length });
  }

  if (action === "diagnostic") {
    const compter = async (table: string, filtres: (q: never) => never = (q) => q) => {
      // deno-lint-ignore no-explicit-any
      let q: any = admin.from(table).select("id", { count: "exact", head: true });
      q = filtres(q as never);
      const { count, error } = await q;
      return error ? `erreur : ${error.message}` : count;
    };

    const { data: page, error: erreurPage } = await admin
      .from("students").select("id, user_id").eq("deleted", false);
    const rendus = erreurPage ? -1 : (page || []).length;

    const parCompte: Record<string, number> = {};
    (page || []).forEach(e => {
      const c = String(e.user_id || "(sans compte)");
      parCompte[c] = (parCompte[c] || 0) + 1;
    });

    // Les autres tables ou vivent des eleves. Une dispense se rattache a un eleve de "students"
    // et a sa classe : un eleve qui n'existe que dans l'une de celles-ci ne peut pas en recevoir,
    // et c'est la seule explication qui reste quand la requete rend deja toute la table.
    const ailleurs: Record<string, unknown> = {};
    for (const t of ["unss_students", "pending_students"]) {
      ailleurs[t] = await compter(t).catch(() => "table absente");
    }

    // La division fait office de classe pour un eleve que personne n'a encore verse. Savoir
    // combien l'ont renseignee dit combien resteront sans classe dans la liste deroulante.
    let avecDivision = 0, sansDivision = 0;
    const exemplesSansDivision: string[] = [];
    try {
      (await repertoireComplet(institutionId)).forEach(e => {
        if (String(e.division || "").trim()) { avecDivision++; return; }
        sansDivision++;
        if (exemplesSansDivision.length < 5) {
          exemplesSansDivision.push(`${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim());
        }
      });
    } catch { /* le releve doit rendre ce qu'il peut, pas echouer en entier */ }

    return repondre({
      eleves_total_toutes_lignes: await compter("students"),
      ailleurs,
      // deno-lint-ignore no-explicit-any
      eleves_non_supprimes: await compter("students", ((q: any) => q.eq("deleted", false)) as never),
      eleves_rendus_par_la_requete: rendus,
      classes_non_supprimees:
        // deno-lint-ignore no-explicit-any
        await compter("classes", ((q: any) => q.eq("deleted", false)) as never),
      repertoire_avec_division: avecDivision,
      repertoire_sans_division: sansDivision,
      exemples_sans_division: exemplesSansDivision,
      comptes: Object.keys(parCompte).length,
      eleves_par_compte: parCompte,
      // Si "rendus" est inferieur a "non supprimes", c'est le plafond de lignes, pas un filtre.
      plafond_atteint: typeof rendus === "number" && rendus > 0 && rendus % 1000 === 0
    });
  }

  // ---- Eleves : de quoi remplir la liste deroulante du Sheet ----------------------------------
  // Taper un nom et le choisir vaut mieux que le saisir : l'infirmerie n'a pas a deviner
  // l'orthographe exacte, et la classe comme la naissance se remplissent d'elles-memes.
  if (action === "eleves") {
    let repertoire, contenuEleves;
    try {
      repertoire = await repertoireComplet(institutionId);
      contenuEleves = await tousLesEleves(institutionId);
    } catch (e) { return repondre({ error: (e as Error).message }, 500); }

    // La division n'est pas renseignee pour tout le monde. Quand elle manque, la classe du
    // professeur fait l'affaire : les deux tables se rapprochent par nom + prenom + naissance,
    // la meme cle que partout ailleurs dans l'application.
    const classeParEleve = new Map<string, string>();
    contenuEleves.eleves.forEach(e => {
      const cle = `${cleNom(`${e.last_name} ${e.first_name}`)}|${e.birth_date_epoch_millis ?? ""}`;
      const nomDeClasse = contenuEleves.nomClasse.get(e.class_id) || "";
      if (nomDeClasse) classeParEleve.set(cle, nomDeClasse);
    });

    const lignes = repertoire.map(e => {
      const nom = `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim();
      // La division EST la classe de l'eleve : il n'attend qu'un professeur pour l'y verser.
      const cle = `${cleNom(`${e.last_name} ${e.first_name}`)}|${e.birth_date_epoch_millis ?? ""}`;
      const classe = String(e.division || "").trim() || classeParEleve.get(cle) || "";
      return {
        // Le libelle est ce qui s'affiche dans la liste : nom ET classe, pour departager
        // deux eleves qui portent le meme nom.
        libelle: classe ? `${nom} — ${classe}` : nom,
        nom, classe, naissance: jourDepuisMillis(e.birth_date_epoch_millis)
      };
    }).sort((a, b) => a.libelle.localeCompare(b.libelle, "fr"));
    return repondre({ lignes });
  }

  // ---- Lister : le Sheet se reecrit avec l'etat de la base -------------------------------------
  if (action === "lister") {
    const { data, error } = await admin
      .from("health_dispensations")
      .select("id, user_id, class_id, student_id, unss_student_id, student_last_name, student_first_name, class_name, start_date, end_date, reason, reason_kind, aptitude, adapted_activities, entered_by, updated_at")
      .eq("institution_id", institutionId)
      // Une suppression ne retire pas la ligne, elle la marque effacee : c'est ce qui fait
      // disparaitre la dispense sur tous les appareils. Sans ce filtre, le Sheet ressuscitait
      // ce que l'on venait d'effacer.
      .eq("deleted", false)
      .order("start_date", { ascending: false });
    if (error) return repondre({ error: error.message }, 500);

    const noms = await nomsEnseignants(institutionId);
    const idsClasses = [...new Set((data || []).map(d => d.class_id))];
    const idsEleves = [...new Set((data || []).map(d => d.student_id))];
    const classes = new Map<string, string>();
    const eleves = new Map<string, { nom: string; classe: string; naissance: string }>();
    if (idsClasses.length) {
      const { data: cs } = await admin.from("classes").select("id, name").in("id", idsClasses);
      (cs || []).forEach(c => classes.set(c.id, c.name));
    }
    if (idsEleves.length) {
      const { data: es } = await admin.from("students")
        .select("id, last_name, first_name, class_id, birth_date_epoch_millis").in("id", idsEleves);
      (es || []).forEach(e => eleves.set(e.id, {
        nom: `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim(),
        classe: classes.get(e.class_id) || "",
        naissance: jourDepuisMillis(e.birth_date_epoch_millis)
      }));
    }

    // Les fiches du repertoire, pour les dispenses posees sur un eleve sans classe. Le nom et la
    // division sont recopies sur la dispense, la naissance non : elle se relit ici, sinon la
    // colonne repartirait vide a chaque actualisation alors qu'elle etait remplie a la saisie.
    const fiches = new Map<string, { classe: string; naissance: string }>();
    const idsFiches = [...new Set((data || []).map(d => d.unss_student_id).filter(Boolean))];
    if (idsFiches.length) {
      const { data: fs } = await admin.from("unss_students")
        .select("id, division, birth_date_epoch_millis").in("id", idsFiches);
      (fs || []).forEach(f => fiches.set(f.id, {
        classe: String(f.division || "").trim(),
        naissance: jourDepuisMillis(f.birth_date_epoch_millis)
      }));
    }

    return repondre({
      lignes: (data || []).map(d => {
        // Une dispense posee sur un eleve du repertoire n'a ni classe ni eleve de classe : son
        // nom et sa division ont ete recopies au moment de l'ecriture, et servent de repli.
        const recopie = `${String(d.student_last_name || "").toUpperCase()} ${d.student_first_name || ""}`.trim();
        const nom = eleves.get(d.student_id)?.nom || recopie || "(élève retiré)";
        const classe = classes.get(d.class_id) || eleves.get(d.student_id)?.classe
          || fiches.get(d.unss_student_id)?.classe || d.class_name || "";
        return {
          id: d.id,
          // Le Sheet ecrit le libelle, pas le nom seul : c'est ce que propose sa liste deroulante,
          // et une cellule qui n'y figure pas se couvre d'un avertissement a chaque ligne.
          eleve: classe ? `${nom} — ${classe}` : nom,
          nom,
          classe,
          naissance: eleves.get(d.student_id)?.naissance
            || fiches.get(d.unss_student_id)?.naissance || "",
          debut: d.start_date, fin: d.end_date,
          famille: MOTIF_LISIBLE[d.reason_kind || ""] || "", motif: d.reason || "",
          aptitude: APTITUDE_LISIBLE[d.aptitude || ""] || "",
          adapte: d.adapted_activities || "",
          // Qui l'a saisie : l'infirmerie depuis ce Sheet, ou le professeur lui-meme.
          auteur: d.entered_by === "INFIRMERIE" ? "Infirmerie" : (noms.get(d.user_id) || ""),
          modifie: d.updated_at
        };
      })
    });
  }

  // ---- Photos : les justificatifs vont dans un dossier Drive reserve a l'infirmerie ------------
  // La photo n'est lisible en base que par le professeur qui l'a prise. Ce dossier en est la copie
  // pour l'infirmerie, voulue par l'administrateur : il le partage avec elle seule.
  //
  // Le Sheet envoie la liste des photos qu'il a deja rangees ("deja"). On lui rend :
  //   - au plus "max" photos nouvelles, avec leur contenu (une photo pese environ 200 Ko : un
  //     paquet par actualisation tient dans le temps d'execution d'un script Google) ;
  //   - "retirees" : celles qu'il a rangees et qui n'ont plus lieu d'etre (dispense supprimee,
  //     photo remplacee par une plus recente, photo effacee) ;
  //   - "reste" : combien de nouvelles attendent encore le paquet suivant.
  if (action === "photos") {
    const deja = new Set((Array.isArray(requete.deja) ? requete.deja : []).map(String));
    const max = Math.min(Math.max(Number(requete.max) || 8, 1), 20);
    // PostgREST plafonne chaque reponse : on lit par pages, sinon une partie disparaitrait
    // sans bruit et serait prise pour des photos retirees.
    const toutes = async <T>(page: (de: number, a: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
      const lignes: T[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await page(de, de + 999);
        if (error) throw new Error(error.message);
        lignes.push(...(data || []));
        if (!data || data.length < 1000) return lignes;
      }
    };
    let dispenses: { id: string; student_id: string; class_id: string; unss_student_id: string | null;
      student_last_name: string | null; student_first_name: string | null; class_name: string | null;
      start_date: string; end_date: string }[];
    let photos: { id: string; dispensation_id: string; created_at: string }[];
    try {
      dispenses = await toutes((de, a) => admin.from("health_dispensations")
        .select("id, student_id, class_id, unss_student_id, student_last_name, student_first_name, class_name, start_date, end_date")
        .eq("institution_id", institutionId).eq("deleted", false).order("id").range(de, a));
      photos = await toutes((de, a) => admin.from("health_dispensation_photos")
        .select("id, dispensation_id, created_at").eq("deleted", false).order("id").range(de, a));
    } catch (e) { return repondre({ error: (e as Error).message }, 500); }

    // Une dispense de l'etablissement, sa photo la plus recente : c'est celle que montrent
    // l'application et le site.
    const parId = new Map(dispenses.map(d => [d.id, d]));
    const recente = new Map<string, { id: string; dispensation_id: string; created_at: string }>();
    photos.forEach(p => {
      if (!parId.has(p.dispensation_id)) return;
      const avant = recente.get(p.dispensation_id);
      if (!avant || String(p.created_at) > String(avant.created_at)) recente.set(p.dispensation_id, p);
    });
    const actives = new Set([...recente.values()].map(p => p.id));
    const retirees = [...deja].filter(id => !actives.has(id));
    // Les plus anciennes d'abord : le dossier se remplit dans l'ordre des dispenses.
    const nouvelles = [...recente.values()].filter(p => !deja.has(p.id))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const paquet = nouvelles.slice(0, max);

    const contenus = new Map<string, string>();
    if (paquet.length) {
      const { data, error } = await admin.from("health_dispensation_photos")
        .select("id, photo_data").in("id", paquet.map(p => p.id));
      if (error) return repondre({ error: error.message }, 500);
      (data || []).forEach(p => contenus.set(p.id, String(p.photo_data || "")));
    }
    // Le nom et la classe, pour un fichier qu'on reconnait sans l'ouvrir.
    const idsEleves = [...new Set(paquet.map(p => parId.get(p.dispensation_id)!.student_id).filter(Boolean))];
    const eleves = new Map<string, { nom: string; classId: string }>();
    if (idsEleves.length) {
      const { data: es } = await admin.from("students").select("id, last_name, first_name, class_id").in("id", idsEleves);
      (es || []).forEach(e => eleves.set(e.id, {
        nom: `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim(), classId: e.class_id }));
    }
    const idsClasses = [...new Set([...paquet.map(p => parId.get(p.dispensation_id)!.class_id),
      ...[...eleves.values()].map(e => e.classId)].filter(Boolean))];
    const classes = new Map<string, string>();
    if (idsClasses.length) {
      const { data: cs } = await admin.from("classes").select("id, name").in("id", idsClasses);
      (cs || []).forEach(c => classes.set(c.id, c.name));
    }

    return repondre({
      photos: paquet.flatMap(p => {
        const d = parId.get(p.dispensation_id)!;
        const contenu = contenus.get(p.id) || "";
        const m = /^data:image\/(jpeg|png);base64,(.+)$/s.exec(contenu);
        if (!m) return [];
        const recopie = `${String(d.student_last_name || "").toUpperCase()} ${d.student_first_name || ""}`.trim();
        const eleve = eleves.get(d.student_id);
        return [{
          id: p.id, dispense: d.id,
          nom: eleve?.nom || recopie || "Élève",
          classe: classes.get(d.class_id) || (eleve ? classes.get(eleve.classId) : "") || d.class_name || "",
          debut: d.start_date, fin: d.end_date,
          type: m[1] === "png" ? "image/png" : "image/jpeg", base64: m[2]
        }];
      }),
      retirees,
      reste: nouvelles.length - paquet.length
    });
  }

  // ---- Ecrire : une ligne saisie ou corrigee dans le Sheet entre dans la base ------------------
  if (action === "ecrire") {
    const ligne = (requete.ligne || {}) as Record<string, string>;
    const debut = String(ligne.debut || "").slice(0, 10);
    const fin = String(ligne.fin || debut).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin)) {
      return repondre({ error: "Dates attendues au format AAAA-MM-JJ" }, 400);
    }
    if (fin < debut) return repondre({ error: "La date de fin precede la date de debut" }, 400);

    // Retrouver l'eleve par son nom, dans la classe indiquee quand elle l'est. Sans identifiant
    // c'est le seul rattachement possible - et il doit echouer clairement plutot qu'a moitie,
    // sinon une dispense se poserait sur le mauvais eleve sans que personne le voie.
    let contenu, repertoire;
    try {
      contenu = await tousLesEleves(institutionId);
      repertoire = await repertoireComplet(institutionId);
    } catch (e) { return repondre({ error: (e as Error).message }, 500); }
    const { eleves } = contenu;
    const nomClasse = (id: string) => contenu.nomClasse.get(id) || "";

    const cherche = cleNom(ligne.eleve || "");
    const classeVoulue = cleNom(ligne.classe || "");
    const naissanceVoulue = String(ligne.naissance || "").slice(0, 10);
    /** "DUPONT Lea" comme "Lea DUPONT" : on accepte les deux ordres. */
    const memeNom = (nom: unknown, prenom: unknown) => {
      const direct = cleNom(`${nom || ""} ${prenom || ""}`);
      const inverse = cleNom(`${prenom || ""} ${nom || ""}`);
      return cherche === direct || cherche === inverse;
    };

    // On cherche d'abord parmi les eleves de classe : quand l'eleve y est, la dispense se rattache
    // a sa classe et apparait sur la carte Dispenses de celle-ci, comme une dispense ordinaire.
    const memeNaissance = (millis: unknown) =>
      Boolean(naissanceVoulue) && jourDepuisMillis(millis) === naissanceVoulue;
    const deMemeNom = (eleves || []).filter(e => memeNom(e.last_name, e.first_name));
    const parNaissance = naissanceVoulue ? deMemeNom.filter(e => memeNaissance(e.birth_date_epoch_millis)) : [];
    // L'identite passe avant le libelle de classe. Une division officielle « 2-01 » et une
    // classe professeur « 2nde1 » doivent conduire au meme student_id.
    const candidats = parNaissance.length === 1
      ? parNaissance
      : deMemeNom.filter(e => !classeVoulue || cleNom(nomClasse(e.class_id)) === classeVoulue);

    // A defaut, l'eleve du repertoire : il a une division - sa vraie classe - mais aucun
    // professeur ne l'a encore versee dans la sienne. La dispense est posee quand meme.
    const repertoireMemeNom = repertoire.filter(e => memeNom(e.last_name, e.first_name));
    const repertoireParNaissance = naissanceVoulue
      ? repertoireMemeNom.filter(e => memeNaissance(e.birth_date_epoch_millis)) : [];
    const duRepertoire = candidats.length ? [] : (repertoireParNaissance.length === 1
      ? repertoireParNaissance
      : repertoireMemeNom.filter(e => !classeVoulue || cleNom(String(e.division || "")) === classeVoulue));

    const trouves = candidats.length ? candidats.length : duRepertoire.length;
    if (!trouves) return repondre({ error: `Élève introuvable : « ${ligne.eleve || ""} »` }, 404);
    if (trouves > 1) {
      return repondre({ error: "Plusieurs élèves portent ce nom : précisez la classe" }, 409);
    }
    const eleve = candidats.length ? candidats[0] : null;
    const fiche = eleve ? null : duRepertoire[0];
    // Quand l'eleve existe dans les deux tables, conserver les deux identifiants rend le raccord
    // durable et permet de reconnaitre un doublon venu de l'une ou l'autre entree.
    const fichesLiees = eleve ? repertoireMemeNom.filter(f =>
      jourDepuisMillis(f.birth_date_epoch_millis)
        && jourDepuisMillis(f.birth_date_epoch_millis) === jourDepuisMillis(eleve.birth_date_epoch_millis)) : [];
    const ficheLiee = fichesLiees.length === 1 ? fichesLiees[0] : fiche;

    // Une dispense est unique sur une periode, quelle que soit sa provenance. L'ancien index ne
    // voyait que student_id et laissait donc passer la meme personne via unss_student_id.
    const identifiants = [
      eleve?.id ? `student_id.eq.${eleve.id}` : "",
      ficheLiee?.id ? `unss_student_id.eq.${ficheLiee.id}` : ""
    ].filter(Boolean).join(",");
    if (identifiants) {
      let requeteDoublon = admin.from("health_dispensations")
        .select("id,start_date,end_date")
        .eq("institution_id", institutionId).eq("deleted", false)
        .lte("start_date", fin).gte("end_date", debut).or(identifiants);
      if (String(ligne.id || "").trim()) requeteDoublon = requeteDoublon.neq("id", String(ligne.id).trim());
      const { data: doublons, error: erreurDoublon } = await requeteDoublon.limit(1);
      if (erreurDoublon) return repondre({ error: erreurDoublon.message }, 500);
      if (doublons?.length) {
        return repondre({
          error: `Une dispense existe deja pour cet eleve du ${doublons[0].start_date} au ${doublons[0].end_date}`
        }, 409);
      }
    }

    const maintenant = new Date().toISOString();
    const corps = {
      // La dispense revient au professeur de l'eleve, pas au compte de la passerelle : c'est chez
      // lui qu'elle doit apparaitre dans "Mes dispenses", et lui seul peut la corriger depuis
      // l'application. Un eleve du repertoire n'a pas encore de professeur : elle revient alors
      // au compte de reference.
      user_id: eleve?.user_id || SHEET_USER_ID,
      // Le partage ne depend plus du compte qui a cree la ligne. L'etablissement est conserve
      // directement sur la dispense : tous ses professeurs la lisent, aucun autre ne la voit.
      institution_id: institutionId,
      class_id: eleve ? eleve.class_id : null,
      student_id: eleve ? eleve.id : null,
      unss_student_id: ficheLiee ? ficheLiee.id : null,
      // Le nom et la division sont recopies : ils font tenir la ligne debout tant qu'aucune
      // classe ne la porte, et l'affichage les utilise deja en repli (voir schema_sante_3).
      student_last_name: (eleve || ficheLiee)?.last_name || null,
      student_first_name: (eleve || ficheLiee)?.first_name || null,
      class_name: eleve ? nomClasse(eleve.class_id) : (String(ficheLiee?.division || "") || null),
      start_date: debut,
      end_date: fin,
      reason: String(ligne.motif || "") || null,
      reason_kind: familleMotif(String(ligne.famille || ligne.motif || "")),
      aptitude: aptitudeDepuis(String(ligne.aptitude || "")),
      adapted_activities: String(ligne.adapte || "") || null,
      updated_at: maintenant
    };

    // Un identifiant deja present veut dire que la ligne existe : on la corrige. Sinon on cree, et
    // on rend l'identifiant au Sheet - sans quoi la meme ligne serait recreee a chaque edition.
    const id = String(ligne.id || "").trim();
    if (id) {
      const { error } = await admin.from("health_dispensations")
        .update(corps).eq("id", id).eq("institution_id", institutionId);
      if (error) return repondre({ error: error.message }, 500);
      return repondre({ id, statut: "corrigée" });
    }
    // La provenance ne se pose qu'a la creation : corriger une dispense du professeur ne doit pas
    // la faire passer pour une saisie de l'infirmerie.
    const { data, error } = await admin.from("health_dispensations")
      .insert({ ...corps, entered_by: "INFIRMERIE", created_at: maintenant })
      .select("id").single();
    if (error) return repondre({ error: error.message }, 500);
    return repondre({ id: data.id, statut: "ajoutée" });
  }

  // ---- Supprimer : une ligne retiree du Sheet efface la dispense -------------------------------
  if (action === "supprimer") {
    const id = String(requete.id || "").trim();
    if (!id) return repondre({ error: "Identifiant manquant" }, 400);
    // L'effacement laisse une trace au lieu de retirer la ligne : une suppression reelle
    // reviendrait a la synchronisation suivante, la copie locale du site la reproposant.
    const { error } = await admin.from("health_dispensations")
      .update({ deleted: true, updated_at: new Date().toISOString() })
      .eq("id", id).eq("institution_id", institutionId);
    if (error) return repondre({ error: error.message }, 500);
    return repondre({ statut: "supprimée" });
  }

  return repondre({ error: "Action inconnue" }, 400);
});
