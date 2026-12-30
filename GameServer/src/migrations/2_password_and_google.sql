ALTER TABLE "Users" ADD "Email" character varying(128);
ALTER TABLE "Users" ADD "PasswordHash" character varying(256);
ALTER TABLE "Users" ADD "GoogleSubjectId" character varying(64);
CREATE UNIQUE INDEX "IX_Users_Email" ON "Users" ("Email") WHERE "Email" IS NOT NULL;
CREATE UNIQUE INDEX "IX_Users_GoogleSubjectId" ON "Users" ("GoogleSubjectId") WHERE "GoogleSubjectId" IS NOT NULL;
