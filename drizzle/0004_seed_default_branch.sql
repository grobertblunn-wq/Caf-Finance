-- Seed a starter branch when the branches table is empty so fresh setups have a valid active workspace branch
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM "branches" LIMIT 1) THEN
		INSERT INTO "branches" (
			"id",
			"name",
			"company_name",
			"location",
			"premises",
			"first_aider",
			"fire_assembly",
			"shutoffs",
			"local_eho",
			"nearest_ae",
			"gas_emergency"
		)
		VALUES (
			'main',
			'Main Branch',
			'Main Branch',
			'Primary Site',
			'Update premises address in Branches',
			'TBC — update in Branches',
			'TBC — update in Branches',
			'TBC — update in Branches',
			'TBC — update in Branches',
			'TBC — update in Branches',
			'0800 111 999'
		);
	END IF;
END $$;
