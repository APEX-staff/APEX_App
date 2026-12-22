-- =====================================================================
-- APEX Migration: Project Options (New Design / Variation), Project Status
-- (active / deactivate / archive), Budget & Remaining Hours, and Task
-- Zone/Building, Level, ETA, Option link.
-- Run this script once in Supabase SQL Editor (idempotent / safe to re-run).
-- =====================================================================

-- 1. Add status column to APEX_Project ('active' | 'deactivate' | 'archive')
ALTER TABLE public."APEX_Project"
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';

-- 2. Create child table APEX_Project_Option (2 rows per project: new_design & variation)
CREATE TABLE IF NOT EXISTS public."APEX_Project_Option" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public."APEX_Project"(id) ON DELETE CASCADE,
  option_type text NOT NULL CHECK (option_type IN ('new_design', 'variation')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deactivate')),
  budget_hours double precision NOT NULL DEFAULT 0,
  remaining_hours double precision NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  update_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, option_type)
);

CREATE INDEX IF NOT EXISTS idx_apex_project_option_project_id
  ON public."APEX_Project_Option" (project_id);

-- Backfill 2 default options (new_design, variation) for all existing projects
INSERT INTO public."APEX_Project_Option" (project_id, option_type, status, budget_hours, remaining_hours)
SELECT p.id, opt.option_type, 'active', 0, 0
FROM public."APEX_Project" p
CROSS JOIN (VALUES ('new_design'), ('variation')) AS opt(option_type)
ON CONFLICT (project_id, option_type) DO NOTHING;

-- 3. Add Zone/Building, Level, ETA, and option_id to APEX_Task
ALTER TABLE public."APEX_Task"
  ADD COLUMN IF NOT EXISTS zone_building text,
  ADD COLUMN IF NOT EXISTS level text,
  ADD COLUMN IF NOT EXISTS eta timestamptz,
  ADD COLUMN IF NOT EXISTS option_id uuid REFERENCES public."APEX_Project_Option"(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_apex_task_option_id
  ON public."APEX_Task" (option_id);

-- 4. Enable Realtime publication for APEX_Project_Option (ignore if already added)
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public."APEX_Project_Option";
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- 5. Permissive RLS policy matching existing APEX tables (if RLS is enabled)
ALTER TABLE public."APEX_Project_Option" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'APEX_Project_Option' AND policyname = 'allow_all_apex_project_option'
  ) THEN
    CREATE POLICY allow_all_apex_project_option
      ON public."APEX_Project_Option"
      FOR ALL
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

-- 6. Add liked_by array column to APEX_Message_Line for Chat & Message Like button
ALTER TABLE public."APEX_Message_Line"
  ADD COLUMN IF NOT EXISTS liked_by text[] NOT NULL DEFAULT '{}';
