/*
 * Passerelle entre les dates AS et le Google Sheet partage avec l'administration.
 *
 * Sens unique : la base fait foi, le Sheet n'est qu'une vitrine. Il n'existe qu'une action,
 * "lister", qui rend les sorties AS de l'etablissement. Rien ne peut etre ecrit ni supprime
 * par cette porte.
 *
 * Ce qui transite : date, intitule, activite, lieu, horaires, transport, accompagnateurs,
 * besoins demandes a l'etablissement, nombre d'eleves et etat de la fiche. Aucun nom d'eleve :
 * la liste des participants est transmise a part.
 *
 * Secrets a poser (Supabase > Edge Functions > Secrets) :
 *   EPS_AS_SHEET_SECRET   un mot de passe long, invente, propre a ce Sheet
 *   EPS_SHEET_USER_ID     deja pose pour les dispenses : designe l'etablissement, rien de plus
 *                         (EPS_AS_SHEET_USER_ID, s'il existe, est prefere)
 */
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SHEET_SECRET = Deno.env.get("EPS_AS_SHEET_SECRET") || "";
const SHEET_USER_ID = Deno.env.get("EPS_AS_SHEET_USER_ID") || Deno.env.get("EPS_SHEET_USER_ID") || "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

const entetes = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};

/** Meme prefixe que le site et l'application (aslvh.js, AS_DETAILS_PREFIX). */
const PREFIXE_FICHE = "EPS_AS_DETAILS:";

/**
 * Les sorties supprimees restent dans le Sheet, rayees : l'administration voit qu'elle est
 * annulee au lieu de la voir disparaitre. Seules celles supprimees depuis la mise en service du
 * Sheet sont rendues : les anciens brouillons et essais effaces avant ne doivent pas resurgir.
 */
const SUPPRESSIONS_DEPUIS = "2026-12-18T00:00:00Z";

type Fiche = Record<string, unknown>;

function lireFiche(commentaire: unknown): Fiche {
  const brut = String(commentaire || "");
  if (!brut.startsWith(PREFIXE_FICHE)) return {};
  try { return JSON.parse(brut.slice(PREFIXE_FICHE.length)) || {}; } catch { return {}; }
}

const texte = (v: unknown) => String(v ?? "").trim();

/**
 * Meme regle que estVraieDateAs (aslvh.js) : le type SORTIE sert aussi au calendrier general,
 * dont les lignes importees ne sont pas des sorties AS.
 */
function estDateAs(e: Record<string, unknown>) {
  return e.kind === "SORTIE" && !texte(e.comment).startsWith("Calendrier établissement LVH");
}

/** Meme regle que dateAsComplete (aslvh.js), plus la validation manuelle de la fiche. */
function ficheComplete(f: Fiche) {
  if (f.ficheValidee === true) return true;
  const commun = f.activity && f.accompanyingTeacher && f.exactLocation && f.schoolNeeds && f.asNeeds;
  if (!commun) return false;
  return f.travelRequired
    ? !!(f.departureLocation && f.departureTime && f.returnTime && f.transportMethod)
    : !!(f.meetingTime && f.endTime);
}

/** Le jour en France, et non en UTC : une sortie a 0 h 30 ne doit pas glisser a la veille. */
function jourParis(millis: unknown) {
  const n = Number(millis);
  if (!Number.isFinite(n) || n <= 0) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date(n));
}

async function institutionDuCompte(userId: string): Promise<string> {
  const { data, error } = await admin.from("profiles")
    .select("institution_id").eq("id", userId).maybeSingle();
  if (error) throw new Error(error.message);
  return String(data?.institution_id || "");
}

/** Le nom de chaque professeur de l'etablissement, son e-mail a defaut. */
async function enseignants(institutionId: string): Promise<Map<string, string>> {
  const noms = new Map<string, string>();
  const { data: comptes, error } = await admin.from("profiles").select("id, email")
    .eq("institution_id", institutionId);
  if (error) throw new Error(error.message);
  (comptes || []).forEach(p => noms.set(p.id, p.email || ""));
  if (!noms.size) return noms;
  const { data: fiches } = await admin.from("teacher_profiles").select("user_id, profile")
    .in("user_id", [...noms.keys()]);
  (fiches || []).forEach(f => {
    const nom = (f.profile as Record<string, unknown> | null)?.teacherName;
    if (typeof nom === "string" && nom.trim()) noms.set(f.user_id, nom.trim());
  });
  return noms;
}

/** Lecture par tranches : PostgREST plafonne ce qu'il rend par requete. */
async function evenements(comptes: string[]) {
  const taille = 1000;
  const lignes: Record<string, unknown>[] = [];
  for (let debut = 0; ; debut += taille) {
    const { data, error } = await admin.from("institution_calendar_events")
      .select("id, user_id, label, kind, start_date_epoch_millis, end_date_epoch_millis, comment, updated_at, deleted")
      .in("user_id", comptes).eq("kind", "SORTIE")
      .or(`deleted.eq.false,updated_at.gte."${SUPPRESSIONS_DEPUIS}"`)
      .order("start_date_epoch_millis", { ascending: true })
      .range(debut, debut + taille - 1);
    if (error) throw new Error(error.message);
    lignes.push(...(data || []));
    if (!data || data.length < taille) break;
  }
  return lignes;
}

Deno.serve(async (req) => {
  const repondre = (corps: unknown, status = 200) =>
    new Response(JSON.stringify(corps), { status, headers: entetes });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: entetes });
  if (req.method !== "POST") return repondre({ error: "POST requis" }, 405);
  if (!SHEET_SECRET || !SHEET_USER_ID) {
    return repondre({ error: "EPS_AS_SHEET_SECRET ou EPS_SHEET_USER_ID manquant cote Supabase" }, 500);
  }

  let requete: Record<string, unknown>;
  try { requete = await req.json(); } catch { return repondre({ error: "JSON attendu" }, 400); }

  // Le secret ne circule que dans le corps, jamais dans l'URL.
  if (String(requete.secret || "") !== SHEET_SECRET) return repondre({ error: "Secret refuse" }, 401);
  if (String(requete.action || "") !== "lister") return repondre({ error: "Action inconnue" }, 400);

  try {
    const institutionId = await institutionDuCompte(SHEET_USER_ID);
    if (!institutionId) return repondre({ error: "Le compte designe n'est rattache a aucun etablissement" }, 500);
    const noms = await enseignants(institutionId);
    if (!noms.size) return repondre({ sorties: [] });

    const sorties = (await evenements([...noms.keys()])).filter(estDateAs).map(e => {
      const f = lireFiche(e.comment);
      const deplacement = f.travelRequired === true;
      const debut = jourParis(e.start_date_epoch_millis);
      const fin = jourParis(e.end_date_epoch_millis);
      return {
        id: String(e.id),
        date: debut,
        dateFin: fin && fin !== debut ? fin : "",
        intitule: texte(e.label) || "Sortie AS",
        activite: texte(f.activity),
        lieu: texte(f.exactLocation),
        deplacement: deplacement ? "Oui" : "Non",
        lieuDepart: deplacement ? texte(f.departureLocation) : "",
        heureDebut: deplacement ? texte(f.departureTime) : texte(f.meetingTime),
        heureFin: deplacement ? texte(f.returnTime) : texte(f.endTime),
        transport: deplacement ? texte(f.transportMethod) : "",
        accompagnateurs: texte(f.accompanyingTeacher),
        organisateur: noms.get(String(e.user_id)) || "",
        besoinsEtablissement: texte(f.schoolNeeds),
        nombreEleves: Array.isArray(f.participantStudentIds) ? f.participantStudentIds.length : 0,
        fiche: ficheComplete(f) ? "Complète" : "À compléter",
        modifieLe: texte(e.updated_at),
        supprimee: e.deleted === true,
        supprimeeLe: e.deleted === true ? jourParis(Date.parse(texte(e.updated_at))) : ""
      };
    });
    return repondre({ sorties });
  } catch (e) {
    return repondre({ error: (e as Error).message }, 500);
  }
});
