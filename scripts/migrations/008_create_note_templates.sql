-- Create note templates table
CREATE TABLE IF NOT EXISTS note_templates (
  id SERIAL PRIMARY KEY,
  provider_id VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  subjective_template TEXT,
  objective_template TEXT,
  assessment_template TEXT,
  plan_template TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  FOREIGN KEY (provider_id) REFERENCES users(uid) ON DELETE CASCADE
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_note_templates_provider ON note_templates(provider_id);

-- Insert default templates for all existing providers
INSERT INTO note_templates (provider_id, name, description, subjective_template, objective_template, assessment_template, plan_template)
SELECT 
  uid,
  'SOAP Note',
  'Standard Subjective, Objective, Assessment, Plan format',
  'Patient reports...',
  'Observations:',
  'Clinical assessment:',
  'Treatment plan:'
FROM users
WHERE user_type = 'provider'
ON CONFLICT DO NOTHING;

INSERT INTO note_templates (provider_id, name, description, subjective_template, objective_template, assessment_template, plan_template)
SELECT 
  uid,
  'Initial Assessment',
  'Comprehensive intake evaluation template',
  'Presenting concerns:',
  'Mental status exam:',
  'Initial diagnosis:',
  'Treatment recommendations:'
FROM users
WHERE user_type = 'provider'
ON CONFLICT DO NOTHING;

INSERT INTO note_templates (provider_id, name, description, subjective_template, objective_template, assessment_template, plan_template)
SELECT 
  uid,
  'Progress Note',
  'Ongoing treatment progress documentation',
  'Progress since last session:',
  'Current presentation:',
  'Progress evaluation:',
  'Continued treatment plan:'
FROM users
WHERE user_type = 'provider'
ON CONFLICT DO NOTHING;

INSERT INTO note_templates (provider_id, name, description, subjective_template, objective_template, assessment_template, plan_template)
SELECT 
  uid,
  'Crisis Intervention',
  'Emergency session documentation',
  'Crisis situation:',
  'Risk assessment:',
  'Clinical evaluation:',
  'Intervention and safety plan:'
FROM users
WHERE user_type = 'provider'
ON CONFLICT DO NOTHING;

