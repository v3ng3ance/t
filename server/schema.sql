-- Tabel pentru rapoartele de test telefon (poate sta în aceeași bază ca aplicația de vânzări)
CREATE TABLE IF NOT EXISTS phone_tests (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ticket      VARCHAR(20)  NULL,
  imei1       CHAR(15)     NULL,
  imei2       CHAR(15)     NULL,
  model       VARCHAR(120) NULL,
  grade       CHAR(1)      NULL,
  auth_level  VARCHAR(4)   NULL,
  imei_status VARCHAR(12)  NULL,
  fails       VARCHAR(500) NULL,
  ip          VARCHAR(45)  NULL,
  report      MEDIUMTEXT   NOT NULL,
  INDEX (imei1), INDEX (imei2), INDEX (ticket), INDEX (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
