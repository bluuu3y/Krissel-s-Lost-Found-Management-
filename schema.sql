-- Krissel's Lost and Found Management — SQL version of the ERD
-- Works in MySQL / MariaDB (use SERIAL / GENERATED for PostgreSQL).

CREATE TABLE person (
  person_id      INT AUTO_INCREMENT PRIMARY KEY,
  full_name      VARCHAR(100) NOT NULL,
  contact_number VARCHAR(20)  NOT NULL,
  person_type    VARCHAR(20)  NOT NULL  -- Student, Teacher, Staff, Guest
);

-- Added so people can log in (one login per person)
CREATE TABLE account (
  account_id    INT AUTO_INCREMENT PRIMARY KEY,
  person_id     INT NOT NULL UNIQUE,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  FOREIGN KEY (person_id) REFERENCES person(person_id) ON DELETE CASCADE
);

CREATE TABLE item (
  item_id     INT AUTO_INCREMENT PRIMARY KEY,
  person_id   INT NOT NULL,              -- who reported it
  item_status VARCHAR(20) NOT NULL,      -- Lost, Found, Claimed, Returned
  item_name   VARCHAR(100) NOT NULL,
  FOREIGN KEY (person_id) REFERENCES person(person_id)
);

CREATE TABLE claim (
  claim_id   INT AUTO_INCREMENT PRIMARY KEY,
  item_id    INT NOT NULL,
  person_id  INT NOT NULL,               -- who claimed it
  claim_date DATE NOT NULL,
  FOREIGN KEY (item_id)   REFERENCES item(item_id)     ON DELETE CASCADE,
  FOREIGN KEY (person_id) REFERENCES person(person_id)
);
