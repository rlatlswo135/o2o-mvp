-- Custom SQL migration file, put your code below! --
-- 기본 담당자(사장님)를 한 명 넣는다. 마이그레이션만 적용한 DB(테스트 DB 포함)에도 기본 담당자가 있어야 한다.
INSERT INTO "staff" ("name", "isDefault") VALUES ('사장님', true);
