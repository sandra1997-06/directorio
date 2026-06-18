ALTER TABLE contacts ADD COLUMN tipo TEXT CHECK (tipo IN ('persona', 'empresa') OR tipo IS NULL);
ALTER TABLE contacts ADD COLUMN identificacion TEXT;
ALTER TABLE contacts ADD COLUMN nombres TEXT;
ALTER TABLE contacts ADD COLUMN apellidos TEXT;
ALTER TABLE contacts ADD COLUMN razon_social TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_contacts_identificacion_unique
ON contacts (identificacion)
WHERE identificacion IS NOT NULL;
