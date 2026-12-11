INSERT INTO "user" (
	"id",
	"name",
	"display_name",
	"email",
	"email_verified",
	"role",
	"branch_access",
	"job_title",
	"active",
	"banned"
)
VALUES (
	'usr_michaelekins',
	'Michael Ekins',
	'michaelekins',
	'mekins86@gmail.com',
	true,
	'admin',
	'all',
	'Supervisor',
	true,
	false
)
ON CONFLICT ("email") DO NOTHING;

INSERT INTO "account" (
	"id",
	"account_id",
	"provider_id",
	"user_id",
	"password"
)
SELECT
	'acc_michaelekins_credential',
	u."id",
	'credential',
	u."id",
	'59d3f3332f3b2841fcca193908d6f9c0:1ebfe5b71762225fa76ba2061a0aacf5e0165b179280c5263951c8ff3b1a67042064f3bd30c381750d87bee606d32b76bbbcea43fed483bcaf6d688ec265cb4d'
FROM "user" u
WHERE u."email" = 'mekins86@gmail.com'
ON CONFLICT ("provider_id", "account_id") DO NOTHING;
