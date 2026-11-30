-- TATTVA daily edition picks
-- Run once in Supabase Dashboard -> SQL Editor.
ALTER TABLE public.articles
  ADD COLUMN IF NOT EXISTS edition_slot text;

ALTER TABLE public.articles
  DROP CONSTRAINT IF EXISTS articles_edition_slot_check;
ALTER TABLE public.articles
  ADD CONSTRAINT articles_edition_slot_check
  CHECK (edition_slot IS NULL OR edition_slot IN ('morning', 'evening'));

COMMENT ON COLUMN public.articles.edition_slot IS
  'Optional editorial override for the home page: morning or evening. NULL means automatic daily rotation.';
