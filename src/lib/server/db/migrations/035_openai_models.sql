-- Preserve the existing single-model choice for both roles on upgrade.
ALTER TABLE ai_settings ADD COLUMN openai_writer_model TEXT;
ALTER TABLE ai_settings ADD COLUMN openai_effort TEXT;
UPDATE ai_settings SET openai_writer_model = openai_model;
