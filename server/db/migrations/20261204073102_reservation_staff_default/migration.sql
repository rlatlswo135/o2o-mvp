-- Custom SQL migration file, put your code below! --
-- 담당자가 생기기 전의 예약은 모두 기본 담당자(사장님)가 맡은 것으로 채운다. 다음 마이그레이션이 두 열을 필수로 바꾼다.
UPDATE "reservations"
SET "staffId" = "staff"."id", "staffName" = "staff"."name"
FROM "staff"
WHERE "staff"."isDefault" AND "reservations"."staffId" IS NULL;
