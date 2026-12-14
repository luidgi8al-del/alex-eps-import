-- Justificatif d'une dispense en PDF (bouton « Choisir un fichier » du formulaire Infirmerie).
--
-- Jusqu'ici, health_dispensation_photos n'acceptait qu'une photo JPEG compacte. On accepte en
-- plus un PDF tel quel (certificat recu par mail, scan), jusqu'a environ 2 Mo. Les images
-- choisies dans les fichiers (PNG, JPEG...) restent converties en JPEG par le site : rien ne
-- change pour elles. Memes regles de lecture : seul le compte qui a joint le fichier le voit.
--
-- Ne modifie ni ne supprime aucune ligne : seule la regle de format est elargie.
-- Idempotent : ce fichier peut etre relance sans risque. A executer APRES
-- schema_sante_6_photo_dispense.sql.
begin;

alter table public.health_dispensation_photos drop constraint if exists health_dispensation_photo_format;
alter table public.health_dispensation_photos add constraint health_dispensation_photo_format
  check (
    (length(photo_data) <= 300000 and photo_data ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
    or (length(photo_data) <= 2800000 and photo_data ~ '^data:application/pdf;base64,[A-Za-z0-9+/]+={0,2}$')
  );

insert into public.eps_schema_marks (name) values ('sante_9')
  on conflict (name) do update set applied_at = now();

notify pgrst, 'reload schema';
commit;

-- Verification apres coup (lecture seule) :
-- select name, applied_at from public.eps_schema_marks where name in ('sante_6','sante_9');
