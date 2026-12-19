-- Upload limits for course files (bucket "content").
--
-- U1  The content bucket accepted any type and any size (admin-only, but an HTML or SVG file
--     could still be stored and later opened from a signed link). It now accepts only the
--     formats the course viewer can use, up to 500 MB per file. The project-wide limit in
--     Supabase (Storage > Settings > Upload file size limit) still applies and is often lower.
-- U2  The media-type check of course items is stricter: images are JPEG, PNG, WEBP or GIF
--     (no SVG), documents are PDF or Office files. Existing files are not touched; the rule
--     applies to new files and to changes of an item's format.
-- Receipts (bucket "proofs": JPG, PNG, WEBP, PDF, 5 MB) and covers (bucket "covers": JPG, PNG,
-- WEBP, 5 MB) were already restricted and are unchanged.

-- U1 ---------------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 524288000,
    allowed_mime_types = array[
      'application/pdf',
      'video/mp4', 'video/webm', 'video/quicktime',
      'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/webm',
      'image/jpeg', 'image/png', 'image/webp', 'image/gif',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
where id = 'content';

-- U2 ---------------------------------------------------------------------------------
create or replace function elitemed_private.mime_fits_media(p_mime text, p_media text)
returns boolean language sql immutable set search_path = '' as $$
  with m as (select btrim(lower(split_part(coalesce(p_mime, ''), ';', 1))) as v)
  select case p_media
    when 'pdf' then m.v = 'application/pdf'
    when 'video' then m.v ~ '^video/[a-z0-9.+-]+$'
    when 'audio' then m.v ~ '^audio/[a-z0-9.+-]+$'
    when 'image' then m.v in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
    when 'document' then m.v in ('application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    -- "Autre": any format the content bucket accepts, but never markup or scripts.
    else m.v <> '' and m.v !~ '(html|xml|svg|javascript|ecmascript|x-sh|x-msdownload)'
  end
  from m
$$;
revoke all on function elitemed_private.mime_fits_media(text, text) from public, anon, authenticated, service_role;
